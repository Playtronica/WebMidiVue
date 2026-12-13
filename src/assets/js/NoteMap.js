// Note map of Scales (docs/midi-protocol.md of scales-firmware, "Note Map"): the weight plays the notes of
// learned objects. Everything goes over the settings protocol, the objects are a list of it
import { reactive } from "vue"
import { fromGroups, toGroups } from "@/assets/js/SettingsProtocol"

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
