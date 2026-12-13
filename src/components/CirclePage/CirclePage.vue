<template>
  <LoaderComponent v-if="this.is_loading" :key="forceRerender"/>
  <h1 class="text-center">Circle of Fifths</h1>
  <DeviceSelector regex-name="Circle" @device_changed="this.deviceChanged" text_label="🔌 Select Device" class="m-2" check-versions-flag/>
  <p v-if="this.firmware_version" class="text-center text-muted m-2">Firmware {{ this.firmware_version }}</p>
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
      <FileDropArea name="UPLOAD" @get_drop="(e) => loadDataFromPreset(e)"/>
    </div>
  </div>

  <div>
    <BootstrapCollapse name_of_collapse="Circle Settings" open_by_default>
      <template v-slot:objects>
        <GroupOfCommands>
          <template v-slot:objects>
            <SelectCommand
                command-label="Play Mode"
                :key="this.forceRerender"
                :list-of-variants="this.play_modes"
                :command-object="commands_data.play_mode"
                @input-changed="this.sys_ex_changed"
                class="m-3"
            />

            <SwitchComponent
                class="m-2"
                commandLabel="Hold Mode"
                :key="this.forceRerender"
                :command-object="this.commands_data.hold_mode"
                description="Only one chord/note button is active at a time; pressing a new button immediately releases the previous one."
                @input-changed="this.sys_ex_changed"
            />

            <SwitchComponent
                class="m-2"
                commandLabel="Sticky Pitch"
                :key="this.forceRerender"
                :command-object="this.commands_data.pitch_sticky"
                description="Pitch slider mode: the bend stays where the finger left the slider instead of returning to the Pitch Bend value. Leaving Pitch mode with the Pitch/Shift button always resets it."
                @input-changed="this.sys_ex_changed"
            />
          </template>
        </GroupOfCommands>
      </template>
    </BootstrapCollapse>


    <BootstrapCollapse name_of_collapse="Arpeggiator Settings" open_by_default>
      <template v-slot:objects>
        <GroupOfCommands>
          <template v-slot:objects>
            <SliderCommand
                command-label="BPM"
                :key="this.forceRerender"
                :command-object="this.commands_data.bpm"
                @input-changed="this.sys_ex_changed"
                class="m-2"
            />

            <SliderCommand
                command-label="Octave"
                :key="this.forceRerender"
                :command-object="this.commands_data.octave"
                @input-changed="this.sys_ex_changed"
                class="m-2"
            />

            <SliderCommand
                command-label="Transpose"
                :key="this.forceRerender"
                :command-object="this.commands_data.transpose"
                @input-changed="this.sys_ex_changed"
                class="m-2"
            />

            <SliderCommand
                command-label="Note Count"
                :key="this.forceRerender"
                :command-object="this.commands_data.note_count"
                @input-changed="this.sys_ex_changed"
                description="0 = use chord default"
                class="m-2"
            />

            <SliderCommand
                command-label="Octave Boost Count"
                :key="this.forceRerender"
                :command-object="this.commands_data.octave_boost_count"
                @input-changed="this.sys_ex_changed"
                description="Inverts the notes of buttons at the start (n > 0) or end (n < 0) of the chromatic scale by |n| positions; 0 = off"
                class="m-2"
            />

            <div class="row">
              <div class="col">
                <SwitchComponent
                    class="m-2"
                    commandLabel="Continuous Arpeggio"
                    :key="this.forceRerender"
                    :command-object="this.commands_data.continuous_arpeggio"
                    description="Keep the arpeggio step position across a full release instead of resetting to step 0"
                    @input-changed="this.sys_ex_changed"
                />
              </div>
              <div class="col">
                <SwitchComponent
                    class="m-2"
                    commandLabel="Arp Loop"
                    :key="this.forceRerender"
                    :command-object="this.commands_data.arp_loop"
                    description="Keep looping the arpeggio pattern while held instead of playing it once per press"
                    @input-changed="this.sys_ex_changed"
                />
              </div>
            </div>

            <SelectCommand
                command-label="Arp Direction"
                :key="this.forceRerender"
                :list-of-variants="this.arp_directions"
                :command-object="commands_data.arp_direction"
                @input-changed="this.sys_ex_changed"
                class="m-3"
            />

            <SelectCommand
                command-label="Arp Rate"
                :key="this.forceRerender"
                :list-of-variants="this.arp_rates"
                :command-object="commands_data.arp_rate"
                @input-changed="this.sys_ex_changed"
                description="Speeds up or slows down the arpeggiator's step rate relative to the tempo without changing the BPM"
                class="m-3"
            />

          </template>
        </GroupOfCommands>
      </template>
    </BootstrapCollapse>

    <BootstrapCollapse name_of_collapse="🎛️ Synth">
      <template v-slot:objects>
        <GroupOfCommands name-of-group="Factory Preset">
          <template v-slot:objects>
            <SelectCommand
                :key="this.forceRerender"
                :list-of-variants="this.synthFactoryPresetNames"
                :command-object="this.synthPresetCommand"
                @input-changed="this.loadFactoryPreset"
                command-label="🎹 Factory Preset"
                description="Loads a factory synth preset on the device and updates all synth parameters below to match."
                class="m-2"/>
          </template>
        </GroupOfCommands>

        <GroupOfCommands name-of-group="Output">
          <template v-slot:objects>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_volume"
                           @input-changed="this.sys_ex_changed"
                           command-label="🔊 Volume"
                           description="Overall synth output volume (0–100%). 20% = unity gain (1.0×); values above amplify and may clip."
                           class="m-2"/>
          </template>
        </GroupOfCommands>

        <GroupOfCommands name-of-group="Pitch Bend">
          <template v-slot:objects>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.pitch"
                           @input-changed="this.sys_ex_changed"
                           command-label="🎯 Pitch Bend"
                           description="14-bit pitch bend (0–16383), 8192 = center/no bend, full scale maps to ±Bend Range semitones. Applied live to all sounding voices."
                           class="m-2"/>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.pitch_bend_range"
                           @input-changed="this.sys_ex_changed"
                           command-label="↕️ Bend Range"
                           description="Semitones a full-scale bend moves the onboard synth in each direction (1–4). Applies to the Pitch slider and Pitch Bend; outgoing MIDI Pitch Bend is unaffected."
                           class="m-2"/>
          </template>
        </GroupOfCommands>

        <GroupOfCommands name-of-group="Oscillator">
          <template v-slot:objects>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_octave_shift"
                           @input-changed="this.sys_ex_changed"
                           command-label="🎚️ Octave Shift"
                           class="m-2"/>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_osc_waveform"
                           @input-changed="this.sys_ex_changed"
                           command-label="〰️ OSC Waveform"
                           class="m-2"/>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_osc_2_coarse_pitch"
                           @input-changed="this.sys_ex_changed"
                           command-label="🎼 OSC 2 Coarse Pitch"
                           class="m-2"/>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_osc_2_fine_pitch"
                           @input-changed="this.sys_ex_changed"
                           command-label="🎵 OSC 2 Fine Pitch"
                           class="m-2"/>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_osc_1_2_mix"
                           @input-changed="this.sys_ex_changed"
                           command-label="🎚️ OSC 1/2 Mix"
                           class="m-2"/>
          </template>
        </GroupOfCommands>

        <GroupOfCommands name-of-group="Envelope">
          <template v-slot:objects>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_eg_sustain_level"
                           @input-changed="this.sys_ex_changed"
                           command-label="📊 EG Sustain Level"
                           class="m-2"/>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_eg_decay_time"
                           @input-changed="this.sys_ex_changed"
                           command-label="⏱️ EG Decay Time"
                           class="m-2"/>
          </template>
        </GroupOfCommands>

        <GroupOfCommands name-of-group="Filter">
          <template v-slot:objects>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_filter_cutoff"
                           @input-changed="this.sys_ex_changed"
                           command-label="🎛️ Filter Cutoff"
                           class="m-2"/>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_filter_resonance"
                           @input-changed="this.sys_ex_changed"
                           command-label="🌀 Filter Resonance"
                           class="m-2"/>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_filter_mod_amount"
                           @input-changed="this.sys_ex_changed"
                           command-label="📈 Filter Mod Amount"
                           class="m-2"/>
          </template>
        </GroupOfCommands>

        <GroupOfCommands name-of-group="LFO">
          <template v-slot:objects>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_lfo_depth"
                           @input-changed="this.sys_ex_changed"
                           command-label="🌊 LFO Depth"
                           class="m-2"/>
            <SliderCommand :key="this.forceRerender"
                           :command-object="this.commands_data.synth_lfo_rate"
                           @input-changed="this.sys_ex_changed"
                           command-label="⚡ LFO Rate"
                           class="m-2"/>
          </template>
        </GroupOfCommands>
      </template>
    </BootstrapCollapse>

    <BootstrapCollapse name_of_collapse="⚙️ Extra">
      <template v-slot:objects>
        <GroupOfCommands name-of-group="Strum Colour">
          <template v-slot:objects>
            <SwitchComponent
                class="m-2"
                commandLabel="Custom Strum Colour"
                :key="this.forceRerender"
                :command-object="this.commands_data.strum_custom_color"
                description="LED colour of Strum mode (chord buttons, Mode and Hold LEDs, slider strum ribbon, boot animation). Off — built-in violet; on — the colour below."
                @input-changed="this.sys_ex_changed"
            />

            <RgbColorCommand
                class="m-2"
                command-label="Strum Colour"
                :command-object="this.commands_data.strum_color"
                description="Used only while Custom Strum Colour is on. The chord buttons' dim glow and the slider background are this colour scaled down, so very dark colours may look off there."
                @input-changed="this.sys_ex_changed"
            />
          </template>
        </GroupOfCommands>

        <GroupOfCommands name-of-group="Command Button Remap">
          <template v-slot:objects>
            <div class="row">
              <div class="col">
                <SelectCommand
                    command-label="Extra Pad"
                    :key="this.forceRerender"
                    :list-of-variants="this.command_buttons"
                    :command-object="commands_data.cmd_remap_extra"
                    @input-changed="this.sys_ex_changed"
                    description="Command button triggered by the Extra pad (temporary, until every command pad works)"
                    class="m-3"
                />
              </div>
              <div class="col">
                <SelectCommand
                    command-label="Loop Pad"
                    :key="this.forceRerender"
                    :list-of-variants="this.command_buttons"
                    :command-object="commands_data.cmd_remap_loop"
                    @input-changed="this.sys_ex_changed"
                    description="Command button triggered by the Loop pad (temporary, until every command pad works)"
                    class="m-3"
                />
              </div>
            </div>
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
import LoaderComponent from "@/components/MidiComponents/LoaderComponent.vue";
import BootstrapCollapse from "@/components/BootstrapCollapse.vue";
import {
  CircleCommandsData,
  CircleDb,
  CircleFirmwareVersion,
  CircleSettings,
  makeSynthPresetCommand,
  synthFactoryPresetNames,
  synthFactoryPresets,
} from "@/components/CirclePage/CircleIDB";
import SliderCommand from "@/components/MidiComponents/SliderCommand.vue";
import SelectCommand from "@/components/MidiComponents/SelectCommand.vue";
import SwitchComponent from "@/components/MidiComponents/Switch.vue";
import RgbColorCommand from "@/components/MidiComponents/RgbColorCommand.vue";
import { KEY_FIRST, KEY_SECOND } from "@/assets/js/MidiChain";
import { decodeSetting, encodeSetting, SETTING_STATUS, SettingsProtocol } from "@/assets/js/SettingsProtocol";

