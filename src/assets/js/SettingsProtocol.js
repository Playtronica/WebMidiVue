// Settings by id (PLSDK/settings.h): requests F0 14 (0D + N) <cmd> <req> ... F7,
// every device of the chain answers with the same raised key on USB MIDI cable 1.
import { KEY_FIRST, KEY_SECOND } from "@/assets/js/MidiChain"

const REQ_ALL = 0x60
const REQ_GET = 0x61
const REQ_SET = 0x62
const REQ_STATE = 0x63
const REQ_SAVE = 0x64
const REQ_ACTION = 0x65
const REQ_GET_ITEM = 0x66
const REQ_SET_ITEM = 0x67

const ANS_VALUE = 0x68
const ANS_CHANGED = 0x69
const ANS_STATE = 0x6A
const ANS_ACTION = 0x6B
const ANS_ITEM = 0x6C
const ANS_ITEM_CHANGED = 0x6D

export const SETTING_STATUS = ["OK", "unknown id", "wrong length", "out of range", "can't be set", "unknown index"]
export const ACTIONS = {reboot: 0, bootloader: 1, factoryReset: 2, eraseToBootloader: 3}

// Lowest protocol version this page knows
const MIN_VERSION = 1
// Version with lists: getList, setItem
export const LISTS_VERSION = 2
// Old firmware doesn't answer the probe, then the old commands are used.
// After a page reload the device can be busy (the chain length request saves settings to flash),
// so the probe is repeated a few times
const PROBE_TIMEOUT_MS = 500
const PROBE_ATTEMPTS = 4
const ANSWER_TIMEOUT_MS = 500
// Answers to request 60 come one per main loop pass, the timer restarts on each of them
const ALL_ANSWER_TIMEOUT_MS = 1000

// Unsigned value -> 7-bit groups, lowest first
export function toGroups(value, groups) {
    const result = []
    for (let i = 0; i < groups; i++) {
        result.push(value % 128)
        value = Math.floor(value / 128)
    }
    return result
}

export function fromGroups(data, offset, groups) {
    let value = 0
    for (let i = groups - 1; i >= 0; i--) {
        value = value * 128 + data[offset + i]
    }
    return value
}

// Setting description: {id, groups, toDevice?: value => elements, fromDevice?: elements => value}
export function encodeSetting(setting, value) {
    const elements = setting.toDevice ? setting.toDevice(value) : [value]
    return elements.flatMap((element) => toGroups(element, setting.groups))
}

export function decodeSetting(setting, data) {
    const elements = []
    for (let offset = 0; offset + setting.groups <= data.length; offset += setting.groups) {
        elements.push(fromGroups(data, offset, setting.groups))
    }
    return setting.fromDevice ? setting.fromDevice(elements) : elements[0]
}

export class SettingsProtocol {
    midi = null
    output = null
    active = false
    version = 0
    count = 0
    nextReq = 0
    probeToken = 0
    probing = false
    // `${keySecond}:${req}` -> {resolve, timer, timeout, values}, values is null unless answers are collected
    pending = new Map()
    // Inputs that answered requests to the selected output, CHANGED of other USB devices is skipped
    deviceInputs = new Set()
    listenedInputs = new Set()
    // Set by a page that needs them, called only for the selected device and its chain:
    // onItem(device, id, index, value) - an item of a list, changed on the device or asked for by any page
    // onDeviceMessage(device, command, body) - other SysEx of the device (own commands of the firmware)
    // onForeignValue(device, id, value) - an answer to another page
    // onMidiMessage(data) - everything but SysEx
    onItem = null
    onDeviceMessage = null
    onForeignValue = null
    onMidiMessage = null

    // onConnected() is called every time a device with this protocol is connected: the page reads its settings there
    // onProbed(active) is called after every probe, also when the result is the same as before
    constructor(onActiveChanged, onConnected, onChanged = null, onProbed = null) {
        this.onActiveChanged = onActiveChanged
        this.onConnected = onConnected
        this.onChanged = onChanged
        this.onProbed = onProbed
        this.messageHandler = (event) => this.handleMessage(event)
        this.stateHandler = () => {
            this.attachInputs()
            // A port opened later (after a reload inputs open one by one) - the device may answer now
            if (this.output && !this.active && !this.probing) this.probe()
        }
    }

