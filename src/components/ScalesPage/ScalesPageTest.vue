<template>
  <LoaderComponent v-if="this.is_loading" :key="forceRerender"/>
  <div class="toast-container position-fixed bottom-0 end-0 p-3">
    <div v-for="item in this.notifications" :key="item.key" class="toast show" role="status">
      <div class="toast-body">
        <b>{{ item.device }}</b>: {{ item.label }} → {{ item.value }}
      </div>
    </div>
  </div>
  <h1 class="text-center">Scales change settings <span class="badge bg-warning text-dark fs-6 align-middle">beta</span></h1>
  <DeviceSelector regex-name="Scales" @device_changed="this.deviceChanged" text_label="🔌 Select Device" class="m-2" check-versions-flag/>
  <ChainDevices
      ref="chainDevices"
      class="m-2"
      :connected="!!this.device"
      :protocol="this.settingsProtocol"
      :active="this.settings_protocol_active"
      :chain-length="this.chain_length"
      :targets="this.targets"
      :exchange="this.enqueueExchange"
      :weights="this.weights"
      :versions="this.versions"
      @select="(targets) => this.targets = targets"
      @update="this.requestChainLength()"
  />
  <PatchSelector :patches="this.patches" :key="this.forceRerender + this.patchRerender" :page_id="this.id" text_label="📂 Preset" class="m-2"/>
  <div class="row gx-1 mb-5">
    <div class="col">
      <button @mouseup="change_data_loader" :disabled="!this.device" class="btn btn-primary w-100 h-100">SEND</button>
    </div>
    <div class="col" v-if="this.settings_protocol_active">
      <button @click="this.readFromDevice" :disabled="!this.device" class="btn btn-primary w-100 h-100">READ</button>
    </div>
    <div class="col">
      <button @click="this.createPreset" class="btn btn-primary w-100 h-100">SAVE</button>
    </div>
    <div class="col">
      <MidiUpdateComponent
          class="w-100 h-100"
          text="🔄 Update Firmware"
          repo="Playtronica/scales-releases"
          :device="this.device"
          :exchange="this.enqueueExchange"
          product="Scales"
          :targets="this.targets"
          :versions="this.versions"
          :bootloader="this.settings_protocol_active ? this.toBootloader : null"
          @updated="this.$refs.chainDevices?.sync()"
      />
    </div>

    <div class="col">
      <FileDropArea name="UPLOAD" @get_drop="(e) => loadDataFromPreset(e)"/>
    </div>
  </div>


  <div>
    <BootstrapCollapse name_of_collapse="Scales settings" open_by_default>
      <template v-slot:objects>
        <GroupOfCommands>
          <template v-slot:objects>
            <SliderCommand
                command-label="BPM"
                :key="`bpm-${this.forceRerender}`"
                :command-object="this.commands_data.bpm"
                @input-changed="this.sys_ex_changed"
                class="m-2"
            />

            <SelectCommand
                command-label="🎼 Sensitivity"
                :key="`sensitivity-${this.forceRerender}`"
                :list-of-variants="this.sensitivity_modes"
                :command-object="commands_data.sensitivity"
                @input-changed="this.sys_ex_changed"
                class="m-3"
            />

            <SelectCommand
                command-label="🎼 Scale"
                :key="`scale-${this.forceRerender}`"
                :list-of-variants="this.scales"
                :command-object="commands_data.scale"
                @input-changed="this.sys_ex_changed"
                class="m-3"
            />

          </template>
        </GroupOfCommands>
      </template>
    </BootstrapCollapse>

    <BootstrapCollapse name_of_collapse="Note Map">
      <template v-slot:objects>
        <GroupOfCommands>
          <template v-slot:objects>
            <NoteMap
                ref="noteMap"
                :protocol="this.settingsProtocol"
                :active="this.settings_protocol_active"
                :weights="this.weights"
                :exchange="this.enqueueExchange"
                :one-channel="!!this.commands_data.one_channel_mode.value"
            />
          </template>
        </GroupOfCommands>
      </template>
    </BootstrapCollapse>

    <BootstrapCollapse name_of_collapse="Note Map (old style)">
      <template v-slot:objects>
        <GroupOfCommands>
          <template v-slot:objects>
            <p class="small text-secondary">
              Sasha's own commands (72, 74–77) of his firmware and visualizer. The new firmware knows them too.
              Only Master sends its weight this way.
            </p>
            <NoteMap
                ref="noteMapOld"
                old-style
                :protocol="this.settingsProtocol"
                :active="this.settings_protocol_active"
                :weights="this.weights"
                :exchange="this.enqueueExchange"
                :one-channel="!!this.commands_data.one_channel_mode.value"
            />
          </template>
        </GroupOfCommands>
      </template>
    </BootstrapCollapse>

    <BootstrapCollapse name_of_collapse="Arpeggio">
      <template v-slot:objects>
        <GroupOfCommands name-of-group="">
          <template v-slot:objects>
            <SelectCommand
                command-label="Arp Rate"
                :key="this.forceRerender"
                :list-of-variants="this.arp_rates"
                :command-object="commands_data.arp_rate"
                description="Arpeggio steps per beat of the BPM clock. Slow rates step on the same beats of the 8-beat bar on all synced devices."
                @input-changed="this.sys_ex_changed"
                class="m-3"
            />
          </template>
        </GroupOfCommands>
      </template>
    </BootstrapCollapse>

    <BootstrapCollapse name_of_collapse="Color Settings">
      <template v-slot:objects>
        <GroupOfCommands name-of-group="">
          <template v-slot:objects>
            <ColorPicker
                command-label="Undercover color"
                :key="this.forceRerender"
                :command-color-object="this.commands_data.color"
                :command-bright-object="this.commands_data.brightness"
                :command-color-and-brightness-object="this.commands_data.undercover_color"
                @input-changed="this.sys_ex_changed"
                class="m-3"
            />

          </template>
        </GroupOfCommands>
      </template>
    </BootstrapCollapse>

    <BootstrapCollapse name_of_collapse="Extra">
      <template v-slot:objects>
        <GroupOfCommands name-of-group="">
          <template v-slot:objects>
            <div class="row">
              <SwitchComponent
                  class="col-sm"
                  commandLabel="Performance Mode"
                  :command-object=this.commands_data.performance
                  @input-changed="this.sys_ex_changed"
              />

              <SwitchComponent
                  class="col-sm"
                  commandLabel="Beginners Mode"
                  :command-object=this.commands_data.beginning_mode
                  @input-changed="this.sys_ex_changed"
              />

              <SwitchComponent
                  class="col-sm"
                  commandLabel="One Channel Mode"
                  :command-object=this.commands_data.one_channel_mode
                  @input-changed="this.sys_ex_changed"
              />

              <SwitchComponent
                  class="col-sm"
                  commandLabel="Arp Plus"
                  :command-object=this.commands_data.arp_plus
                  description="Arpeggio mode: a note is added automatically after it stays the same for 1.5 s (the FUNCTION button no longer adds notes or pauses)"
                  @input-changed="this.sys_ex_changed"
              />

              <SwitchComponent
                  class="col-sm"
                  commandLabel="Sensor Mute"
                  :command-object=this.commands_data.sensor_mute
                  description="Mutes only the note played directly from the weight (Hold, Arpeggio and Pitch modes). Arpeggio, BPM sequence, Hold stuck notes and Music CC keep working. The MUTE button still silences everything."
                  @input-changed="this.sys_ex_changed"
              />
            </div>
          </template>
        </GroupOfCommands>
        <GroupOfCommands>
          <template v-slot:objects>
            <SliderCommand
                command-label="🎛️ Music CC Number"
                :key="this.forceRerender"
                :command-object="this.commands_data.music_cc_num"
                @input-changed="this.sys_ex_changed"
                description="MIDI Continuous Controller number sent during music play (0–127, default 90)"
                class="m-2"
            />
          </template>
        </GroupOfCommands>
      </template>
    </BootstrapCollapse>
  </div>
