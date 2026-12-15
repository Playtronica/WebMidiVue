<template>
  <div class="note-map">
    <p v-if="!active" class="text-center m-3">Connect Scales to see the note map.</p>
    <p v-else-if="supported === false" class="text-center m-3">
      {{ oldStyle ? "This firmware has no note map." : "This firmware has no note map, or an older one: try Note Map (old style), or update the firmware." }}
    </p>
    <p v-else-if="supported === null" class="text-center m-3">
      {{ loading ? "Reading the note map…" : "Scales did not answer. Press READ to try again." }}
    </p>

    <template v-else>
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
        <div class="form-check form-switch fs-5 mb-0">
          <input :id="`${idPrefix}on`" class="form-check-input" type="checkbox" role="switch" :checked="on" :disabled="busy"
                 @change="setOn($event.target.checked)">
          <label class="form-check-label" :for="`${idPrefix}on`">Play learned objects</label>
        </div>
        <div class="text-end">
          <div class="weight">{{ weight === null ? "–" : grams(weight) }}</div>
          <div class="text-secondary">{{ soundText }}</div>
        </div>
      </div>

      <div class="chart" :class="{'chart-off': !on}" role="img" :aria-label="chartText">
        <div v-for="zone in chartZones" :key="zone.key" class="zone" :class="{'zone-active': zone.active}"
             :style="zone.style" :title="zone.title">
          <span v-if="zone.width >= 5">{{ zone.label }}</span>
        </div>
        <div v-for="zone in zones" :key="`object-${zone.point.index}`" class="object-mark"
             :style="{left: percent(zone.point.weight) + '%'}"></div>
        <div v-if="weight !== null" class="needle" :style="{left: percent(weight) + '%'}"></div>
      </div>
      <div class="d-flex justify-content-between text-secondary small">
        <span>0 g</span><span>{{ grams(chartMax) }}</span>
      </div>

      <div class="bend" title="Pitch bend sent by Scales">
        <span class="small text-secondary">Pitch bend</span>
        <div class="bend-track">
          <div class="bend-center"></div>
          <div class="bend-value" :style="bendStyle"></div>
        </div>
        <span class="small bend-number">{{ bendText }}</span>
      </div>

      <div class="d-flex flex-wrap align-items-end gap-2 my-3">
        <div>
          <div class="mb-1">MIDI note (0–{{ MAX_NOTE }})</div>
          <NoteInput v-model="note" label="MIDI note for the object on the scales"/>
        </div>
        <button class="btn btn-primary" :disabled="busy || !!learnBlocked" @click="learn(learnIndex)">
          {{ samePoint ? `Replace ${noteName(samePoint.note)} with ${noteName(note)}` : `Learn this object as ${noteName(note)}` }}
        </button>
        <span class="text-secondary learn-hint">{{ learnBlocked }}</span>
      </div>
      <div v-if="error" class="alert alert-danger" role="alert">{{ error }}</div>

      <table v-if="points.length" class="table align-middle">
        <thead><tr><th>Note</th><th>Weight</th><th class="text-end">{{ points.length }} of {{ MAX_POINTS }}</th></tr></thead>
        <tbody>
          <tr v-for="point in sortedPoints" :key="point.index">
            <td>
              <NoteInput :key="noteInputsKey" :model-value="point.note"
                         :label="`MIDI note of the object of ${grams(point.weight)}`"
                         @update:model-value="(value) => changeNote(point, value)"/>
            </td>
            <td>{{ point.weight > 0 ? grams(point.weight) : "no weight" }}</td>
            <td class="text-end">
              <button class="btn btn-outline-danger btn-sm" :disabled="busy" @click="deletePoint(point)">Delete</button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="text-secondary">No objects yet. Put one on the scales, choose a note and learn it.</p>
      <div v-if="points.length" class="text-end mb-3">
        <button v-if="!confirmClear" class="btn btn-outline-danger btn-sm" :disabled="busy" @click="confirmClear = true">
          Delete all
        </button>
        <template v-else>
          <span class="me-2">Delete all objects?</span>
          <button class="btn btn-danger btn-sm me-2" :disabled="busy" @click="clear">Delete all</button>
          <button class="btn btn-outline-secondary btn-sm" @click="confirmClear = false">Cancel</button>
        </template>
      </div>

      <div class="row">
        <div class="col-md mb-3">
          <label :for="`${idPrefix}settle`" class="form-label">Wait before a new note: {{ settle }} ms</label>
          <input :id="`${idPrefix}settle`" v-model.number="settle" type="range" class="form-range" min="0" max="2000" step="10"
                 @change="setRuntime(SETTLE_ID, settle)">
          <div v-if="settle === 0" class="small text-secondary">With 0 ms a press changes the note and does not bend it.</div>
        </div>
        <div class="col-md mb-3">
          <label :for="`${idPrefix}bend`" class="form-label">
            Press for the full bend: {{ bendRange ? grams(bendRange * 100) : "bend is off" }}
          </label>
          <input :id="`${idPrefix}bend`" v-model.number="bendRange" type="range" class="form-range" min="0" max="5000" step="10"
                 @change="setRuntime(BEND_RANGE_ID, bendRange)">
        </div>
      </div>
      <p class="small text-secondary">
        These two return to 150 ms and about 300 g when Scales restarts. Objects are saved on Scales, not in presets.
      </p>

      <details>
        <summary>Calibrate grams</summary>
        <p class="small text-secondary mt-2">
          Put an object of known weight on the scales and enter its weight. It only changes the grams on this page, in this browser.
        </p>
        <div class="d-flex flex-wrap align-items-center gap-2">
          <input v-model.number="knownGrams" type="number" min="1" class="form-control known-grams"
                 placeholder="grams" aria-label="Known weight in grams">
          <button class="btn btn-outline-primary" :disabled="!(knownGrams > 0) || !!weightBlocked" @click="calibrate">Calibrate</button>
          <button class="btn btn-outline-secondary" @click="setCountsPerGram(DEFAULT_COUNTS_PER_GRAM)">Reset</button>
          <span class="small text-secondary">{{ weightBlocked || `${calibration.countsPerGram.toFixed(1)} sensor counts per gram` }}</span>
        </div>
      </details>
    </template>
  </div>
