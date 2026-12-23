// Firmware update over WebUSB (Chrome, Edge) with the boot loader in ROM of RP2040, its PICOBOOT interface
// (boot/picoboot.h of the Pico SDK). Works for any firmware, also for one that hangs: only BOOTSEL mode is needed.
// On Windows RP2040 needs a driver for it, so the browser usually can't open the device there.

const FILTER = {vendorId: 0x2E8A, productId: 0x0003} // "RP2 Boot", the same for every RP2040 device
const VENDOR_CLASS = 0xFF
const MAGIC = 0x431FD10B

const REQUEST_RESET = 0x41
const REQUEST_STATUS = 0x42

const EXCLUSIVE_ACCESS = 0x01
const REBOOT = 0x02
const FLASH_ERASE = 0x03
const READ = 0x84
const WRITE = 0x05
const EXIT_XIP = 0x06
const DEVICE_TO_HOST = 0x80

const STATUS = ["OK", "unknown command", "wrong command length", "wrong transfer length", "wrong address",
    "wrong alignment", "another program writes to the device", "the device restarts", "unknown error"]

const FLASH_START = 0x10000000
const SECTOR = 4096
const PAGE = 256
// Settings are stored from here (PLSDK_STORAGE_OFFSET)
const FIRMWARE_MAX = 512 * 1024
const TIMEOUT_MS = 10000
const REBOOT_DELAY_MS = 500

export const usbUpdateSupported = () => "usb" in navigator

// Must be called right from a click. The list of the browser is live: a device that is still restarting appears in it
export function chooseUsbDevice() {
    return navigator.usb.requestDevice({filters: [FILTER]})
}

// The boot loader doesn't know which device it is in, so the file is checked here
export function checkImage(image, product) {
    if (image.length > FIRMWARE_MAX) throw new Error(`The firmware is larger than ${FIRMWARE_MAX / 1024} KB`)
    if (image.subarray(0, PAGE).every((byte) => byte === 0xFF)) throw new Error("There is no firmware in the file")
    const marker = new TextEncoder().encode(product)
    for (let at = image.indexOf(marker[0]); at >= 0; at = image.indexOf(marker[0], at + 1)) {
        if (marker.every((byte, i) => image[at + i] === byte)) return
    }
    throw new Error(`This is not a firmware of ${product}`)
}

export class UsbUpdate {
    token = 1

    constructor(device) {
        this.device = device
    }

    // Writes the firmware (from parseUf2) and restarts the device. onProgress(0..1)
    //
    // The first page goes last, when all the others are already checked. Until then ROM finds no valid boot code
    // and starts BOOTSEL mode by itself, so an interrupted update can be repeated without the button.
    async flash({image, sectors}, onProgress) {
        await this.open()
        try {
            await this.command(EXCLUSIVE_ACCESS, [1]) // no writes to the RPI-RP2 disk meanwhile
            await this.command(EXIT_XIP)

            await this.erase(0)
            const others = sectors.filter((at) => at > 0)
            for (const [i, at] of others.entries()) {
                await this.erase(at)
                await this.writeChecked(at, image.subarray(at, at + SECTOR))
                onProgress((i + 1) / others.length)
            }
            if (image.length > PAGE) await this.writeChecked(PAGE, image.subarray(PAGE, SECTOR))
            await this.writeChecked(0, image.subarray(0, PAGE))
            onProgress(1)
        } catch (err) {
            // Lets the disk be used again
            await this.reset().catch(() => null)
            await this.device.close().catch(() => null)
            throw err
        }
        // The device can disappear before it answers
        await this.command(REBOOT, this.words(0, 0, REBOOT_DELAY_MS)).catch(() => null)
        await this.device.close().catch(() => null)
    }

    async open() {
        try {
            await this.device.open()
            if (!this.device.configuration) await this.device.selectConfiguration(1)
            const found = this.device.configuration.interfaces
                .find((item) => item.alternates[0].interfaceClass === VENDOR_CLASS)
            this.interface = found.interfaceNumber
            for (const endpoint of found.alternates[0].endpoints) this[endpoint.direction] = endpoint.endpointNumber
            await this.device.claimInterface(this.interface)
        } catch (err) {
            console.warn("USB device is not opened", err)
            await this.device.close().catch(() => null)
            throw new Error("The browser can't open the device. Copy the .uf2 file to the RPI-RP2 disk instead")
        }
        await this.reset()
    }

    // Also after an interrupted command: a halted endpoint answers nothing until it is cleared
    async reset() {
        for (const [direction, address] of [["in", this.in | 0x80], ["out", this.out]]) {
            const status = await this.device.controlTransferIn(
                {requestType: "standard", recipient: "endpoint", request: 0, value: 0, index: address}, 2)
            if (status.data && status.data.byteLength && status.data.getUint8(0) & 1) {
                await this.device.clearHalt(direction, this[direction])
            }
        }
        await this.device.controlTransferOut(
            {requestType: "vendor", recipient: "interface", request: REQUEST_RESET, value: 0, index: this.interface})
    }

    erase(offset) {
        return this.command(FLASH_ERASE, this.words(FLASH_START + offset, SECTOR))
    }

    async writeChecked(offset, bytes) {
        const range = this.words(FLASH_START + offset, bytes.length)
        await this.command(WRITE, range, bytes)
        const written = await this.command(READ, range, null, bytes.length)
        if (written.length !== bytes.length || written.some((byte, i) => byte !== bytes[i])) {
            throw new Error("The firmware is written with errors, try again")
        }
    }

    words(...values) {
        const result = new DataView(new ArrayBuffer(values.length * 4))
        values.forEach((value, i) => result.setUint32(i * 4, value, true))
        return new Uint8Array(result.buffer)
    }

    // 32 bytes of a command, then its data, then an empty packet in the other direction as the answer
    async command(id, args = [], data = null, readLength = 0) {
        const packet = new DataView(new ArrayBuffer(32))
        packet.setUint32(0, MAGIC, true)
        packet.setUint32(4, this.token++, true)
        packet.setUint8(8, id)
        packet.setUint8(9, args.length)
        packet.setUint32(12, data ? data.length : readLength, true)
        new Uint8Array(packet.buffer).set(args, 16)

        await this.transfer(this.device.transferOut(this.out, packet.buffer))
        if (id & DEVICE_TO_HOST) {
            const result = await this.transfer(this.device.transferIn(this.in, readLength))
            // Any packet will do, picotool sends one byte too
            await this.transfer(this.device.transferOut(this.out, new Uint8Array(1)))
            return new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength)
        }
        // slice: transferOut can take the whole buffer under a subarray
        if (data) await this.transfer(this.device.transferOut(this.out, data.slice()))
        await this.transfer(this.device.transferIn(this.in, 64))
        return null
    }

    async transfer(promise) {
        let timer
        const timeout = new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(new Error("The device stopped answering")), TIMEOUT_MS)
        })
        try {
            const result = await Promise.race([promise, timeout])
            if (result.status === "ok") return result
        } catch (err) {
            if (!this.device.opened) throw new Error("The device is disconnected")
            throw err
        } finally {
            clearTimeout(timer)
        }
        const status = await this.device.controlTransferIn(
            {requestType: "vendor", recipient: "interface", request: REQUEST_STATUS, value: 0, index: this.interface}, 16)
        const code = status.data.getUint32(4, true)
        throw new Error(`The device refused: ${STATUS[code] ?? code}`)
    }
}