</template>

<script>

import { sleep } from "@/assets/js/SysExCommand"
import { saveAs } from '@progress/kendo-file-saver';
import FileDropArea from "@/components/MidiComponents/FileDropArea.vue";
import GroupOfCommands from "@/components/MidiComponents/GroupOfCommands.vue";
import PatchSelector from "@/components/MidiComponents/PatchSelector.vue";
import DeviceSelector from "@/components/MidiComponents/DeviceSelector.vue";
import MidiUpdateComponent from "@/components/MidiComponents/MidiUpdateComponent.vue";
import LoaderComponent from "@/components/MidiComponents/LoaderComponent.vue";
import BootstrapCollapse from "@/components/BootstrapCollapse.vue";
import {ScalesCommandsData, ScalesDb, ScalesSettings} from "@/components/ScalesPage/ScalesIDB";
import SliderCommand from "@/components/MidiComponents/SliderCommand.vue";
import SelectCommand from "@/components/MidiComponents/SelectCommand.vue";
import ColorPicker from "@/components/MidiComponents/ColorPicker.vue";
import SwitchComponent from "@/components/MidiComponents/Switch.vue";
import ChainDevices from "@/components/ScalesPage/ChainDevices.vue";
import NoteMap from "@/components/ScalesPage/NoteMap.vue";
import { CHAIN_LENGTH_COMMAND, chainFlag, MidiChainTracker } from "@/assets/js/MidiChain";
import { ACTIONS, decodeSetting, encodeSetting, SETTING_STATUS, SettingsProtocol } from "@/assets/js/SettingsProtocol";
import { matchUndercoverColor } from "@/assets/js/UndercoverPalette";