</template>

<script>
import NoteInput from "@/components/ScalesPage/NoteInput.vue"
import { chainFlag } from "@/assets/js/MidiChain"
import { fromGroups, toGroups } from "@/assets/js/SettingsProtocol"
import {
  BEND_RANGE_ID, calibration, DEFAULT_COUNTS_PER_GRAM, formatGrams, MAX_NOTE, MAX_POINTS, MIN_WEIGHT, NO_NOTE,
  NOTE_MAP_ON_ID, NoteMapList, NoteMapOldStyle, noteName, noteZones, POINTS_ID, decodePoint, setCountsPerGram,
  SETTLE_ID, WEIGHT_STREAM_ID, zoneAt
} from "@/assets/js/NoteMap"

const FIRST_NOTE = 60

// The device sends the average of its last 4 samples (~360 ms): the weight must be steady for longer than that
const STEADY_MS = 600
// The same tolerance as in the firmware
const steadyTolerance = (weight) => 1000 + Math.abs(weight) / 50

const SETTING_GROUPS = {[NOTE_MAP_ON_ID]: 1, [SETTLE_ID]: 2, [BEND_RANGE_ID]: 2}
const REQUEST_ATTEMPTS = 3
const BEND_CENTER = 8192

export default {
  name: "NoteMap",
  components: {NoteInput},
  props: {
    // SettingsProtocol of the page
    protocol: {type: Object, required: true},
    active: {type: Boolean, required: true},
    // {device: sensor counts}, filled by ChainDevices
    weights: {type: Object, required: true},
    // Puts a function into the exchange queue of the page
    exchange: {type: Function, required: true},
    // Slaves play on channel 1 instead of their own
    oneChannel: {type: Boolean, default: false},
    // Sasha's own commands instead of the lists of the settings protocol: for his firmware and visualizer
    oldStyle: {type: Boolean, default: false},
  },
  data() {
    return {
      calibration, MAX_NOTE, MAX_POINTS, SETTLE_ID, BEND_RANGE_ID, DEFAULT_COUNTS_PER_GRAM,
      device: 0,
      supported: null, // null - not known yet
      loading: false,
      busy: false,
      error: "",
      on: false,
      points: [],
      steady: false,
      bend: BEND_CENTER,
      settle: 150,
      bendRange: 2330,
      note: FIRST_NOTE,
      noteInputsKey: 0,
      confirmClear: false,
      knownGrams: null,
      // Old style: the weight sent by the device on USB
      oldWeight: null,
    }
  },
  computed: {
    idPrefix() {
      return this.oldStyle ? "note-map-old-" : "note-map-"
    },
    weight() {
      if (this.oldStyle) return this.device === 0 ? this.oldWeight : null
      return this.weights[this.device] ?? null
    },
    zones() {
      return noteZones(this.points)
    },
    sortedPoints() {
      return [...this.points].sort((a, b) => a.weight - b.weight || a.index - b.index)
    },
    activeZone() {
      return this.weight === null ? null : zoneAt(this.zones, this.weight)
    },
    chartMax() {
      const step = 100 * this.calibration.countsPerGram
      const heaviest = Math.max(0, ...this.points.map((point) => point.weight)) * 1.25
      return Math.max(2, Math.ceil(Math.max(heaviest, this.weight ?? 0) / step)) * step
    },
    chartZones() {
      const silentTo = this.zones.length ? this.zones[0].from : this.chartMax
      const silent = {
        key: "silent", label: "silent", title: "No note", active: false, width: this.percent(silentTo),
        style: {left: 0, width: this.percent(silentTo) + "%"},
      }
      return [silent, ...this.zones.map((zone) => {
        const left = this.percent(zone.from)
        const width = this.percent(zone.to) - left
        const name = this.noteName(zone.point.note)
        return {
          key: zone.point.index,
          label: name,
          title: `${name}: from ${this.grams(zone.from)}${zone.to === Infinity ? "" : ` to ${this.grams(zone.to)}`}`,
          active: zone === this.activeZone,
          width,
          style: {left: left + "%", width: width + "%", backgroundColor: `hsl(${zone.point.note % 12 * 30} 75% 82%)`},
        }
      })]
    },
    chartText() {
      return "Weight zones: " + (this.chartZones.slice(1).map((zone) => zone.title).join(", ") || "none")
    },
    soundText() {
      if (!this.on) return "off: Scales plays its scale"
      if (!this.zones.length) return "no objects: Scales plays its scale"
      return this.activeZone ? `zone of ${this.noteName(this.activeZone.point.note)}` : "silent"
    },
    bendStyle() {
      const shift = (this.bend - BEND_CENTER) / BEND_CENTER * 50
      return {left: Math.min(50, 50 + shift) + "%", width: Math.abs(shift) + "%"}
    },
    bendText() {
      const value = Math.round((this.bend - BEND_CENTER) / BEND_CENTER * 100)
      return `${value > 0 ? "+" : ""}${value}%`
    },
    weightBlocked() {
      if (this.oldStyle && this.device !== 0) return "Old style: only Master sends its weight"
      if (this.weight === null) return "Waiting for the weight…"
      if (this.weight < MIN_WEIGHT) return `Put an object on the scales, ${Math.ceil(MIN_WEIGHT / this.calibration.countsPerGram)} g or heavier`
      return this.steady ? "" : "Hold still…"
    },
    // The same object again: its point is replaced, two points of one weight would leave one of them without a zone
    samePoint() {
      if (this.weight === null) return null
      return this.points.find((point) => point.weight > 0 &&
          Math.abs(point.weight - this.weight) <= steadyTolerance(point.weight)) ?? null
    },
    learnIndex() {
      if (this.samePoint) return this.samePoint.index
      const used = new Set(this.points.map((point) => point.index))
      return Array.from({length: MAX_POINTS}, (_, i) => i).find((i) => !used.has(i)) ?? -1
    },
    learnBlocked() {
      if (this.weightBlocked) return this.weightBlocked
      return this.learnIndex < 0 ? `All ${MAX_POINTS} objects are used, delete one first` : ""
    },
  },
  watch: {
    active(active) {
      if (active) return
      this.supported = null
      this.resetDevice()
    },
    weight(weight) {
      if (weight === null) return
      this.samples.push({weight, time: performance.now()})
      this.checkSteady()
    },
  },
  methods: {
    noteName,

    grams: formatGrams,

    percent(counts) {
      return Math.min(100, Math.max(0, counts / this.chartMax * 100))
    },

    resetDevice() {
      this.points = []
      this.on = false
      // The weight of this device can be known already, its next change comes only with the next sample
      this.samples = this.weight === null ? [] : [{weight: this.weight, time: performance.now()}]
      this.steady = false
      this.bend = BEND_CENTER
      this.confirmClear = false
      this.error = ""
    },

    // Reads the map of the device, called by the page every time it reads the settings
    async load(device) {
      const token = ++this.loadToken
      const cancelled = () => token !== this.loadToken || !this.active
      if (device !== this.device) {
        this.device = device
        this.supported = null
        this.resetDevice()
      }
      this.loading = true
      await this.exchange(async () => {
        if (cancelled()) return
        const supported = await this.request((flag) => this.backend.supported(flag), device)
        if (cancelled()) return
        if (!supported) {
          // false - the firmware has no note map, null - no answer
          this.supported = supported === false ? false : null
          return
        }
        const points = await this.request((flag) => this.backend.points(flag), device)
        if (cancelled()) return
        if (!points) return
        for (const id of Object.keys(SETTING_GROUPS).map(Number)) {
          const answer = await this.request((flag) => this.protocol.get(flag, id), device)
          if (cancelled()) return
          if (answer?.status === 0) this.applySetting(id, answer.value)
        }
        this.points = points
        if (this.oldStyle && device === 0) {
          this.oldStream = true
          await this.request((flag) => this.protocol.set(flag, WEIGHT_STREAM_ID, [1]), device)
        }
        this.supported = true
      })
      if (token !== this.loadToken) return
      this.loading = false
    },

    // send(flag) returns null when there is no answer
    async request(send, device) {
      for (let attempt = 0; attempt < REQUEST_ATTEMPTS; attempt++) {
        const answer = await send(chainFlag(device))
        if (answer !== null && answer !== undefined) return answer
      }
      return null
    },

    async setSetting(device, id, value) {
      const answer = await this.request(
          (flag) => this.protocol.set(flag, id, toGroups(value, SETTING_GROUPS[id])), device)
      return answer?.status === 0
    },

    applySetting(id, groups) {
      const value = fromGroups(groups, 0, groups.length)
      if (id === NOTE_MAP_ON_ID) this.on = value === 1
      if (id === SETTLE_ID) this.settle = value
      if (id === BEND_RANGE_ID) this.bendRange = value
    },

    // Changed on the device or by another page
    settingChanged(device, id, groups) {
      if (device === this.device && id in SETTING_GROUPS) this.applySetting(id, groups)
    },

    // An item of a list: changed by this page, by another one or on the device
    itemReceived(device, id, index, value) {
      if (!this.oldStyle && id === POINTS_ID) this.pointReceived(device, decodePoint(index, value), index)
    },

    pointReceived(device, point, index) {
      if (device !== this.device) return
      const others = this.points.filter((item) => item.index !== index)
      this.points = point ? [...others, point] : others
    },

    // Own commands of the firmware: only the old style uses them
    deviceMessage(device, command, body) {
      if (this.oldStyle) this.backend.handleMessage(device, command, body)
    },

    // The page is left: there is no time to wait for the answer
    stopOldStream() {
      if (!this.oldStream) return
      this.oldStream = false
      this.protocol.set(chainFlag(0), WEIGHT_STREAM_ID, [0]).catch(() => {})
    },

    midiMessage(data) {
      if (data.length === 3 && data[0] === (0xE0 | (this.oneChannel ? 0 : this.device))) {
        this.bend = data[1] | data[2] << 7
      }
    },

    // The device sends only changes of the weight, so the last sample before the window still counts in it
    checkSteady() {
      const start = performance.now() - STEADY_MS
      while (this.samples.length > 1 && this.samples[1].time <= start) this.samples.shift()
      if (!this.samples.length || this.samples[0].time > start) {
        this.steady = false
        return
      }
      const weights = this.samples.map((sample) => sample.weight)
      this.steady = Math.max(...weights) - Math.min(...weights) <= steadyTolerance(this.weight)
    },

    // Runs a change of the map on the device. change(device) returns false when it is not done
    async change(change) {
      const device = this.device
      this.busy = true
      this.error = ""
      const done = await this.exchange(() => change(device)).catch(() => false)
      this.busy = false
      if (!done && device === this.device) this.error = "Scales did not take the change. Check the connection and press READ."
      return !!done
    },

    async setPoint(device, point) {
      return await this.request((flag) => this.backend.setPoint(flag, point), device) === true
    },

    async learn(index) {
      const {note, weight} = this
      const learnt = (device) => this.request((flag) => this.backend.learn(flag, {index, note, weight}), device)
      if (!await this.change(async (device) => await learnt(device) === true)) return
      // Next white key for the next object
      let next = note + 1
      while (noteName(next).includes("♯")) next++
      if (next <= MAX_NOTE) this.note = next
    },

    async changeNote(point, note) {
      const done = await this.change((device) => this.setPoint(device, {...point, note}))
      // The inputs go back to the notes the device has
      if (!done) this.noteInputsKey++
    },

    deletePoint(point) {
      return this.change((device) => this.setPoint(device, {...point, note: NO_NOTE}))
    },

    async clear() {
      const points = this.points
      await this.change(async (device) => {
        for (const point of points) {
          if (!await this.setPoint(device, {...point, note: NO_NOTE})) return false
        }
        return true
      })
      this.confirmClear = false
    },

    async setOn(on) {
      const before = this.on
      this.on = on
      if (!await this.change((device) => this.setSetting(device, NOTE_MAP_ON_ID, on ? 1 : 0))) this.on = before
    },

    setRuntime(id, value) {
      return this.change((device) => this.setSetting(device, id, value))
    },

    calibrate() {
      setCountsPerGram(this.weight / this.knownGrams)
    },

    setCountsPerGram,
  },
  created() {
    // Not reactive: used only between the messages
    this.samples = []
    this.loadToken = 0
    this.oldStream = false
    this.backend = this.oldStyle
        ? new NoteMapOldStyle(this.protocol, {
          onWeight: (device, weight) => {
            if (device === 0) this.oldWeight = weight
          },
          onPoint: (device, point, index) => this.pointReceived(device, point, index),
          onCleared: (device) => {
            if (device === this.device) this.points = []
          },
        })
        : new NoteMapList(this.protocol)
  },
  mounted() {
    this.steadyTimer = setInterval(() => this.checkSteady(), 200)
    window.addEventListener("pagehide", this.stopOldStream)
  },
  beforeUnmount() {
    clearInterval(this.steadyTimer)
    window.removeEventListener("pagehide", this.stopOldStream)
    this.stopOldStream()
  },
}
</script>

<style scoped>
.weight {
  font-size: 2rem;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.chart {
  position: relative;
  height: 84px;
  border: 1px solid;
  border-radius: 5px;
  overflow: hidden;
}

.chart-off .zone {
  opacity: .4;
}

.zone {
  position: absolute;
  top: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #eee;
  border-right: 1px solid #fff;
  white-space: nowrap;
}

.zone-active {
  font-weight: bold;
  box-shadow: inset 0 -8px 0 #0d6efd;
}

.object-mark {
  position: absolute;
  top: 0;
  height: 14px;
  border-left: 2px dotted #555;
}

.needle {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 3px;
  margin-left: -1px;
  background-color: #dc3545;
  transition: left .09s linear;
}

.bend {
  display: flex;
  align-items: center;
  gap: .75rem;
  margin-top: .5rem;
}

.bend-track {
  position: relative;
  flex-grow: 1;
  height: 10px;
  border-radius: 5px;
  overflow: hidden;
  background-color: #eee;
}

.bend-center {
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  border-left: 1px solid #555;
}

.bend-value {
  position: absolute;
  top: 0;
  bottom: 0;
  background-color: #0d6efd;
}

.bend-number {
  width: 3.5rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.known-grams {
  width: 7rem;
}
</style>
