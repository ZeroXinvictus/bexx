'use strict'

const safeClone = (value) => {
    if (Buffer.isBuffer(value)) return Buffer.from(value)
    if (value instanceof Uint8Array) return new Uint8Array(value)
    if (Array.isArray(value)) return value.map(safeClone)
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, safeClone(item)]))
    }
    return value
}

module.exports = { safeClone }