// Pause between copies of one command sent to different devices of the chain
const CHAIN_SEND_DELAY_MS = 100;
// A device saving to flash can miss a request, it is repeated when there is no answer
const REQUEST_ATTEMPTS = 3;
// The device tells about a change of the chain itself, but the message can be lost
const CHAIN_CHECK_MS = 2000;
// How long a notification about a setting changed on the device is shown
const NOTIFICATION_MS = 3000;
// Names of settings in notifications
const SETTING_LABELS = {
  bpm: "BPM",
  sensitivity: "Sensitivity",
  undercover_color: "Undercover color",
  scale: "Scale",
  performance: "Performance Mode",
  one_channel_mode: "One Channel Mode",
  beginning_mode: "Beginners Mode",
  music_cc_num: "Music CC Number",
  arp_plus: "Arp Plus",
  sensor_mute: "Sensor Mute",
  arp_rate: "Arp Rate",
};


export default  {
  components: {
    NoteMap,
    ChainDevices,
    SwitchComponent,
    ColorPicker,
    SelectCommand,
    SliderCommand,
    BootstrapCollapse,
    LoaderComponent,
    MidiUpdateComponent,
    DeviceSelector,
    PatchSelector,
    GroupOfCommands,
    FileDropArea},
  props: {
    id: {
      type: String,
      required: true,
    },
    test: {
      type: Boolean,
      default: false
    },
  },
  computed: {
    targetFlags() {
      return [...this.targets].sort((a, b) => a - b).map(chainFlag);
    },
    // The page shows settings of one device, the first selected
    shownDevice() {
      return this.targets[0];
    },
  },
  watch: {
    // New protocol: the page shows settings of the selected device
    shownDevice() {
      this.readFromDevice();
    },
  },
  methods: {
    async change_data_loader() {
      if (!this.device) return
      sleep(100)
       this.is_loading = true;
       this.forceRerender++;

      setTimeout(function () {
        this.is_loading = false;
        this.forceRerender++;
      }.bind(this),3000)

      setTimeout(function () {
        this.sendData()
      }.bind(this),10)

    },

    async sendData() {
      if (this.settings_protocol_active) {
        await this.sendDataById();
        return;
      }
      if (this.device) {
        this.device.send([240, 11, 20, 13, 126, 247]);
        sleep(100);
        let extraComp = []

        extraComp.push("plantBpm");
        for (let comm in this.commands_data) {
          if (!extraComp.includes(comm)) {
            for (const flag of this.targetFlags) {
              this.commands_data[comm].sendToMidi(this.device, flag)
              sleep(100);
            }
          }
        }
        sleep(100);
        this.device.send([240, 11, 20, 13, 126, 247]);
      }
    },

    // Exchanges with the chain go one at a time: a read during a send would bring old values to the page
    enqueueExchange(exchange) {
      const result = this.exchangeQueue.then(exchange);
      this.exchangeQueue = result.catch((err) => console.warn("Exchange with the device failed", err));
      return result;
    },

    // New protocol: every answer is awaited instead of fixed pauses, then the targets save right away
    async sendDataById() {
      if (!this.device) return
      const sends = this.prepareSends(Object.values(this.commands_data));
      const saveFlags = this.targetFlags;
      await this.enqueueExchange(async () => {
        for (const send of sends) {
          await this.sendSetting(send);
        }
        for (const flag of saveFlags) {
          await this.settingsProtocol.save(flag);
        }
      });
    },

    // Values and targets are fixed here: they can change on the page while the sends wait for their turn
    prepareSends(objects) {
      const flags = this.targetFlags;
      return objects
          .filter((object) => ScalesSettings[object.name] && object.check_params())
          .flatMap((object) => flags.map((flag) => ({name: object.name, flag, value: object.value})));
    },

    async sendSetting({name, flag, value}) {
      const setting = ScalesSettings[name];
      const encoded = encodeSetting(setting, value);
      let answer = null;
      for (let attempt = 0; attempt < REQUEST_ATTEMPTS && !answer; attempt++) {
        answer = await this.settingsProtocol.set(flag, setting.id, encoded);
      }
      if (!answer) {
        console.warn(`Setting ${name}: no answer`);
      } else if (answer.status !== 0) {
        console.warn(`Setting ${name}: ${SETTING_STATUS[answer.status] ?? answer.status}`);
      }
    },

    // Loads settings of the shown device into the current preset
    async readFromDevice() {
      // Only the last requested read gets to the page
      const token = ++this.readToken;
      if (!this.device || !this.settings_protocol_active) return
      // The device can answer before the presets are loaded, they would overwrite its values
      await this.dataLoaded;
      const device = this.shownDevice;
      await this.enqueueExchange(async () => {
        if (token !== this.readToken) return
        const values = await this.readSettings(device, () => token !== this.readToken);
        if (token === this.readToken) await this.applyReadValues(values);
      });
      if (token !== this.readToken) return
      await this.$refs.noteMap?.load(device);
      await this.$refs.noteMapOld?.load(device);
      await this.$refs.chainDevices?.sync();
    },

    // Returns {name: value} of the settings the device answered with
    async readSettings(device, cancelled) {
      const flag = chainFlag(device);
      let answer = null;
      for (let attempt = 0; attempt < REQUEST_ATTEMPTS && !answer && !cancelled(); attempt++) {
        answer = await this.settingsProtocol.getAll(flag);
      }
      if (!answer) {
        // The page keeps its values, asking for each setting of a silent device would only hold the queue
        if (!cancelled()) console.warn("Read settings: no answer");
        return {};
      }

      const values = {};
      for (const {status, id, value} of answer.values) {
        if (status !== 0) continue
        const name = Object.keys(ScalesSettings).find(key => ScalesSettings[key].id === id);
        if (name) values[name] = decodeSetting(ScalesSettings[name], value);
      }

      for (const name of Object.keys(ScalesSettings)) {
        if (name in values || cancelled()) continue
        const value = await this.readSetting(flag, name);
        if (value === undefined) console.warn(`Read setting ${name}: no value`);
        else values[name] = value;
      }
      return values;
    },

    // Not in the queue of exchanges: the browser lets the page choose a USB device only right after a click
    toBootloader() {
      this.settingsProtocol.action(chainFlag(0), ACTIONS.bootloader);
    },

    async readSetting(flag, name) {
      const setting = ScalesSettings[name];
      for (let attempt = 0; attempt < REQUEST_ATTEMPTS; attempt++) {
        const answer = await this.settingsProtocol.get(flag, setting.id);
        if (answer) return answer.status === 0 ? decodeSetting(setting, answer.value) : undefined;
      }
      return undefined;
    },

    async applyReadValues(values) {
      if (Object.keys(values).length === 0) return
      for (const [name, value] of Object.entries(values)) {
        this.commands_data[name].set_value(value);
      }
      // The picker keeps a base color and brightness, they are found back if the color is one of the picker's
      const picked = matchUndercoverColor(this.commands_data.undercover_color.value);
      if (picked) {
        this.commands_data.color.set_value(picked.color);
        this.commands_data.brightness.set_value(picked.brightness);
      }

      await this.patchChanged();
      this.forceRerender++;
      this.patchRerender++;
    },

    // Number of devices: info id 11 of the settings protocol, the old request for older firmware
    async requestChainLength() {
      if (!this.device) return
      if (!this.settings_protocol_active) {
        this.chainTracker.request();
        return
      }
      await this.enqueueExchange(async () => {
        for (let attempt = 0; attempt < REQUEST_ATTEMPTS; attempt++) {
          const answer = await this.settingsProtocol.get(chainFlag(0), CHAIN_LENGTH_COMMAND);
          if (!answer) continue
          if (answer.status === 0) this.chainTracker.setLength(Math.max(1, answer.value[0]));
          else console.warn(`Chain length: ${SETTING_STATUS[answer.status] ?? answer.status}`);
          return
        }
        console.warn("Chain length: no answer");
      });
    },

    async checkChain() {
      if (this.chainCheckActive || !this.settings_protocol_active || document.hidden) return
      this.chainCheckActive = true;
      await this.requestChainLength();
      this.chainCheckActive = false;
    },

    // The probe found out which protocol the device speaks, the chain is asked with it
    protocolProbed(active) {
      if (active) this.requestChainLength();
      // The old request saves settings to flash, it isn't repeated while the device answers
      else if (!this.chainTracker.linked) this.chainTracker.request();
    },

    // Note map and weight: they are not a part of the presets
    valueReceived(device, id, value) {
      this.$refs.noteMap?.settingChanged(device, id, value);
      this.$refs.noteMapOld?.settingChanged(device, id, value);
      this.$refs.chainDevices?.valueReceived(device, id, value);
    },

    // CHANGED: a setting was changed on the device (button, weight, other commands)
    async settingChanged(device, id, value) {
      // Chain length of the master is the length of the whole chain, slaves count only from themselves
      if (id === CHAIN_LENGTH_COMMAND) {
        if (device === 0) this.chainTracker.setLength(Math.max(1, value[0]));
        return
      }
      this.valueReceived(device, id, value);
      const name = Object.keys(ScalesSettings).find(key => ScalesSettings[key].id === id);
      if (!name) return
      const decoded = decodeSetting(ScalesSettings[name], value);
      this.notify(device, name, decoded);

      if (device !== this.shownDevice) return

      this.commands_data[name].set_value(decoded);
      if (name === "undercover_color") {
        const picked = matchUndercoverColor(decoded);
        if (picked) {
          this.commands_data.color.set_value(picked.color);
          this.commands_data.brightness.set_value(picked.brightness);
        }
      }

      await this.patchChanged();
      this.forceRerender++;
      this.patchRerender++;
    },

    // A new change of the same setting of the same device replaces its notification
    notify(device, name, value) {
      const key = `${device}:${name}`;
      clearTimeout(this.notificationTimers[key]);
      const item = {
        key,
        device: device === 0 ? "Master" : `Slave ${device}`,
        label: SETTING_LABELS[name] ?? name,
        value: this.describeValue(name, value),
      };
      const index = this.notifications.findIndex(n => n.key === key);
      if (index >= 0) this.notifications.splice(index, 1, item);
      else this.notifications.push(item);

      this.notificationTimers[key] = setTimeout(() => {
        this.notifications = this.notifications.filter(n => n.key !== key);
        delete this.notificationTimers[key];
      }, NOTIFICATION_MS);
    },

    describeValue(name, value) {
      switch (name) {
        case "sensitivity": return this.sensitivity_modes[value] ?? value;
        case "scale": return this.scales[value] ?? value;
        case "arp_rate": return this.arp_rates[value] ?? value;
        case "undercover_color": return "#" + value.toString(16).toUpperCase().padStart(6, "0");
        case "performance":
        case "one_channel_mode":
        case "beginning_mode":
        case "arp_plus":
        case "sensor_mute":
          return value ? "On" : "Off";
        default: return value;
      }
    },

    saveData() {
      let state = {}
      for (let val of Object.values(this.commands_data)) {
        state[val.name] = val.value
      }

      this.db.updatePatch(localStorage.getItem(this.id), state)
    },

    async loadData() {
      let preset = await this.db.getPatch(localStorage.getItem(this.id))
      if (!preset) {
        localStorage.setItem(this.id, 1)
        preset = await this.db.getPatch(localStorage.getItem(this.id))
      }

      for (const [key, value] of Object.entries(preset.data)) {
        this.commands_data[key].set_value(value);
      }

      this.forceRerender++;
    },
    createPreset() {
      let state = []
      for (let item in this.commands_data) {
        state.push(this.commands_data[item].toShortDict())
      }

      let value = {"commands": state}
      let myFile = new File([JSON.stringify(value)], "scales-preset.txt",
          {type: "text/plain;charset=utf-8"})
      saveAs(myFile, "scales-preset.txt");
    },
    async loadDataFromPreset(e) {
      await this.patchChanged();
      for (let item of JSON.parse(e).commands) {
        this.commands_data[item.name].set_value(item.value);
      }
      this.saveData();
      this.forceRerender++;
    },
    async patchChanged() {
      let patch_id = parseInt(localStorage.getItem(this.id));

      if (this.patches.find(item => item.id === patch_id).saved) {
        patch_id = await this.db.getUnsavedPatch();
        this.patches = await this.db.getPatch();
        localStorage.setItem(this.id, patch_id);
      }
      this.saveData();
    },
    async sys_ex_changed(object) {
      const sends = this.prepareSends([object]);
      const flags = this.targetFlags;
      await this.patchChanged();

      if (this.device) {
        if (this.settings_protocol_active) {
          await this.enqueueExchange(async () => {
            for (const send of sends) {
              await this.sendSetting(send);
            }
          });
        } else {
          for (const [i, flag] of flags.entries()) {
            if (i > 0) await new Promise(resolve => setTimeout(resolve, CHAIN_SEND_DELAY_MS));
            await object.sendToMidi(this.device, flag)
          }
        }
      }

      this.forceRerender++;
      this.patchRerender++;
    },

    deviceChanged(device) {
      // An unplugged device stays in the list as a disconnected port, it is the same as no device
      if (device && device.state !== "connected") device = null;
      if (!device || !this.device || device.id !== this.device.id) {
        this.targets = [0];
      }
      this.device = device;
      this.chainTracker.setOutput(device);
      this.settingsProtocol.setOutput(device);
    },

    chainLengthChanged(length) {
      this.chain_length = length;
      // Disconnected slaves are not selected any more, the master is selected if nothing is left
      const targets = this.targets.filter((target) => target < length);
      if (targets.length < this.targets.length) this.targets = targets.length ? targets : [0];
    },
  },
  data() {
    return {
      page_is_inited: false,
      device: null,
      chain_length: 1,
      settings_protocol_active: false,
      // {device: sensor counts}, filled by ChainDevices
      weights: {},
      // {device: "v1.2.3"}, filled by ChainDevices
      versions: {},
      notifications: [],
      targets: [0],
      exchangeQueue: Promise.resolve(),
      readToken: 0,
      forceRerender: 0,
      patchRerender: 0,
      db: {
        type: ScalesDb
      },
      patches: [],
      patch_id: 0,
      is_loading: false,
      commands_data: Object.fromEntries(ScalesCommandsData),
      scales: ["Major", "Minor", "Chrom", "Dorian", "Mixolydian",
        "Lydian", "Wholetone", "Minblues", "Majblues", "Minpen",
        "Majpen", "Diminished"],
      sensitivity_modes: ["250g", "500g", "1000g", "1500g", "2000g"],
      arp_rates: ["/8", "/4", "/2", "x1", "x2", "x4"],
    }
  },
  async created() {
    // Kept out of data(): MIDI port objects must not be wrapped in reactive proxies
    this.chainTracker = new MidiChainTracker((length) => this.chainLengthChanged(length));
    this.chainTracker.start();
    // Firmware with the new protocol answers its STATE request, the old commands are used otherwise
    this.notificationTimers = {};
    this.chainCheckActive = false;
    this.chainCheckTimer = setInterval(() => this.checkChain(), CHAIN_CHECK_MS);
    let dataIsLoaded;
    this.dataLoaded = new Promise((resolve) => dataIsLoaded = resolve);
    this.settingsProtocol = new SettingsProtocol(
        (active) => this.settings_protocol_active = active,
        () => this.readFromDevice(),
        (device, id, value) => this.settingChanged(device, id, value),
        (active) => this.protocolProbed(active));
    this.settingsProtocol.onItem = (...item) => this.$refs.noteMap?.itemReceived(...item);
    this.settingsProtocol.onDeviceMessage = (...message) => this.$refs.noteMapOld?.deviceMessage(...message);
    this.settingsProtocol.onForeignValue = (...value) => this.valueReceived(...value);
    this.settingsProtocol.onMidiMessage = (data) => {
      this.$refs.noteMap?.midiMessage(data);
      this.$refs.noteMapOld?.midiMessage(data);
    };
    this.settingsProtocol.start();

    if (!localStorage.getItem(this.id)) {
      localStorage.setItem(this.id, "1")
    }

    this.db = new ScalesDb();
    await this.db.openDB();

    this.patches = await this.db.getPatch();
    this.patch_id = parseInt(localStorage.getItem(this.id));

    await this.loadData()
    dataIsLoaded();
    this.forceRerender++;
    this.page_is_inited = true

  },
  mounted() {
    document.addEventListener( 'keyup', event => {
      if (event.code === 'Enter' && !this.is_loading) this.change_data_loader();
    })
    document.addEventListener( 'PatchChanged', async () => {
      await this.loadData();
      this.forceRerender++;
    })
    document.addEventListener("PatchSave",  async (ev) => {
      this.db.savePatch(localStorage.getItem(this.id), ev.detail)
      this.patches = await this.db.getPatch()
      this.patchRerender++;
    })
    document.addEventListener( 'PatchDelete', async () => {
      this.db.deletePatch(parseInt(localStorage.getItem(this.id)))
      localStorage.setItem(this.id, "1")
      this.patches = await this.db.getPatch()
      await this.loadData();
      this.forceRerender++;
    })

  },
  beforeUnmount() {
    clearInterval(this.chainCheckTimer);
    this.chainTracker.stop();
    this.settingsProtocol.stop();
    Object.values(this.notificationTimers).forEach(clearTimeout);
  }

}
</script>

<style scoped>

</style>