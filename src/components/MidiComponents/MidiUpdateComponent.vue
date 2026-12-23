<script>
// Update of the firmware over MIDI. If the firmware of the device can't do it (or hangs), there are two other ways,
// both with the boot loader in ROM: over WebUSB in Chrome and Edge, and copying of the file to the RPI-RP2 disk
import { LoadFirmware } from "@/assets/js/LoadFirmware";
import { MidiUpdate, PROTOCOL_CHECKED } from "@/assets/js/MidiUpdate";
import { bootDevice } from "@/assets/js/SysExCommand";
import { appImage, parseUf2 } from "@/assets/js/Uf2";
import { checkImage, chooseUsbDevice, usbUpdateSupported, UsbUpdate } from "@/assets/js/UsbUpdate";

const USB_RESTART_TIMEOUT_MS = 20000;
// Bytes of the firmware per second: writing in the device, and passing between two neighbours of the MIDI DIN chain
// (at 31250 baud, or at 1 Mbaud if both can do it)
const WRITE_BYTES_PER_S = 25000;
const CHAIN_BYTES_PER_S = 2500;
const FAST_CHAIN_BYTES_PER_S = 60000;

export default {
  inheritAttrs: false,
  props: {
    repo: String,
    text: {
      type: String,
      default: "Update Firmware",
    },
    device: Object,
    // Runs a function when no other exchange with the device goes on, and holds the others meanwhile
    exchange: {
      type: Function,
      default: (run) => run(),
    },
    // Devices to update: 0 - the one connected over USB, N - the slave N devices behind it in the MIDI DIN chain
    targets: {
      type: Array,
      default: () => [0],
    },
    // {device: "v1.2.3"}, only the known ones
    versions: {
      type: Object,
      default: () => ({}),
    },
    // Text that every firmware of the device has, it is a part of its MIDI port name too
    product: {
      type: String,
      required: true,
    },
    // Switches the device to BOOTSEL and keeps its settings, null if its firmware can't keep them
    bootloader: {
      type: Function,
      default: null,
    },
  },
  // A device was updated and works again
  emits: ["updated"],
  data() {
    return {
      // checking, no-device, disk, disk-started, chain-old, ready, sending, installing, done, failed,
      // usb, usb-writing
      step: "checking",
      // {image, sectors} of the file, and its part for MIDI (null if there is none)
      file: null,
      app: null,
      fileName: "",
      progress: 0,
      error: "",
      // Devices to update when the dialog was opened: the selection of the page changes while they restart.
      // The farthest goes first: devices behind a restarting one are not reachable
      positions: [0],
      updated: [],
      current: null,
      // Devices of the way to the selected ones that can't pass the update on
      tooOld: [],
      // Versions of the update protocol by position
      protocols: [],
    }
  },
  computed: {
    busy() {
      return ["sending", "installing", "usb-writing"].includes(this.step);
    },
    usbSupported() {
      return usbUpdateSupported();
    },
    onlyMaster() {
      return this.positions.length === 1 && this.positions[0] === 0;
    },
    remaining() {
      return this.positions.filter((position) => !this.updated.includes(position));
    },
    duration() {
      const isFast = (position) => this.protocols[position] >= PROTOCOL_CHECKED;
      let perByte = 0;
      for (const position of this.remaining) {
        perByte += 1 / WRITE_BYTES_PER_S;
        for (let i = 0; i < position; i++) {
          perByte += 1 / (isFast(i) && isFast(i + 1) ? FAST_CHAIN_BYTES_PER_S : CHAIN_BYTES_PER_S);
        }
      }
      const minutes = Math.ceil((this.app?.length ?? 0) * perByte / 60);
      return minutes <= 1 ? "less than a minute" : `about ${minutes} min`;
    },
    sizeText() {
      const bytes = this.app ? this.app.length : this.file.image.length;
      return `${Math.round(bytes / 1024)} KB`;
    },
    busyText() {
      const percent = `${Math.round(this.progress * 100)}%`;
      if (this.step === "sending") return `Sending… ${percent}`;
      return this.step === "usb-writing" ? `Writing… ${percent}` : "Installing…";
    },
  },
  methods: {
    async open() {
      // The dialog was closed and opened again
      if (this.busy) return
      this.error = "";
      this.file = null;
      this.app = null;
      this.fileName = "";
      this.updated = [];
      this.tooOld = [];
      this.step = "checking";
      const token = this.openToken = (this.openToken ?? 0) + 1;
      const device = this.device;
      this.positions = device ? [...this.targets].sort((a, b) => b - a) : [0];
      if (!device) {
        this.step = "no-device";
        return
      }
      const midi = await navigator.requestMIDIAccess({sysex: true});
      // One device with older firmware stops the update for all the devices behind it
      const tooOld = [];
      const protocols = [];
      for (let position = 0; position <= this.positions[0]; position++) {
        const update = new MidiUpdate(midi, device, position);
        const answer = await this.exchange(() => update.hello()).catch(() => null);
        if (token !== this.openToken || this.step !== "checking") return
        if (!answer) tooOld.push(position);
        protocols.push(answer?.protocol ?? 0);
      }
      this.tooOld = tooOld;
      this.protocols = protocols;
      if (!tooOld.length) this.step = "ready";
      else this.step = this.onlyMaster ? "disk" : "chain-old";
    },
    async chooseFile(event) {
      const file = event.target.files[0];
      // The same file can be chosen again after a new build
      event.target.value = "";
      if (!file) return
      this.error = "";
      this.file = null;
      this.app = null;
      this.updated = [];
      this.fileName = file.name;
      try {
        this.file = parseUf2(await file.arrayBuffer());
        this.app = appImage(this.file.image);
      } catch (err) {
        this.error = err.message;
      }
    },
    async update() {
      if (!this.device || !this.file) return
      const device = this.device;
      const image = this.app;
      this.error = "";
      this.current = null;
      this.cancelled = false;
      try {
        checkImage(this.file.image, this.product);
        if (!image) throw new Error("This firmware can be installed only over USB: it is made before updates over MIDI");
        const midi = await navigator.requestMIDIAccess({sysex: true});
        // After an error only the rest is updated
        for (const position of this.remaining) {
          this.current = position;
          await this.updateOne(midi, device, position, image);
          this.updated.push(position);
          this.$emit("updated");
        }
        this.step = "done";
      } catch (err) {
        this.error = this.current === null || this.onlyMaster ? err.message : `${this.deviceName(this.current)}: ${err.message}`;
        this.step = "failed";
      }
    },
    async updateOne(midi, device, position, image) {
      if (this.cancelled) throw new Error("Cancelled");
      this.progress = 0;
      this.step = "sending";
      this.updater = new MidiUpdate(midi, device, position);
      await this.exchange(() => this.updater.send(image, (progress) => this.progress = progress));
      this.step = "installing";
      if (!await this.updater.waitRestart(image)) {
        throw new Error("The device did not come back with the new firmware. Switch it off and on: an interrupted " +
            "installation goes on by itself. Then update again if the version is old");
      }
    },
    deviceName(position) {
      return position === 0 ? "Master" : `Slave ${position}`;
    },
    names(positions) {
      return positions.map(this.deviceName).join(", ");
    },
    cancel() {
      this.cancelled = true;
      if (this.updater) this.updater.cancelled = true;
    },
    toBootloader() {
      if (this.bootloader) this.bootloader();
      else bootDevice(this.device);
    },
    toDisk(download) {
      if (download) LoadFirmware(this.repo, this.device);
      else this.toBootloader();
      this.step = "disk-started";
    },
    toUsb() {
      this.error = "";
      this.step = "usb";
    },
    async updateOverUsb() {
      const file = this.file;
      this.error = "";
      try {
        checkImage(file.image, this.product);
      } catch (err) {
        this.error = err.message;
        return
      }
      // No waiting before the choice: the browser allows it only right after a click
      if (this.device) this.toBootloader();
      let usbDevice;
      try {
        usbDevice = await chooseUsbDevice();
      } catch (err) {
        this.error = "The device is not chosen. Press Update again and choose RP2 Boot";
        return
      }

      this.progress = 0;
      this.step = "usb-writing";
      try {
        const midi = await navigator.requestMIDIAccess({sysex: true});
        await new UsbUpdate(usbDevice).flash(file, (progress) => this.progress = progress);
        // Another device of the same kind can be connected, so a new port is waited for
        const before = this.countPorts(midi);
        this.step = "installing";
        const until = Date.now() + USB_RESTART_TIMEOUT_MS;
        while (this.countPorts(midi) <= before) {
          if (Date.now() > until) throw new Error("The firmware is written, but the device did not come back. Reconnect it");
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        this.step = "done";
      } catch (err) {
        this.error = err.message;
        this.step = "usb";
      }
    },
    countPorts(midi) {
      return [...midi.outputs.values()]
          .filter((output) => output.state === "connected" && output.name.includes(this.product)).length;
    },
    warnBeforeLeave(event) {
      if (this.busy) event.preventDefault();
    },
  },
  mounted() {
    window.addEventListener("beforeunload", this.warnBeforeLeave);
  },
  beforeUnmount() {
    window.removeEventListener("beforeunload", this.warnBeforeLeave);
    this.cancel();
  },
}
</script>

<template>
  <button data-bs-toggle="modal" data-bs-target="#MidiUpdate" class="btn btn-primary" :class="$attrs.class"
          @click="open">{{ text }}</button>

  <div class="modal fade" id="MidiUpdate" tabindex="-1" aria-labelledby="midiUpdateLabel" aria-hidden="true"
       data-bs-backdrop="static" data-bs-keyboard="false">
    <div class="modal-dialog modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title" id="midiUpdateLabel">Update Firmware</h5>
          <button v-if="!busy" type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
        </div>
        <div class="modal-body">
          <p v-if="step === 'checking'">Checking the device…</p>
          <template v-else-if="step === 'no-device'">
            <p>Connect the device and select it on the page.</p>
            <p v-if="usbSupported" class="mb-0">
              If it doesn't start, connect it with the BOOTSEL button pressed and choose Update over USB.
            </p>
          </template>

          <template v-else-if="step === 'disk'">
            <p>
              The firmware of this device can't be updated over MIDI yet. Use the disk: the device will switch to boot mode
              and show up as a USB disk (RPI-RP2). Copy a .uf2 file to it. The device won't work until you do.
            </p>
            <p v-if="usbSupported">Or update over USB: this page writes the file itself. It usually doesn't work on Windows.</p>
            <p v-if="!bootloader" class="mb-0">The settings of the device will be reset.</p>
          </template>
          <p v-else-if="step === 'disk-started'">Copy the .uf2 file to the RPI-RP2 disk. The device restarts by itself.</p>

          <template v-else-if="step === 'chain-old'">
            <p>
              The firmware is too old to be updated through the chain: <b>{{ names(tooOld) }}</b>. Connect each of these
              devices with its own USB cable and update it there first.
            </p>
            <p class="mb-0">Selected: {{ names(positions) }}.</p>
          </template>

          <template v-else-if="step === 'ready' || step === 'failed' || step === 'usb'">
            <div v-if="error" class="alert alert-danger" role="alert">{{ error }}</div>
            <p v-if="updated.length">Already updated: {{ names(updated) }}.</p>
            <p v-if="step !== 'usb'">
              To update:
              <template v-for="(position, i) in remaining" :key="position">{{ i ? ", " : "" }}<b>{{ deviceName(position) }}</b>
                {{ versions[position] }}</template>
            </p>
            <label class="form-label" for="midiUpdateFile">Firmware file (.uf2)</label>
            <input id="midiUpdateFile" type="file" accept=".uf2" class="form-control" @change="chooseFile">
            <p v-if="file" class="mt-2 mb-0">{{ fileName }}, {{ sizeText }}</p>
            <p v-if="step === 'usb'" class="mt-2 mb-0">
              Press Update and choose <b>RP2 Boot</b> in the browser window, it appears there in a few seconds. Disconnect
              other devices in boot mode.
              <template v-if="device && !bootloader">The settings of the device will be reset.</template>
            </p>
            <p v-if="step === 'usb'" class="small text-secondary mt-2 mb-0">
              Only the device connected over USB is updated, not the devices behind it.
            </p>
            <template v-else>
              <p v-if="!onlyMaster" class="small text-secondary mt-2 mb-0">
                <template v-if="app">It takes {{ duration }}. </template>Don't touch the cables until the end.
                If a device loses power, it stays with the old firmware or finishes the installation when it is on again.
              </p>
              <p class="small text-secondary mt-2 mb-0">Other devices are selected with the blocks on the page.</p>
            </template>
          </template>

          <template v-else-if="busy">
            <p v-if="step !== 'usb-writing' && !onlyMaster && current !== null">
              <b>{{ deviceName(current) }}</b> ({{ positions.indexOf(current) + 1 }} of {{ positions.length }})
            </p>
            <p>{{ busyText }}</p>
            <div class="progress">
              <div class="progress-bar" :style="{width: `${progress * 100}%`}"></div>
            </div>
            <p class="mt-2 mb-0">{{ onlyMaster ? "Don't unplug the device." : "Don't unplug the devices." }}</p>
          </template>

          <p v-else-if="step === 'done'">
            The firmware is updated<template v-if="!onlyMaster">: {{ names(updated) }}</template>.
          </p>
        </div>
        <div class="modal-footer">
          <button v-if="step === 'sending'" type="button" class="btn btn-secondary" @click="cancel">Cancel</button>
          <button v-if="!busy" type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
          <button v-if="usbSupported && onlyMaster && ['no-device', 'disk', 'ready', 'failed'].includes(step)" type="button"
                  class="btn btn-outline-primary" @click="toUsb">Update over USB</button>
          <button v-if="step === 'usb'" type="button" class="btn btn-primary" :disabled="!file"
                  @click="updateOverUsb">Update</button>
          <template v-if="step === 'disk'">
            <button type="button" class="btn btn-outline-primary" @click="toDisk(false)">I have a file</button>
            <button type="button" class="btn btn-primary" @click="toDisk(true)">Download the latest</button>
          </template>
          <button v-if="step === 'ready' || step === 'failed'" type="button" class="btn btn-primary"
                  :disabled="!file || !device" @click="update">Update</button>
        </div>
      </div>
    </div>
  </div>
</template>