// Circle is a single device, it has the key of the chain master
const CIRCLE_FLAG = [KEY_FIRST, KEY_SECOND];
// A device saving to flash can miss a request, it is repeated when there is no answer
const REQUEST_ATTEMPTS = 3;
const SYNTH_PRESET = "synth_preset";

// Page command name -> name of the setting it is part of
const SETTING_OF_FIELD = Object.fromEntries(Object.entries(CircleSettings)
    .flatMap(([name, setting]) => (setting.fields ?? [name]).map((field) => [field, name])));

function settingNameById(id) {
  return Object.keys(CircleSettings).find((name) => CircleSettings[name].id === id);
}

export default {
  components: {
    RgbColorCommand,
    SwitchComponent,
    SelectCommand,
    SliderCommand,
    BootstrapCollapse,
    LoaderComponent,
    DeviceSelector,
    PatchSelector,
    GroupOfCommands,
    FileDropArea,
  },
  props: {
    id: {
      type: String,
      required: true,
    },
  },
  watch: {
    settings_protocol_active(active) {
      this.firmware_version = null;
      if (!active) return
      this.readFirmwareVersion();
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
      }.bind(this), 3000)

      setTimeout(function () {
        this.sendData()
      }.bind(this), 10)
    },

    async sendData() {
      if (this.settings_protocol_active) {
        await this.sendDataById();
        return;
      }
      if (this.device) {
        for (let comm in this.commands_data) {
          this.commands_data[comm].sendToMidi(this.device)
          sleep(100);
        }
      }
    },

    // The device runs only the first SysEx of a batch, so exchanges go one at a time
    enqueueExchange(exchange) {
      const result = this.exchangeQueue.then(exchange);
      this.exchangeQueue = result.catch((err) => console.warn("Exchange with the device failed", err));
      return result;
    },

    // New protocol: every answer is awaited instead of fixed pauses, then the device saves right away
    async sendDataById() {
      if (!this.device) return
      const sends = this.prepareSends(Object.values(this.commands_data));
      await this.enqueueExchange(async () => {
        for (const send of sends) {
          await this.runSend(send);
        }
        await this.settingsProtocol.save(CIRCLE_FLAG);
      });
    },

    // Values are fixed here: they can change on the page while the sends wait for their turn.
    // Commands of one setting (cmd_remap) are sent once with all of their values
    prepareSends(objects) {
      const sends = [];
      const settings = new Set();
      for (const object of objects) {
        const name = SETTING_OF_FIELD[object.name];
        if (name) {
          if (settings.has(name)) continue
          settings.add(name);
          if (this.fieldsOf(name).every((field) => this.commandOf(field).check_params())) {
            sends.push({name, value: this.pageValue(name)});
          }
        } else {
          // Synth parameters have no id, the old command is unchanged in the new firmware
          const message = object.toMidiMessage();
          if (message) sends.push({name: object.name, message});
        }
      }
      return sends;
    },

    runSend(send) {
      return send.message ? this.sendLegacy(send) : this.sendSetting(send);
    },

    async sendSetting({name, value}) {
      const setting = CircleSettings[name];
      const encoded = encodeSetting(setting, value);
      let answer = null;
      for (let attempt = 0; attempt < REQUEST_ATTEMPTS && !answer; attempt++) {
        answer = await this.settingsProtocol.set(CIRCLE_FLAG, setting.id, encoded);
      }
      if (!answer) {
        console.warn(`Setting ${name}: no answer`);
      } else if (answer.status !== 0) {
        console.warn(`Setting ${name}: ${SETTING_STATUS[answer.status] ?? answer.status}`);
      }
    },

    // An old command has no answer. The STATE request after it is answered only once the device
    // has taken the command, so the next send can't get into the same batch and be lost
    async sendLegacy({name, message}) {
      this.device.send(message);
      let answer = null;
      for (let attempt = 0; attempt < REQUEST_ATTEMPTS && !answer; attempt++) {
        answer = await this.settingsProtocol.state(CIRCLE_FLAG);
      }
      if (!answer) console.warn(`Command ${name}: no answer after it`);
    },

    fieldsOf(name) {
      return CircleSettings[name].fields ?? [name];
    },

    // The factory preset selector isn't part of the saved page state
    commandOf(field) {
      return field === SYNTH_PRESET ? this.synthPresetCommand : this.commands_data[field];
    },

    pageValue(name) {
      const fields = this.fieldsOf(name);
      if (fields.length === 1) return this.commandOf(fields[0]).value;
      return fields.map((field) => this.commandOf(field).value);
    },

    setPageValue(name, value) {
      const fields = this.fieldsOf(name);
      if (fields.length === 1) {
        this.commandOf(fields[0]).set_value(value);
        return
      }
      fields.forEach((field, i) => {
        if (value[i] !== undefined) this.commandOf(field).set_value(value[i]);
      });
    },

    async readFirmwareVersion() {
      await this.enqueueExchange(async () => {
        for (let attempt = 0; attempt < REQUEST_ATTEMPTS; attempt++) {
          const answer = await this.settingsProtocol.get(CIRCLE_FLAG, CircleFirmwareVersion.id);
          if (!answer) continue
          if (answer.status === 0) {
            const version = decodeSetting(CircleFirmwareVersion, answer.value);
            this.firmware_version = `v${version.join(".")}`;
          }
          return
        }
      });
    },

    // Loads settings of the device into the current preset
    async readFromDevice() {
      // Only the last requested read gets to the page
      const token = ++this.readToken;
      if (!this.device || !this.settings_protocol_active) return
      // The device can answer before the presets are loaded, they would overwrite its values
      await this.dataLoaded;
      await this.enqueueExchange(async () => {
        if (token !== this.readToken) return
        const values = await this.readSettings(() => token !== this.readToken);
        if (token === this.readToken) await this.applyReadValues(values);
      });
    },

    // Returns {name: value} of the settings the device answered with
    async readSettings(cancelled) {
      let answer = null;
      for (let attempt = 0; attempt < REQUEST_ATTEMPTS && !answer && !cancelled(); attempt++) {
        answer = await this.settingsProtocol.getAll(CIRCLE_FLAG);
      }
      if (!answer) {
        // The page keeps its values, asking for each setting of a silent device would only hold the queue
        if (!cancelled()) console.warn("Read settings: no answer");
        return {};
      }

      const values = {};
      for (const {status, id, value} of answer.values) {
        if (status !== 0) continue
        const name = settingNameById(id);
        if (name) values[name] = decodeSetting(CircleSettings[name], value);
      }

      // Answers lost on the way are asked one by one
      for (const name of Object.keys(CircleSettings)) {
        if (name in values || cancelled()) continue
        const value = await this.readSetting(name);
        if (value === undefined) console.warn(`Read setting ${name}: no value`);
        else values[name] = value;
      }
      return values;
    },

    async readSetting(name) {
      const setting = CircleSettings[name];
      for (let attempt = 0; attempt < REQUEST_ATTEMPTS; attempt++) {
        const answer = await this.settingsProtocol.get(CIRCLE_FLAG, setting.id);
        if (answer) return answer.status === 0 ? decodeSetting(setting, answer.value) : undefined;
      }
      return undefined;
    },

    // Synth parameters can't be read, the page keeps its values of them
    async applyReadValues(values) {
      if (Object.keys(values).length === 0) return
      for (const [name, value] of Object.entries(values)) {
        this.setPageValue(name, value);
      }

      await this.patchChanged();
      this.forceRerender++;
      this.patchRerender++;
    },

    // CHANGED: a setting was changed on the device (button, slider, CC from a DAW)
    async settingChanged(device, id, value) {
      if (device !== 0) return
      const name = settingNameById(id);
      if (!name) return
      const decoded = decodeSetting(CircleSettings[name], value);
      this.setPageValue(name, decoded);

      // The device has loaded the synth parameters of the preset chosen with its slider
      if (name === SYNTH_PRESET) this.applyFactoryPreset(decoded);

      await this.patchChanged();
      this.forceRerender++;
      this.patchRerender++;
    },

    applyFactoryPreset(index) {
      const preset = synthFactoryPresets[index];
      if (!preset) return false
      for (const [name, value] of Object.entries(preset)) {
        this.commands_data[name].set_value(value);
      }
      return true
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
      let myFile = new File([JSON.stringify(value)], "circle-preset.txt",
          {type: "text/plain;charset=utf-8"})
      saveAs(myFile, "circle-preset.txt");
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
      await this.patchChanged();

      if (this.device) {
        if (this.settings_protocol_active) {
          await this.enqueueExchange(async () => {
            for (const send of sends) {
              await this.runSend(send);
            }
          });
        } else {
          await object.sendToMidi(this.device)
        }
      }

      this.forceRerender++;
      this.patchRerender++;
    },

    async loadFactoryPreset(presetCommand) {
      const index = presetCommand.value;
      await this.patchChanged();
      if (!this.applyFactoryPreset(index)) return;

      if (this.device) {
        if (this.settings_protocol_active) {
          await this.enqueueExchange(() => this.sendSetting({name: SYNTH_PRESET, value: index}));
        } else {
          presetCommand.sendToMidi(this.device);
        }
      }

      this.saveData();
      this.forceRerender++;
      this.patchRerender++;
    },

    deviceChanged(device) {
      this.device = device;
      this.settingsProtocol.setOutput(device);
    },
  },
  data() {
    return {
      device: null,
      settings_protocol_active: false,
      firmware_version: null,
      exchangeQueue: Promise.resolve(),
      readToken: 0,
      forceRerender: 0,
      patchRerender: 0,
      db: { type: CircleDb },
      patches: [],
      patch_id: 0,
      is_loading: false,
      commands_data: Object.fromEntries(CircleCommandsData),
      // Display order differs from firmware ids
      play_modes: [
        {label: "Chords", value: 1},
        {label: "Arpeggiator", value: 0},
        {label: "Strum", value: 2},
      ],
      arp_directions: ["Up", "Down", "Up-Down", "Down-Up", "Random", "Thirds Up", "Thirds Down", "Batch"],
      arp_rates: ["x1", "/2", "/4", "/8", "x2", "x4"],
      command_buttons: ["Extra", "Loop", "Speed", "Pitch/Shift", "Hold", "Mode"],
      synthFactoryPresetNames,
      synthPresetCommand: makeSynthPresetCommand(),
    }
  },
  async created() {
    // Kept out of data(): MIDI port objects must not be wrapped in reactive proxies.
    // Firmware with the new protocol answers its STATE request, the old commands are used otherwise
    let dataIsLoaded;
    this.dataLoaded = new Promise((resolve) => dataIsLoaded = resolve);
    this.settingsProtocol = new SettingsProtocol(
        (active) => this.settings_protocol_active = active,
        () => this.readFromDevice(),
        (device, id, value) => this.settingChanged(device, id, value));
    this.settingsProtocol.start();

    if (!localStorage.getItem(this.id)) {
      localStorage.setItem(this.id, "1")
    }

    this.db = new CircleDb();
    await this.db.openDB();

    this.patches = await this.db.getPatch();
    this.patch_id = parseInt(localStorage.getItem(this.id));

    await this.loadData()
    dataIsLoaded();
    this.forceRerender++;
  },
  mounted() {
    document.addEventListener('keyup', event => {
      if (event.code === 'Enter' && !this.is_loading) this.change_data_loader();
    })
    document.addEventListener('PatchChanged', async () => {
      await this.loadData();
      this.forceRerender++;
    })
    document.addEventListener("PatchSave", async (ev) => {
      this.db.savePatch(localStorage.getItem(this.id), ev.detail)
      this.patches = await this.db.getPatch()
      this.patchRerender++;
    })
    document.addEventListener('PatchDelete', async () => {
      this.db.deletePatch(parseInt(localStorage.getItem(this.id)))
      localStorage.setItem(this.id, "1")
      this.patches = await this.db.getPatch()
      await this.loadData();
      this.forceRerender++;
    })
  },
  beforeUnmount() {
    this.settingsProtocol.stop();
  }
}
</script>

<style scoped>
</style>