    start() {
        this.ready = navigator.requestMIDIAccess({sysex: true}).then((midi) => {
            this.midi = midi
            this.midi.addEventListener("statechange", this.stateHandler)
            return this.attachInputs()
        })
        return this.ready
    }

    stop() {
        this.probeToken++
        for (const request of this.pending.values()) {
            clearTimeout(request.timer)
            request.resolve(null)
        }
        this.pending.clear()
        if (!this.midi) return
        this.midi.removeEventListener("statechange", this.stateHandler)
        for (const input of this.midi.inputs.values()) {
            input.removeEventListener("midimessage", this.messageHandler)
        }
        this.listenedInputs.clear()
    }

    // Answers come on cable 1, which is a separate input port, so every input is listened to.
    // Inputs are opened explicitly: after a reload they are closed and an answer sent before the open is lost
    attachInputs() {
        if (!this.midi) return Promise.resolve()
        const opening = []
        for (const input of this.midi.inputs.values()) {
            if (this.listenedInputs.has(input.id)) continue
            input.addEventListener("midimessage", this.messageHandler)
            this.listenedInputs.add(input.id)
            opening.push(input.open().catch((err) => console.warn("MIDI input is not opened", err)))
        }
        return Promise.all(opening)
    }

    setOutput(output) {
        // An unplugged device stays in the list as a disconnected port, it is the same as no device:
        // it has to be probed and read again when it comes back
        if (output && output.state === "disconnected") output = null

        // DeviceSelector re-emits the same device on every port state change, the probe isn't restarted then
        if (output && this.output && output.id === this.output.id && (this.active || this.probing)) return

        this.output = output || null
        this.deviceInputs.clear()
        this.probeToken++
        this.probing = false
        this.setActive(false)
        if (this.output) this.probe()
    }

    async probe() {
        const token = ++this.probeToken
        this.probing = true
        await this.ready

        let state = null
        for (let attempt = 0; attempt < PROBE_ATTEMPTS && !state; attempt++) {
            state = await this.state([KEY_FIRST, KEY_SECOND], PROBE_TIMEOUT_MS)
            if (token !== this.probeToken) return
        }

        this.probing = false
        this.version = state ? state.version : 0
        this.count = state ? state.count : 0
        const active = !!state && state.version >= MIN_VERSION
        console.log(`Protocol: ${active ? "settings by id" : "legacy commands"}`)
        this.setActive(active)
        if (this.onProbed) this.onProbed(active)
        if (active) this.onConnected()
    }

    setActive(active) {
        if (active === this.active) return
        this.active = active
        this.onActiveChanged(active)
    }

    // Resolves with the parsed answer, or with null when there is no answer in time
    // id: a VALUE answer about another setting is not taken (other pages ask with their own <req> too)
    request(flag, command, body = [], timeout = ANSWER_TIMEOUT_MS, collect = false, id = null) {
        if (!this.output) return Promise.resolve(null)

        const req = this.nextReq
        this.nextReq = (this.nextReq + 1) % 128
        const key = `${flag[1]}:${req}`

        return new Promise((resolve) => {
            const request = {resolve, timeout, id, values: collect ? [] : null}
            request.timer = setTimeout(() => this.finish(key, null), timeout)
            this.pending.set(key, request)
            this.output.send([0xF0, ...flag, command, req, ...body, 0xF7])
        })
    }

    finish(key, answer) {
        const request = this.pending.get(key)
        if (!request) return
        clearTimeout(request.timer)
        this.pending.delete(key)
        request.resolve(answer)
    }

    // {values: [VALUE...], state: STATE}
    getAll(flag) {
        return this.request(flag, REQ_ALL, [], ALL_ANSWER_TIMEOUT_MS, true)
    }

    // VALUE: {status, id, value: [groups...]}
    get(flag, id) {
        return this.request(flag, REQ_GET, [id], ANSWER_TIMEOUT_MS, false, id)
    }

    set(flag, id, value) {
        return this.request(flag, REQ_SET, [id, ...value], ANSWER_TIMEOUT_MS, false, id)
    }

