// Firmware update over SysEx, without the RPI-RP2 disk: F0 14 0D 70 <op> ... F7 (PLSDK/midi_update.h).
// Numbers go in 7-bit groups, highest first (the settings protocol has the lowest first).
// Slaves of the MIDI DIN chain are updated through the master with the raised key, see MidiChain.js.
import { KEY_FIRST, KEY_SECOND } from "@/assets/js/MidiChain"
import { appId } from "@/assets/js/Uf2"

const COMMAND = 0x70
// 1 was before the boot loader, such a device needs another firmware.
// Since 3 parts have a checksum, and devices of the chain pass them to each other faster
const PROTOCOLS = [2, 3]
export const PROTOCOL_CHECKED = 3

const HELLO = 0
const BEGIN = 1
const DATA = 2
const COMMIT = 3
const ABORT = 4
const DATA_CHECKED = 5

const STATUS = ["OK", "wrong state", "wrong size", "wrong order", "flash error", "wrong checksum",
    "not a firmware of this device", "broken message"]
const WRONG_STATE = 1
const BROKEN = 7

// What the device tells about the firmware it runs
const ON_TRIAL = 1
const RETURNED = 2

const ANSWER_TIMEOUT_MS = 2000
const HELLO_TIMEOUT_MS = 700
const ATTEMPTS = 4
// The device answers COMMIT, restarts, installs the firmware and checks for 5 s that it works. If it hangs, the
// previous one is returned after 5 starts of 8 s
const RESTART_PAUSE_MS = 3000
const RESTART_TIMEOUT_MS = 70000
const RESTART_CHECK_MS = 500
// A message with a part of the firmware goes 80 ms between two devices of the chain, or 3 ms if both can do it
const CHAIN_STEP_MS = 100

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function toGroupsHigh(value, groups) {
    const result = []
    for (let i = groups - 1; i >= 0; i--) result.push(Math.floor(value / 128 ** i) % 128)
    return result
}

function fromGroupsHigh(data) {
    return data.reduce((value, group) => value * 128 + group, 0)
}

// Up to 7 bytes go after a byte with their top bits, bit 0 is for the first of them
function pack7(bytes) {
    const result = []
    for (let i = 0; i < bytes.length; i += 7) {
        const part = Array.from(bytes.slice(i, i + 7))
        result.push(part.reduce((tops, byte, k) => tops | (byte >> 7) << k, 0), ...part.map((byte) => byte & 0x7F))
    }
    return result
}

function crc32(bytes) {
    let crc = 0xFFFFFFFF
    for (const byte of bytes) {
        crc ^= byte
        for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1))
    }
    return ~crc >>> 0
}

export class MidiUpdate {
    cancelled = false
    // The last message was sent more than once
    repeated = false
    // Ids of the outputs of other devices
    otherPorts = []
    waiting = null

    // position: 0 - the device connected over USB, N - the slave N devices behind it
    constructor(midi, output, position = 0) {
        this.midi = midi
        this.output = output
        this.position = position
        this.messageHandler = (event) => this.handleMessage(event)
    }

    // null - the firmware of the device can't be updated over MIDI
    async hello(attempts = 2) {
        const answer = await this.request(HELLO, [], {attempts, timeout: HELLO_TIMEOUT_MS})
        if (!answer || !PROTOCOLS.includes(answer[1])) return null
        return {
            protocol: answer[1],
            busy: answer[2] !== 0,
            chunk: fromGroupsHigh(answer.slice(3, 5)),
            maxSize: fromGroupsHigh(answer.slice(5, 9)),
            condition: answer[11],
            firmware: fromGroupsHigh(answer.slice(12, 17)),
        }
    }

    // image: from appImage(). Returns when the device has checked it and starts to install it. onProgress(0..1)
    async send(image, onProgress) {
        const device = await this.hello()
        if (!device) throw new Error("The device doesn't answer")
        if (image.length > device.maxSize) throw new Error(`The firmware is larger than ${device.maxSize / 1024} KB`)

        try {
            this.check(await this.request(BEGIN, [...toGroupsHigh(image.length, 4), ...toGroupsHigh(crc32(image), 5)]))
            for (let part = 0, at = 0; at < image.length; part++, at += device.chunk) {
                if (this.cancelled) throw new Error("Cancelled")
                const number = toGroupsHigh(part, 2)
                const data = pack7(image.slice(at, at + device.chunk))
                const checked = device.protocol >= PROTOCOL_CHECKED
                const body = checked ? [...number, ...toGroupsHigh(crc32([...number, ...data]), 5), ...data]
                    : [...number, ...data]
                // A late answer to the previous part has another number of the next one, it is skipped
                const accept = (answer) => answer[1] !== 0 || fromGroupsHigh(answer.slice(2, 4)) === part + 1
                this.check(await this.request(checked ? DATA_CHECKED : DATA, body, {accept}))
                onProgress(Math.min(1, (at + device.chunk) / image.length))
            }
            if (this.cancelled) throw new Error("Cancelled")
        } catch (err) {
            await this.request(ABORT, [], {attempts: 1}).catch(() => null)
            throw err
        }
        await this.commit()
    }

