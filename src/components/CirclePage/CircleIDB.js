import {Db} from "@/assets/js/PresetsIDB";
import {div, SysExCommand} from "@/assets/js/SysExCommand";


function synthFold(param_id) {
    return (arr, val) => {
        arr.push(param_id);
        arr.push(val);
    };
}

export let CircleCommandsData = new Map(Object.entries({
    "bpm": new SysExCommand({
        name: "bpm",
        number_command: 0,
        min_value: 20,
        max_value: 480,
        custom_fold: (arr, val) => {
            while (val > 127) {
                arr.push(val % 127);
                val = div(val, 127);
            }
            arr.push(val);
        }
    }),
    "octave": new SysExCommand({
        name: "octave",
        number_command: 1,
        min_value: 1,
        max_value: 6,
        custom_fold: (arr, val) => { arr.push(val); }
    }),
    "transpose": new SysExCommand({
        name: "transpose",
        number_command: 2,
        min_value: 0,
        max_value: 12,
        custom_fold: (arr, val) => { arr.push(val); }
    }),
    "note_count": new SysExCommand({
        name: "note_count",
        number_command: 3,
        min_value: 3,
        max_value: 8,
        custom_fold: (arr, val) => { arr.push(val); }
    }),
    "play_mode": new SysExCommand({
        name: "play_mode",
        number_command: 4,
        min_value: 0,
        max_value: 2,
        custom_fold: (arr, val) => { arr.push(val); }
    }),
    "continuous_arpeggio": new SysExCommand({
        name: "continuous_arpeggio",
        number_command: 5,
    }),
    "arp_direction": new SysExCommand({
        name: "arp_direction",
        number_command: 6,
        min_value: 0,
        max_value: 7,
        custom_fold: (arr, val) => { arr.push(val); }
    }),
    "arp_loop": new SysExCommand({
        name: "arp_loop",
        number_command: 7,
    }),
    "octave_boost_count": new SysExCommand({
        name: "octave_boost_count",
        number_command: 8,
        min_value: -12,
        max_value: 12,
        custom_fold: (arr, val) => { arr.push(val + 12); }
    }),
    "arp_rate": new SysExCommand({
        name: "arp_rate",
        number_command: 9,
        min_value: 0,
        max_value: 5,
        custom_fold: (arr, val) => { arr.push(val); }
    }),
    "synth_octave_shift": new SysExCommand({
        name: "synth_octave_shift",
        number_command: 10,
        max_value: 9,
        custom_fold: synthFold(0),
    }),
    "synth_osc_waveform": new SysExCommand({
        name: "synth_osc_waveform",
        number_command: 10,
        max_value: 1,
        custom_fold: synthFold(1),
    }),
    "synth_osc_2_coarse_pitch": new SysExCommand({
        name: "synth_osc_2_coarse_pitch",
        number_command: 10,
        max_value: 24,
        custom_fold: synthFold(2),
    }),
    "synth_osc_2_fine_pitch": new SysExCommand({
        name: "synth_osc_2_fine_pitch",
        number_command: 10,
        max_value: 32,
        custom_fold: synthFold(3),
    }),
    "synth_osc_1_2_mix": new SysExCommand({
        name: "synth_osc_1_2_mix",
        number_command: 10,
        max_value: 64,
        custom_fold: synthFold(4),
    }),
    "synth_eg_sustain_level": new SysExCommand({
        name: "synth_eg_sustain_level",
        number_command: 10,
        max_value: 64,
        custom_fold: synthFold(5),
    }),
    "synth_eg_decay_time": new SysExCommand({
        name: "synth_eg_decay_time",
        number_command: 10,
        max_value: 64,
        custom_fold: synthFold(6),
    }),
    "synth_filter_cutoff": new SysExCommand({
        name: "synth_filter_cutoff",
        number_command: 10,
        max_value: 120,
        custom_fold: synthFold(7),
    }),
    "synth_filter_resonance": new SysExCommand({
        name: "synth_filter_resonance",
        number_command: 10,
        max_value: 5,
        custom_fold: synthFold(8),
    }),
    "synth_filter_mod_amount": new SysExCommand({
        name: "synth_filter_mod_amount",
        number_command: 10,
        max_value: 60,
        custom_fold: synthFold(9),
    }),
    "synth_lfo_depth": new SysExCommand({
        name: "synth_lfo_depth",
        number_command: 10,
        max_value: 64,
        custom_fold: synthFold(10),
    }),
    "synth_lfo_rate": new SysExCommand({
        name: "synth_lfo_rate",
        number_command: 10,
        max_value: 64,
        custom_fold: synthFold(11),
    }),
    "synth_volume": new SysExCommand({
        name: "synth_volume",
        number_command: 12,
        min_value: 0,
        max_value: 100,
    }),
    "hold_mode": new SysExCommand({
        name: "hold_mode",
        number_command: 14,
    }),
    "pitch": new SysExCommand({
        name: "pitch",
        number_command: 15,
        min_value: 0,
        max_value: 16383,
        custom_fold: (arr, val) => {
            arr.push(val & 0x7F);
            arr.push((val >> 7) & 0x7F);
        }
    }),
    "pitch_bend_range": new SysExCommand({
        name: "pitch_bend_range",
        number_command: 17,
        min_value: 1,
        max_value: 4,
    }),
    "pitch_sticky": new SysExCommand({
        name: "pitch_sticky",
        number_command: 18,
    }),
    "strum_custom_color": new SysExCommand({
        name: "strum_custom_color",
        number_command: 19,
    }),
    "strum_color": new SysExCommand({
        name: "strum_color",
        number_command: 20,
        min_value: 0,
        max_value: 0xFFFFFF,
        // Firmware takes 7-bit channels and scales them back with value * 255 / 127
        custom_fold: (arr, val) => {
            arr.push(Math.round(((val >> 16) & 0xFF) * 127 / 255));
            arr.push(Math.round(((val >> 8) & 0xFF) * 127 / 255));
            arr.push(Math.round((val & 0xFF) * 127 / 255));
        }
    }),
    // TODO: temporary — remove once every command pad works on hardware
    "cmd_remap_extra": new SysExCommand({
        name: "cmd_remap_extra",
        number_command: 16,
        max_value: 5,
        custom_fold: synthFold(0),
    }),
    "cmd_remap_loop": new SysExCommand({
        name: "cmd_remap_loop",
        number_command: 16,
        max_value: 5,
        custom_fold: synthFold(1),
    }),
}))

