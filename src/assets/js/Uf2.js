// Firmware files of RP2040
const FLASH_START = 0x10000000
const FLASH_MAX = 16 * 1024 * 1024
const PAGE = 256
const SECTOR = 4096
const UF2_BLOCK = 512
const RP2040_FAMILY = 0xE48BFF56

// The firmware after the boot loader of PLSDK, its header is in modules/midi_update/src/image.h
const APP_OFFSET = 16 * 1024
const APP_MAX = 240 * 1024
const APP_MAGIC = 0x57464C50
const APP_LAYOUT = 1

// ArrayBuffer of a .uf2 -> {image: contents of flash from its start, sectors: offsets of the sectors in the file}
export function parseUf2(buffer) {
    if (!buffer.byteLength || buffer.byteLength % UF2_BLOCK) throw new Error("This is not a .uf2 file")
    const view = new DataView(buffer)
    const blocks = []
    for (let at = 0; at < buffer.byteLength; at += UF2_BLOCK) {
        const u32 = (offset) => view.getUint32(at + offset, true)
        if (u32(0) !== 0x0A324655 || u32(4) !== 0x9E5D5157 || u32(508) !== 0x0AB16F30) {
            throw new Error("This is not a .uf2 file")
        }
        const flags = u32(8)
        if (flags & 1) continue // not for flash
        if (!(flags & 0x2000) || u32(28) !== RP2040_FAMILY) throw new Error("This is not a firmware for RP2040")
        const offset = u32(12) - FLASH_START
        const size = u32(16)
        if (offset < 0 || size > 476 || offset + size > FLASH_MAX) throw new Error("The file writes outside of flash")
        blocks.push({offset, bytes: new Uint8Array(buffer, at + 32, size)})
    }
    if (!blocks.length) throw new Error("There is no firmware in the file")

    const end = Math.max(...blocks.map((block) => block.offset + block.bytes.length))
    const image = new Uint8Array(Math.ceil(end / PAGE) * PAGE).fill(0xFF)
    for (const block of blocks) image.set(block.bytes, block.offset)
    const sectors = [...new Set(blocks.map((block) => Math.floor(block.offset / SECTOR) * SECTOR))].sort((a, b) => a - b)
    return {image, sectors}
}

// The part that is sent over MIDI: the boot loader is written only over USB.
// null - a firmware without the boot loader, a device can't get it over MIDI
export function appImage(image) {
    if (image.length < APP_OFFSET + SECTOR) return null
    const header = new DataView(image.buffer, image.byteOffset + APP_OFFSET)
    const u32 = (offset) => header.getUint32(offset, true)
    if (u32(0) !== APP_MAGIC || u32(4) !== APP_LAYOUT || u32(8) !== FLASH_START + APP_OFFSET) return null
    const size = u32(12)
    if (size > APP_MAX || size % PAGE || APP_OFFSET + size > image.length) return null
    return image.slice(APP_OFFSET, APP_OFFSET + size)
}

// The device tells the same number about the firmware it runs
export function appId(app) {
    return new DataView(app.buffer, app.byteOffset).getUint32(16, true)
}