    // The answer can be lost: then either the repeated COMMIT is answered or the device disconnects to restart.
    // A slave disconnects unseen: it answers nothing, or that it is not receiving any more. waitRestart checks it,
    // a device that got no COMMIT stays busy
    async commit() {
        let restarts = false
        const stateHandler = ({port}) => {
            if (this.position === 0 && port.id === this.output.id && port.state === "disconnected") restarts = true
        }
        this.otherPorts = this.connectedPorts().map((output) => output.id).filter((id) => id !== this.output.id)
        this.midi.addEventListener("statechange", stateHandler)
        try {
            const answer = await this.request(COMMIT, [])
            const slaveRestarted = this.position > 0 && (!answer || (this.repeated && answer[1] === WRONG_STATE))
            if (!restarts && !slaveRestarted) this.check(answer)
        } catch (err) {
            if (!restarts) throw err
        } finally {
            this.midi.removeEventListener("statechange", stateHandler)
        }
    }

    connectedPorts() {
        return [...this.midi.outputs.values()].filter((output) => output.state === "connected")
    }

    // The restarted device can get another port: it has the same name and wasn't there before, so another device
    // of the same kind isn't taken for it. A slave is always behind the same port.
    // Returns false if the device didn't come back with the new firmware
    async waitRestart(image) {
        const firmware = appId(image)
        const until = Date.now() + RESTART_TIMEOUT_MS
        await sleep(RESTART_PAUSE_MS)
        while (Date.now() < until) {
            for (const output of this.connectedPorts()) {
                const isNew = output.name === this.output.name && !this.otherPorts.includes(output.id)
                if (output.id !== this.output.id && (this.position > 0 || !isNew)) continue
                const device = await new MidiUpdate(this.midi, output, this.position).hello(1).catch(() => null)
                if (!device || device.busy) continue
                if (device.firmware === firmware) {
                    if (device.condition !== ON_TRIAL) return true
                } else if (device.condition === RETURNED) {
                    throw new Error("The new firmware doesn't work on this device, the previous one is returned")
                }
            }
            await sleep(RESTART_CHECK_MS)
        }
        return false
    }

    check(answer) {
        if (!answer) throw new Error("The device stopped answering")
        if (answer[1] !== 0) throw new Error(`The device refused: ${STATUS[answer[1]] ?? answer[1]}`)
    }

    // Repeats the message until it is answered. A message broken on the way changes nothing in the device, it is
    // repeated too. Resolves with [op, status, ...], or with null
    async request(op, body, {attempts = ATTEMPTS, timeout = ANSWER_TIMEOUT_MS, accept = () => true} = {}) {
        timeout += this.position * CHAIN_STEP_MS
        await this.listen(true)
        try {
            for (let attempt = 0; attempt < attempts; attempt++) {
                this.repeated = attempt > 0
                if (this.output.state === "disconnected") throw new Error("The device is disconnected")
                const answer = await new Promise((resolve) => {
                    const timer = setTimeout(() => resolve(null), timeout)
                    this.waiting = (data) => {
                        if (data[0] !== op || !accept(data)) return
                        clearTimeout(timer)
                        resolve(data)
                    }
                    this.output.send([0xF0, KEY_FIRST, KEY_SECOND + this.position, COMMAND, op, ...body, 0xF7])
                })
                if (answer && (answer[1] !== BROKEN || attempt === attempts - 1)) return answer
            }
            return null
        } finally {
            this.waiting = null
            this.listen(false)
        }
    }

    // Answers can come on another cable, which is a separate input, so every input is listened to.
    // addEventListener doesn't open a port, unlike onmidimessage
    listen(on) {
        const opening = []
        for (const input of this.midi.inputs.values()) {
            if (on) {
                input.addEventListener("midimessage", this.messageHandler)
                if (input.connection !== "open") opening.push(input.open().catch(() => null))
            } else {
                input.removeEventListener("midimessage", this.messageHandler)
            }
        }
        return Promise.all(opening)
    }

    handleMessage(event) {
        const data = event.data
        if (data.length < 8 || data[0] !== 0xF0 || data[1] !== KEY_FIRST || data[2] !== KEY_SECOND + this.position ||
            data[3] !== COMMAND || !this.waiting) return
        this.waiting(Array.from(data.slice(4, -1)))
    }
}
