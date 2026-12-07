// MIDI DIN daisy-chain: devices are addressed by the second key byte, F0 14 (0D + N) <cmd> ... F7,
// where N is the distance from the device connected over USB (0 = master).
export const KEY_FIRST = 0x14
export const KEY_SECOND = 0x0D
// Old request of the chain length; in the settings protocol the same number is the info id
export const CHAIN_LENGTH_COMMAND = 11

// Only the device that got the request is linked to an input, other USB devices are ignored
const LINK_TIMEOUT_MS = 1000

export function chainFlag(target) {
    return [KEY_FIRST, KEY_SECOND + target]
}

export class MidiChainTracker {
    output = null
    inputId = null
    length = 1
    linkUntil = 0
    midi = null
    listenedInputs = new Set()

    constructor(onLengthChanged) {
        this.onLengthChanged = onLengthChanged
        this.messageHandler = (event) => this.handleMessage(event)
        this.stateHandler = () => this.attachInputs()
    }

    async start() {
        this.midi = await navigator.requestMIDIAccess({sysex: true})
        this.midi.addEventListener("statechange", this.stateHandler)
        this.attachInputs()
    }

    stop() {
        if (!this.midi) return
        this.midi.removeEventListener("statechange", this.stateHandler)
        for (const input of this.midi.inputs.values()) {
            input.removeEventListener("midimessage", this.messageHandler)
        }
        this.listenedInputs.clear()
    }

    attachInputs() {
        if (!this.midi) return
        for (const input of this.midi.inputs.values()) {
            if (this.listenedInputs.has(input.id)) continue
            input.addEventListener("midimessage", this.messageHandler)
            this.listenedInputs.add(input.id)
        }
        // Linked input is gone - the device was unplugged
        if (this.inputId !== null) {
            const input = this.midi.inputs.get(this.inputId)
            if (!input || input.state !== "connected") {
                this.inputId = null
                this.setLength(1)
            }
        }
    }

    // Doesn't ask by itself: firmware with the settings protocol is asked with it (info id 11),
    // the old request is sent by the page only to older firmware
    setOutput(output) {
        // DeviceSelector re-emits the same device on every port state change
        if (output && this.output && output.id === this.output.id) return

        this.output = output || null
        this.inputId = null
        this.setLength(1)
    }

    // The device answered the old request, its notifications are taken from now on
    get linked() {
        return this.inputId !== null
    }

    // Old request F0 14 0D 0B F7, for firmware before PLSDK 3.0.
    // Each request makes that firmware save settings to flash, so it is sent only on device change
    // or when the user asks for it
    request() {
        if (!this.output || !this.midi) return
        this.linkUntil = Date.now() + LINK_TIMEOUT_MS
        this.output.send([0xF0, KEY_FIRST, KEY_SECOND, CHAIN_LENGTH_COMMAND, 0xF7])
    }

    // Answer and change notification: F0 14 0D 0B <n> F7
    handleMessage(event) {
        const data = event.data
        if (data.length !== 6 ||
            data[0] !== 0xF0 ||
            data[1] !== KEY_FIRST ||
            data[2] !== KEY_SECOND ||
            data[3] !== CHAIN_LENGTH_COMMAND ||
            data[5] !== 0xF7) return

        const inputId = event.target.id
        if (this.inputId === null) {
            if (Date.now() > this.linkUntil) return
            this.inputId = inputId
        } else if (inputId !== this.inputId) {
            return
        }

        this.setLength(Math.max(1, data[4]))
    }

    // The length read with the settings protocol is set here too: the tracker resets it when the device is gone
    setLength(length) {
        if (length === this.length) return
        this.length = length
        this.onLengthChanged(length)
    }
}
