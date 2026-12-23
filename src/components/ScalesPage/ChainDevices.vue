<template>
  <div class="chain-devices">
    <div class="mb-1">🔗 Target Device ({{ chainLength }} in chain)</div>
    <div class="d-flex flex-wrap justify-content-center gap-2" role="group" aria-label="Target Device">
      <button v-for="block in blocks" :key="block.device" type="button" class="btn device-block" :disabled="!connected"
              :class="block.selected ? 'btn-primary' : 'btn-outline-primary'"
              :aria-pressed="block.selected" @click="select(block.device, $event)">
        <span class="d-block">{{ block.name }}</span>
        <span class="device-weight">{{ block.text }}</span>
        <span v-if="block.version" class="d-block small">{{ block.version }}</span>
      </button>
    </div>
    <div v-if="chainLength > 1" class="small text-secondary mt-1">
      <template v-if="targets.length > 1">
        Changes and firmware updates go to all selected devices. The page shows {{ deviceName(targets[0]) }}, Note Map changes only it.
      </template>
      <template v-else>{{ addKey }}+click to select several devices, Shift+click to select a row of them.</template>
    </div>
    <button type="button" class="btn btn-primary w-100 mt-2" :disabled="!connected" @click="$emit('update')">Update</button>
  </div>
</template>

<script>
import { chainFlag } from "@/assets/js/MidiChain"
import { fromGroups } from "@/assets/js/SettingsProtocol"
import { formatGrams, WEIGHT_ID, WEIGHT_STREAM_ID } from "@/assets/js/NoteMap"

const REQUEST_ATTEMPTS = 3
// Info id of the firmware version: major, minor, patch
const VERSION_ID = 126

// Devices of the chain with their weights and firmware versions, the selected ones get the settings of the page.
// The devices send the weight themselves while the page is open
export default {
  name: "ChainDevices",
  props: {
    // SettingsProtocol of the page
    protocol: {type: Object, required: true},
    active: {type: Boolean, required: true},
    connected: {type: Boolean, required: true},
    chainLength: {type: Number, required: true},
    // Numbers of the selected devices from the master, never empty. The page shows the first of them
    targets: {type: Array, required: true},
    // Puts a function into the exchange queue of the page
    exchange: {type: Function, required: true},
    // {device: sensor counts}, shared with the note map. Devices with an older firmware are not here
    weights: {type: Object, required: true},
    // {device: "v1.2.3"}, shared with the firmware update. Devices which didn't answer are not here
    versions: {type: Object, required: true},
  },
  emits: ["select", "update"],
  computed: {
    blocks() {
      return Array.from({length: this.chainLength}, (_, device) => ({
        device,
        selected: this.targets.includes(device),
        name: this.deviceName(device),
        text: device in this.weights ? formatGrams(this.weights[device]) : "–",
        version: this.versions[device],
      }))
    },
    devices() {
      return Object.keys(this.weights).map(Number).sort((a, b) => a - b)
    },
  },
  watch: {
    active() {
      this.sync()
    },
    chainLength() {
      this.sync()
    },
  },
  methods: {
    deviceName: (device) => device === 0 ? "Master" : `Slave ${device}`,

    // As in a list of files: a click selects one device, with Cmd/Ctrl it adds the device or takes it away,
    // with Shift it selects all devices from the last clicked one. One always stays selected
    select(device, {metaKey, ctrlKey, shiftKey}) {
      const add = metaKey || ctrlKey
      let targets = [device]
      if (shiftKey) {
        const start = this.targets.includes(this.rangeStart) ? this.rangeStart : this.targets[0]
        const step = device < start ? -1 : 1
        const range = Array.from({length: Math.abs(device - start) + 1}, (_, i) => start + i * step)
        targets = add ? [...new Set([...this.targets, ...range])] : range
      } else {
        this.rangeStart = device
        if (add) {
          targets = this.targets.includes(device)
              ? this.targets.filter((target) => target !== device)
              : [...this.targets, device]
        }
      }
      if (targets.length) this.$emit("select", targets)
    },

    // Reads the version and turns the weight on in every device: after a connection, and again after a read,
    // a restarted device has it off
    async sync() {
      const token = ++this.syncToken
      const count = this.active ? this.chainLength : 0
      for (const device of this.devices) {
        if (device >= count) this.forget(device)
      }
      for (const device of Object.keys(this.versions)) {
        if (device >= count) this.setVersion(device, null)
      }
      for (let device = 0; device < count; device++) {
        await this.exchange(async () => {
          if (token !== this.syncToken) return
          await this.readVersion(device)
          await this.turnOn(device)
        })
      }
    },

    async readVersion(device) {
      const answer = await this.request(() => this.protocol.get(chainFlag(device), VERSION_ID))
      this.setVersion(device, answer?.status === 0 ? `v${answer.value.join(".")}` : null)
    },

    // The object is shared with the page on purpose
    /* eslint-disable vue/no-mutating-props */
    setVersion(device, version) {
      if (version) this.versions[device] = version
      else delete this.versions[device]
    },
    /* eslint-enable vue/no-mutating-props */

    async turnOn(device) {
      const flag = chainFlag(device)
      const weight = await this.request(() => this.protocol.get(flag, WEIGHT_ID))
      if (weight?.status !== 0) {
        this.forget(device)
        return
      }
      this.setWeight(device, weight.value)
      await this.request(() => this.protocol.set(flag, WEIGHT_STREAM_ID, [1]))
    },

    async request(send) {
      for (let attempt = 0; attempt < REQUEST_ATTEMPTS; attempt++) {
        const answer = await send()
        if (answer) return answer
      }
      return null
    },

    setWeight(device, groups) {
      // The object is shared with the page on purpose
      // eslint-disable-next-line vue/no-mutating-props
      this.weights[device] = fromGroups(groups, 0, groups.length)
    },

    forget(device) {
      // eslint-disable-next-line vue/no-mutating-props
      delete this.weights[device]
    },

    // A value sent by the device itself or asked for by another page
    valueReceived(device, id, groups) {
      if (id === WEIGHT_ID && device in this.weights) this.setWeight(device, groups)
      // Another page was closed and turned it off
      if (id === WEIGHT_STREAM_ID && groups[0] === 0 && device in this.weights) this.sync()
    },

    // The page is left: there is no time to wait for the answers
    stop() {
      this.syncToken++
      for (const device of this.devices) {
        this.protocol.set(chainFlag(device), WEIGHT_STREAM_ID, [0]).catch(() => {})
        this.forget(device)
      }
    },
  },
  created() {
    this.addKey = /Mac/.test(navigator.platform) ? "Cmd" : "Ctrl"
    this.syncToken = 0
    // The last device clicked without Shift
    this.rangeStart = 0
  },
  mounted() {
    window.addEventListener("pagehide", this.stop)
  },
  beforeUnmount() {
    window.removeEventListener("pagehide", this.stop)
    this.stop()
  },
}
</script>

<style scoped>
.device-block {
  flex: 1 1 8rem;
  max-width: 16rem;
}

.device-weight {
  font-size: 1.5rem;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
</style>
