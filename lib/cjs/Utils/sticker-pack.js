"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const DEFAULT_EMOJIS = [
 '\u{1F600}', '\u{1F47F}', '\u{1F49D}', '\u{1F525}', '\u{1F44D}', '\u{1F389}', '\u{1F60E}', '\u{1F929}', '\u{1F4AF}', '\u{1F973}'
];
const normalizeSticker = (entry, index) => {
 if (Buffer.isBuffer(entry) ||
 (entry && typeof entry === 'object' && 'url' in entry && !('sticker' in entry))) {
 return {
 sticker: entry,
 emojis: [DEFAULT_EMOJIS[index % DEFAULT_EMOJIS.length]],
 accessibilityLabel: ''
 };
 }
 if (entry && typeof entry === 'object') {
 const sticker = entry.sticker || entry.url ? entry : entry.sticker;
 const emojis = entry.emojis?.length ? entry.emojis : [DEFAULT_EMOJIS[index % DEFAULT_EMOJIS.length]];
 return {
 sticker,
 emojis,
 accessibilityLabel: entry.accessibilityLabel || ''
 };
 }
 throw new TypeError(`stickerPack: invalid entry at index ${index}`);
};
const makeStickerPack = (stickers, options = {}) => {
 const normalized = stickers.map(normalizeSticker);
 if (!normalized.length)
 throw new Error('makeStickerPack: at least one sticker is required');
 return {
 stickerPack: {
 stickers: normalized,
 identifier: options.identifier || `pack_${Date.now()}`,
 name: options.name || 'Sticker Pack',
 publisher: options.publisher || '',
 ...(options.trayTitle ? { trayTitle: options.trayTitle } : {}),
 ...(options.coverImage ? { coverImage: options.coverImage } : {})
 }
 };
};
exports.makeStickerPack = makeStickerPack;
