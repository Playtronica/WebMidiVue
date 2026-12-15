// Note map of Scales (docs/midi-protocol.md of scales-firmware, "Note Map"): the weight plays the notes of
// learned objects. The objects are a list of the settings protocol, or old style: Sasha's own commands
import { reactive } from "vue"
import { KEY_SECOND } from "@/assets/js/MidiChain"
import { fromGroups, LISTS_VERSION, toGroups } from "@/assets/js/SettingsProtocol"

export const NOTE_MAP_ON_ID = 17
// The next three are not saved: they are back to the defaults after a restart
export const WEIGHT_STREAM_ID = 18
export const SETTLE_ID = 19       // ms
export const BEND_RANGE_ID = 20   // 100 sensor counts
export const POINTS_ID = 21       // list: note, weight
export const WEIGHT_ID = 22       // sensor counts, sent by the device while WEIGHT_STREAM_ID is on

export const MAX_POINTS = 16
export const NO_NOTE = 127
export const MAX_NOTE = NO_NOTE - 1
// Lighter points are not taken: the adaptive tare of the firmware takes such a weight for drift
export const MIN_WEIGHT = 4000

const NOTE_GROUPS = 1
const WEIGHT_GROUPS = 4

export function encodePoint({note, weight}) {
    return [...toGroups(note, NOTE_GROUPS), ...toGroups(weight, WEIGHT_GROUPS)]
}

// Returns null if the item is not used
export function decodePoint(index, data) {
    const note = fromGroups(data, 0, NOTE_GROUPS)
    return note === NO_NOTE ? null : {index, note, weight: fromGroups(data, NOTE_GROUPS, WEIGHT_GROUPS)}
}

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"]

export function noteName(note) {
    return NOTE_NAMES[note % 12] + (Math.floor(note / 12) - 1)
}

// The same zones as zone_note() of the firmware: split halfway between the weights, silence below half of the
// lightest one, the last zone has no end. Points without weight are skipped. points: [{index, note, weight}]
export function noteZones(points) {
    const sorted = points.filter((point) => point.weight > 0).sort((a, b) => a.weight - b.weight || a.index - b.index)
    return sorted.map((point, i) => ({
        point,
        from: i === 0
            ? Math.trunc(point.weight / 2)
            : sorted[i - 1].weight + Math.trunc((point.weight - sorted[i - 1].weight) / 2),
        to: i === sorted.length - 1
            ? Infinity
            : point.weight + Math.trunc((sorted[i + 1].weight - point.weight) / 2),
    }))
}

export function zoneAt(zones, weight) {
    return zones.find((zone) => weight >= zone.from && weight < zone.to) ?? null
}

// Measured on one device, others differ: hence the calibration. It is kept in the browser
export const DEFAULT_COUNTS_PER_GRAM = 776.8
const COUNTS_PER_GRAM_KEY = "ScalesCountsPerGram"

export const calibration = reactive({
    countsPerGram: Number(localStorage.getItem(COUNTS_PER_GRAM_KEY)) || DEFAULT_COUNTS_PER_GRAM,
})

export function setCountsPerGram(value) {
    calibration.countsPerGram = value
    localStorage.setItem(COUNTS_PER_GRAM_KEY, value)
}

export function formatGrams(counts) {
    const value = counts / calibration.countsPerGram
    return `${value < 100 ? value.toFixed(1) : Math.round(value)} g`
}

// How the note map is read and changed. Both kinds have the same methods; each returns null when the device
// doesn't answer (the caller asks again), a point is {index, note, weight}

// Lists of the settings protocol, the firmware of PR scales-firmware#5 and later
export class NoteMapList {
    oldStyle = false

    constructor(protocol) {
        this.protocol = protocol
    }

    // true, false - the firmware has no note map
    async supported(flag) {
        // Firmware without lists doesn't answer a request for one at all
        const state = await this.protocol.state(flag)
        return state && state.version >= LISTS_VERSION
    }