    // Message without <req>, for own commands of the firmware
    send(flag, message) {
        if (this.output) this.output.send([0xF0, ...flag, ...message, 0xF7])
    }

    // Items of a list: {values: [ITEM...], state: STATE}, or {status} if the device has no such list
    getList(flag, id) {
        return this.request(flag, REQ_GET_ITEM, [id], ALL_ANSWER_TIMEOUT_MS, true, id)
    }

    // ITEM: {status, id, index, value: [groups...]}
    setItem(flag, id, index, value) {
        return this.request(flag, REQ_SET_ITEM, [id, index, ...value], ANSWER_TIMEOUT_MS, false, id)
    }

    // STATE: {version, count, generation, dirty}
    state(flag, timeout = ANSWER_TIMEOUT_MS) {
        return this.request(flag, REQ_STATE, [], timeout)
    }

    save(flag) {
        return this.request(flag, REQ_SAVE)
    }

    // ACTION: {status, action}
    action(flag, action) {
        return this.request(flag, REQ_ACTION, [action])
    }

    handleMessage(event) {
        const data = event.data
        if (data[0] < 0xF0) {
            if (this.onMidiMessage && this.active && this.deviceInputs.has(event.target.id)) this.onMidiMessage(data)
            return
        }
        if (data.length < 6 ||
            data[0] !== 0xF0 ||
            data[1] !== KEY_FIRST ||
            data[2] < KEY_SECOND ||
            data[data.length - 1] !== 0xF7) return

        const command = data[3]
        if (command === ANS_CHANGED) {
            if (this.onChanged && this.active && this.deviceInputs.has(event.target.id)) {
                this.onChanged(data[2] - KEY_SECOND, data[4], Array.from(data.slice(5, -1)))
            }
            return
        }
        const known = this.active && this.deviceInputs.has(event.target.id)
        if (command < ANS_VALUE || command > ANS_ITEM_CHANGED) {
            if (known && this.onDeviceMessage) this.onDeviceMessage(data[2] - KEY_SECOND, command, Array.from(data.slice(4, -1)))
            return
        }
        if (command === ANS_ITEM_CHANGED) {
            if (known && this.onItem) this.onItem(data[2] - KEY_SECOND, data[4], data[5], Array.from(data.slice(6, -1)))
            return
        }
        if (command === ANS_ITEM && data.length > 9 && known && this.onItem) {
            this.onItem(data[2] - KEY_SECOND, data[6], data[7], Array.from(data.slice(8, -1)))
        }

        const key = `${data[2]}:${data[4]}`
        const request = this.pending.get(key)
        if (!request) {
            if (command === ANS_VALUE && data.length > 8 && known && this.onForeignValue) {
                this.onForeignValue(data[2] - KEY_SECOND, data[6], Array.from(data.slice(7, -1)))
            }
            return
        }

        if (command === ANS_VALUE && data.length >= 8) {
            const value = {status: data[5], id: data[6], value: Array.from(data.slice(7, -1))}
            if (request.id !== null && value.id !== request.id) return
            this.deviceInputs.add(event.target.id)
            if (request.values) {
                request.values.push(value)
                clearTimeout(request.timer)
                request.timer = setTimeout(() => this.finish(key, null), request.timeout)
            } else {
                this.finish(key, value)
            }
        } else if (command === ANS_ITEM && data.length >= 9) {
            const item = {status: data[5], id: data[6], index: data[7], value: Array.from(data.slice(8, -1))}
            if (item.id !== request.id) return
            this.deviceInputs.add(event.target.id)
            if (request.values && item.status === 0) {
                request.values.push(item)
                clearTimeout(request.timer)
                request.timer = setTimeout(() => this.finish(key, null), request.timeout)
            } else {
                this.finish(key, item)
            }
        } else if (command === ANS_STATE && data.length >= 14) {
            this.deviceInputs.add(event.target.id)
            const state = {
                version: data[5],
                count: data[6],
                generation: fromGroups(data, 7, 5),
                dirty: data[12] === 1,
            }
            this.finish(key, request.values ? {values: request.values, state} : state)
        } else if (command === ANS_ACTION && data.length >= 8) {
            this.deviceInputs.add(event.target.id)
            this.finish(key, {status: data[5], action: data[6]})
        }
    }
}