// Order must match the firmware preset ids (pico_synth_ex_presets.h)
export const synthFactoryPresetNames = [
    "Recorder", "Superlead", "Chromabits", "Bell", "Acid bass", "Lasercat", "Minitone",
]

export const SYNTH_DEFAULT_PRESET = synthFactoryPresetNames.indexOf("Minitone")

export const synthFactoryPresets = [
    {   // 0 Recorder
        synth_octave_shift: 5, synth_osc_waveform: 1, synth_osc_2_coarse_pitch: 0,
        synth_osc_2_fine_pitch: 1, synth_osc_1_2_mix: 1, synth_eg_sustain_level: 50,
        synth_eg_decay_time: 35, synth_filter_cutoff: 33, synth_filter_resonance: 4,
        synth_filter_mod_amount: 42, synth_lfo_depth: 7, synth_lfo_rate: 39,
    },
    {   // 1 Superlead
        synth_octave_shift: 3, synth_osc_waveform: 0, synth_osc_2_coarse_pitch: 12,
        synth_osc_2_fine_pitch: 12, synth_osc_1_2_mix: 24, synth_eg_sustain_level: 50,
        synth_eg_decay_time: 14, synth_filter_cutoff: 68, synth_filter_resonance: 4,
        synth_filter_mod_amount: 45, synth_lfo_depth: 12, synth_lfo_rate: 45,
    },
    {   // 2 Chromabits
        synth_octave_shift: 5, synth_osc_waveform: 1, synth_osc_2_coarse_pitch: 3,
        synth_osc_2_fine_pitch: 2, synth_osc_1_2_mix: 0, synth_eg_sustain_level: 46,
        synth_eg_decay_time: 20, synth_filter_cutoff: 100, synth_filter_resonance: 4,
        synth_filter_mod_amount: 60, synth_lfo_depth: 12, synth_lfo_rate: 32,
    },
    {   // 3 Bell
        synth_octave_shift: 5, synth_osc_waveform: 1, synth_osc_2_coarse_pitch: 12,
        synth_osc_2_fine_pitch: 2, synth_osc_1_2_mix: 21, synth_eg_sustain_level: 29,
        synth_eg_decay_time: 53, synth_filter_cutoff: 70, synth_filter_resonance: 5,
        synth_filter_mod_amount: 19, synth_lfo_depth: 4, synth_lfo_rate: 8,
    },
    {   // 4 Acid bass
        synth_octave_shift: 2, synth_osc_waveform: 0, synth_osc_2_coarse_pitch: 12,
        synth_osc_2_fine_pitch: 12, synth_osc_1_2_mix: 61, synth_eg_sustain_level: 6,
        synth_eg_decay_time: 12, synth_filter_cutoff: 97, synth_filter_resonance: 1,
        synth_filter_mod_amount: 40, synth_lfo_depth: 4, synth_lfo_rate: 45,
    },
    {   // 5 Lasercat
        synth_octave_shift: 5, synth_osc_waveform: 0, synth_osc_2_coarse_pitch: 12,
        synth_osc_2_fine_pitch: 2, synth_osc_1_2_mix: 9, synth_eg_sustain_level: 32,
        synth_eg_decay_time: 42, synth_filter_cutoff: 44, synth_filter_resonance: 3,
        synth_filter_mod_amount: 59, synth_lfo_depth: 10, synth_lfo_rate: 9,
    },
    {   // 6 Minitone
        synth_octave_shift: 5, synth_osc_waveform: 1, synth_osc_2_coarse_pitch: 0,
        synth_osc_2_fine_pitch: 0, synth_osc_1_2_mix: 59, synth_eg_sustain_level: 56,
        synth_eg_decay_time: 18, synth_filter_cutoff: 60, synth_filter_resonance: 4,
        synth_filter_mod_amount: 2, synth_lfo_depth: 8, synth_lfo_rate: 58,
    },
]