    async points(flag) {
        const list = await this.protocol.getList(flag, POINTS_ID)
        if (!list?.values) return null
        return list.values.map((item) => decodePoint(item.index, item.value)).filter((point) => point)
    }

    // false - the device didn't take it (too light)
    async setPoint(flag, point) {
        const answer = await this.protocol.setItem(flag, POINTS_ID, point.index, encodePoint(point))
        return answer && answer.status === 0
    }

    learn(flag, point) {
        return this.setPoint(flag, point)
    }
}

// Old style: the own SysEx commands of Sasha's firmware and his visualizer (72, 74-77). The firmware with lists
// knows them too. The weight comes only from the device connected over USB
const CMD_WEIGHT = 0x72
const CMD_LEARN = 0x74
const CMD_POINT = 0x75
const CMD_GET = 0x76
const CMD_CLEAR = 0x77
// Signed sensor counts, sent with this offset
const OLD_WEIGHT_OFFSET = 2 ** 27
const ANSWER_TIMEOUT_MS = 500

export class NoteMapOldStyle {
    oldStyle = true
    waiting = null

    // onWeight(device, weight), onPoint(device, point or null, index), onCleared(device): also from other pages
    constructor(protocol, {onWeight, onPoint, onCleared}) {
        this.protocol = protocol
        this.onWeight = onWeight
        this.onPoint = onPoint
        this.onCleared = onCleared
    }

    async supported(flag) {
        const answer = await this.protocol.get(flag, NOTE_MAP_ON_ID)
        return answer && answer.status === 0
    }

    async points(flag) {
        const points = []
        const count = await this.request(flag, [CMD_GET], (command, body) => {
            if (command === CMD_POINT) {
                const point = this.parsePoint(body)
                if (point) points.push(point)
            }
            return command === CMD_CLEAR ? body[0] : undefined
        })
        return count === points.length ? points : null
    }

    // The device always takes it
    async setPoint(flag, {index, note, weight}) {
        const answer = await this.request(flag,
            [CMD_POINT, index, note, ...toGroups(weight + OLD_WEIGHT_OFFSET, WEIGHT_GROUPS)], this.answerFor(index))
        return answer === null ? null : true
    }

    // The device takes its own weight now, not the one the page has
    async learn(flag, {index, note}) {
        const answer = await this.request(flag, [CMD_LEARN, index, note], this.answerFor(index))
        return answer === null ? null : true
    }

    answerFor(index) {
        return (command, body) => command === CMD_POINT && body[0] === index ? true : undefined
    }

    // take(command, body) returns the result when the answer is complete, undefined before that
    request(flag, message, take) {
        if (!this.protocol.output) return Promise.resolve(null)
        return new Promise((resolve) => {
            const finish = (answer) => {
                clearTimeout(this.waiting?.timer)
                this.waiting = null
                resolve(answer)
            }
            this.waiting = {device: flag[1] - KEY_SECOND, take, finish, timer: setTimeout(() => finish(null), ANSWER_TIMEOUT_MS)}
            this.protocol.send(flag, message)
        })
    }

    // SysEx of the device which is not a part of the settings protocol
    handleMessage(device, command, body) {
        if (command === CMD_WEIGHT && body.length === WEIGHT_GROUPS) {
            this.onWeight(device, fromGroups(body, 0, WEIGHT_GROUPS) - OLD_WEIGHT_OFFSET)
            return
        }
        const isPoint = command === CMD_POINT && body.length === 2 + WEIGHT_GROUPS
        const isCount = command === CMD_CLEAR && body.length === 1
        if (!isPoint && !isCount) return

        if (isPoint) this.onPoint(device, this.parsePoint(body), body[0])
        if (isCount && body[0] === 0) this.onCleared(device)
        if (this.waiting?.device === device) {
            const answer = this.waiting.take(command, body)
            if (answer !== undefined) this.waiting.finish(answer)
        }
    }

    parsePoint(body) {
        if (body[1] === NO_NOTE) return null
        return {index: body[0], note: body[1], weight: fromGroups(body, 2, WEIGHT_GROUPS) - OLD_WEIGHT_OFFSET}
    }
}
