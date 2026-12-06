"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeRichMediaEngine = void 0;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const mime_1 = require("mime-types");
const messages_media_1 = require("../Utils/messages-media");
const WABinary_1 = require("../WABinary");
const crypto_1 = require("crypto");
class RichMediaEngine {
    constructor(sock, options = {}) {
        this.sock = sock;
        this.options = {
            maxFileSize: options.maxFileSize ?? 100 * 1024 * 1024,
            thumbnailQuality: options.thumbnailQuality ?? 70,
            generateThumbnails: options.generateThumbnails ?? true,
            ...options
        };
    }
    async send(jid, media, options = {}) {
        const prepared = await this.prepareMedia(media, options);
        return this.sock.sendMessage(jid, prepared.message, prepared.options);
    }
    async prepareMedia(media, options = {}) {
        const source = media.source;
        const mimetype = media.mimetype ?? this.detectMimetype(source, media.filename);
        const mediaType = this.getMediaType(mimetype);
        if (!mediaType) {
            throw new Error(`Unsupported mimetype: ${mimetype}`);
        }
        const buffer = await this.resolveSource(source);
        if (buffer.length > this.options.maxFileSize) {
            throw new Error(`File too large: ${buffer.length} bytes (max: ${this.options.maxFileSize})`);
        }
        const uploadResult = await this.uploadMedia(buffer, mediaType);
        const message = this.buildMessage(mediaType, uploadResult, media, options);
        const sendOptions = this.buildSendOptions(media, options, uploadResult);
        return { message, options: sendOptions };
    }
    detectMimetype(source, filename) {
        if (filename) {
            const guessed = mime_1.lookup(filename);
            if (guessed) return guessed;
        }
        if (Buffer.isBuffer(source)) {
            return this.detectFromBuffer(source);
        }
        if (typeof source === 'string' && source.startsWith('http')) {
            return 'application/octet-stream';
        }
        return 'application/octet-stream';
    }
    detectFromBuffer(buffer) {
        const signatures = {
            'image/jpeg': [0xFF, 0xD8, 0xFF],
            'image/png': [0x89, 0x50, 0x4E, 0x47],
            'image/gif': [0x47, 0x49, 0x46, 0x38],
            'image/webp': [0x52, 0x49, 0x46, 0x46],
            'video/mp4': [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70],
            'audio/ogg': [0x4F, 0x67, 0x67, 0x53],
            'audio/mpeg': [0xFF, 0xFB],
            'application/pdf': [0x25, 0x50, 0x44, 0x46]
        };
        for (const [mime, sig] of Object.entries(signatures)) {
            if (sig.every((byte, i) => buffer[i] === byte)) {
                return mime;
            }
        }
        return 'application/octet-stream';
    }
    getMediaType(mimetype) {
        if (mimetype.startsWith('image/')) return 'image';
        if (mimetype.startsWith('video/')) return 'video';
        if (mimetype.startsWith('audio/')) return 'audio';
        if (mimetype === 'application/pdf') return 'document';
        if (mimetype === 'image/webp') return 'sticker';
        return 'document';
    }
    async resolveSource(source) {
        if (Buffer.isBuffer(source)) return source;
        if (typeof source === 'string') {
            if (source.startsWith('http://') || source.startsWith('https://')) {
                const res = await fetch(source);
                if (!res.ok) throw new Error(`Failed to fetch: ${res.status}`);
                return Buffer.from(await res.arrayBuffer());
            }
            if (node_fs_1.existsSync(source)) {
                return node_fs_1.readFileSync(source);
            }
        }
        if (source && typeof source === 'object' && typeof source[Symbol.asyncIterator] === 'function') {
            const chunks = [];
            for await (const chunk of source) {
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            return Buffer.concat(chunks);
        }
        throw new Error('Invalid media source: must be Buffer, file path, URL, or async iterable');
    }
    async uploadMedia(buffer, mediaType) {
        const mediaMessages = {
            image: 'imageMessage',
            video: 'videoMessage',
            audio: 'audioMessage',
            document: 'documentMessage',
            sticker: 'stickerMessage'
        };
        const waMediaType = mediaMessages[mediaType];
        return this.sock.waUploadToServer(buffer, waMediaType);
    }
    buildMessage(mediaType, uploadResult, media, options) {
        const base = {
            mimetype: media.mimetype,
            fileName: media.filename,
            caption: media.caption,
            ...uploadResult
        };
        switch (mediaType) {
            case 'image':
                return { imageMessage: { ...base, jpegThumbnail: media.thumbnail } };
            case 'video':
                return { videoMessage: { ...base, gifPlayback: media.gifPlayback, jpegThumbnail: media.thumbnail } };
            case 'audio':
                return { audioMessage: { ...base, ptt: media.ptt ?? false, seconds: media.seconds } };
            case 'document':
                return { documentMessage: { ...base, pageCount: media.pageCount } };
            case 'sticker':
                return { stickerMessage: { ...base, isAnimated: media.isAnimated ?? false } };
            default:
                return { documentMessage: base };
        }
    }
    buildSendOptions(media, options, uploadResult) {
        return {
            quoted: media.quoted,
            mentions: media.mentions,
            ephemeralExpiration: media.ephemeralExpiration,
            viewOnce: media.viewOnce ?? false,
            backgroundColor: media.backgroundColor,
            font: media.font,
            ...options,
            mediaKey: uploadResult.mediaKey,
            directPath: uploadResult.directPath,
            fileLength: uploadResult.fileLength,
            fileEncSha256: uploadResult.fileEncSha256,
            fileSha256: uploadResult.fileSha256,
            mediaKeyTimestamp: uploadResult.mediaKeyTimestamp
        };
    }
    async sendAlbum(jid, items, options = {}) {
        const messages = await Promise.all(items.map(item => this.prepareMedia(item, options)));
        return this.sock.sendMessage(jid, { albumMessage: { messages: messages.map(m => m.message) } }, options);
    }
    async sendSticker(jid, source, options = {}) {
        return this.send(jid, { source, mimetype: 'image/webp', ...options, isAnimated: options.isAnimated ?? false });
    }
    async sendVoice(jid, source, options = {}) {
        return this.send(jid, { source, mimetype: 'audio/ogg', ...options, ptt: true });
    }
    async sendContact(jid, contacts, options = {}) {
        const contactMessages = contacts.map(c => ({
            contactMessage: {
                displayName: c.name,
                vcard: c.vcard,
                ...c
            }
        }));
        return this.sock.sendMessage(jid, { contactsArrayMessage: { contacts: contactMessages } }, options);
    }
    async sendLocation(jid, location, options = {}) {
        return this.sock.sendMessage(jid, {
            locationMessage: {
                degreesLatitude: location.lat,
                degreesLongitude: location.lng,
                name: location.name,
                address: location.address,
                url: location.url,
                ...options
            }
        }, options);
    }
    async sendReaction(jid, key, reaction, options = {}) {
        return this.sock.sendMessage(jid, {
            reactionMessage: {
                key,
                text: reaction,
                senderTimestampMs: Date.now().toString()
            }
        }, { ...options, sendEphemeral: true });
    }
    async sendPoll(jid, poll, options = {}) {
        return this.sock.sendMessage(jid, {
            pollCreationMessage: {
                name: poll.name,
                options: poll.options.map(o => ({ optionName: o })),
                selectableOptionsCount: poll.multiple ? poll.options.length : 1,
                ...poll
            }
        }, options);
    }
}
const makeRichMediaEngine = (sock, options) => new RichMediaEngine(sock, options);
exports.makeRichMediaEngine = makeRichMediaEngine;