export function makeSynthPresetCommand() {
    const command = new SysExCommand({
        name: "synth_preset",
        number_command: 13,
        min_value: 0,
        max_value: synthFactoryPresets.length - 1,
    })
    command.set_value(SYNTH_DEFAULT_PRESET)
    return command
}

// Settings by id of the new protocol (firmware src/settings/settings.c): page value <-> elements.
// `fields` - page commands that make one setting, the value is then an array of their values.
// Synth parameters (command 0A) have no id and are sent with the old command
export const CircleSettings = {
    "bpm": {id: 0, groups: 2},
    "octave": {id: 1, groups: 1},
    "transpose": {id: 2, groups: 1},
    "note_count": {id: 3, groups: 1},
    "play_mode": {id: 4, groups: 1},
    "continuous_arpeggio": {id: 5, groups: 1},
    "arp_direction": {id: 6, groups: 1},
    "arp_loop": {id: 7, groups: 1},
    "octave_boost_count": {
        id: 8,
        groups: 1,
        toDevice: (value) => [value + 12],
        fromDevice: ([value]) => value - 12,
    },
    "arp_rate": {id: 9, groups: 1},
    "synth_volume": {id: 12, groups: 1},
    // Not saved by the device, changes with its slider too
    "synth_preset": {id: 13, groups: 1},
    "hold_mode": {id: 14, groups: 1},
    "pitch": {id: 15, groups: 2},
    "cmd_remap": {
        id: 16,
        groups: 1,
        fields: ["cmd_remap_extra", "cmd_remap_loop"],
        toDevice: (values) => values,
        fromDevice: (elements) => elements,
    },
    "pitch_bend_range": {id: 17, groups: 1},
    "pitch_sticky": {id: 18, groups: 1},
    "strum_custom_color": {id: 19, groups: 1},
    // 0xRRGGBB with 8-bit channels, the old command took 7-bit ones
    "strum_color": {id: 20, groups: 4},
}

// Read only: major, minor, patch
export const CircleFirmwareVersion = {id: 126, groups: 1, fromDevice: (elements) => elements}

const default_preset = {
    "bpm": 120,
    "octave": 3,
    "transpose": 0,
    "note_count": 3,
    "play_mode": 0,
    "continuous_arpeggio": 0,
    "arp_direction": 0,
    "arp_loop": 1,
    "octave_boost_count": 0,
    "arp_rate": 0,
    "synth_octave_shift": 0,
    "synth_osc_waveform": 1,
    "synth_osc_2_coarse_pitch": 0,
    "synth_osc_2_fine_pitch": 0,
    "synth_osc_1_2_mix": 59,
    "synth_eg_sustain_level": 56,
    "synth_eg_decay_time": 18,
    "synth_filter_cutoff": 60,
    "synth_filter_resonance": 4,
    "synth_filter_mod_amount": 2,
    "synth_lfo_depth": 8,
    "synth_lfo_rate": 58,
    "synth_volume": 50,
    "hold_mode": 0,
    "pitch": 8192,
    "pitch_bend_range": 2,
    "pitch_sticky": 0,
    "strum_custom_color": 0,
    "strum_color": 0x9600FF,
    "cmd_remap_extra": 0,
    "cmd_remap_loop": 1,
}

export class CircleDb extends Db {
    DB_NAME = "CircleDB"
    STORE_NAME = "Circle_Patches"
    VERSION = 13

    constructor() {
        super(CircleCommandsData)
        this.ready = this.openDB().then(async (is_initial) => {
            if (is_initial) {
                await this.createNoEditablePatch(default_preset, "Default")
            }
        })
    }
}
