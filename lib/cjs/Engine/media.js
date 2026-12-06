"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeMediaEngine = void 0;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const mime_1 = require("mime-types");
const isStickerMime = m => m === "image/webp";
const isImageMime = m => !!m && m.startsWith("image/");
const isVideoMime = m => !!m && m.startsWith("video/");
const isAudioMime = m => !!m && m.startsWith("audio/");
const safeClone = (obj) => {
    if (Buffer.isBuffer(obj))
        return Buffer.from(obj);
    if (obj instanceof Uint8Array)
        return new Uint8Array(obj);
    if (Array.isArray(obj))
        return obj.map(safeClone);
    if (obj && typeof obj === "object") {
        const out = {};
        for (const [k, v] of Object.entries(obj))
            out[k] = safeClone(v);
        return out;
    }
    return obj;
};
class MediaEngine {
    constructor(sock, options = {}) {
        this._sock = sock;
        this._options = options;
    }
    _mimeOf(nameOrMime) {
        if (nameOrMime && !nameOrMime.includes("/") && node_path_1.extname(nameOrMime) === "" && !/\.[a-z0-9]+$/i.test(nameOrMime))
            return nameOrMime;
        const mimeGuess = (0, mime_1.lookup)(nameOrMime);
        return mimeGuess || "application/octet-stream";
    }
    _route(mime, opts = {}) {
        if (opts.forceSticker || isStickerMime(mime))
            return "sticker";
        if (isImageMime(mime))
            return "image";
        if (isVideoMime(mime))
            return "video";
        if (isAudioMime(mime))
            return "audio";
        return "document";
    }
    async resolveSource(source) {
        const asMime = (v, fallback) => (v && v.includes("/") ? v : this._mimeOf(v || "")) || fallback;
        if (Buffer.isBuffer(source))
            return {
                stream: node_fs_1.createReadStream ? Buffer.from(source) : source,
                data: source,
                mimetype: asMime(source?.mimetype, "application/octet-stream"),
                filename: source?.filename || "media.bin",
                filesize: source.length
            };
        if (source?.buffer != null)
            return {
                data: source.buffer,
                mimetype: asMime(source.mimetype, this._mimeOf(source.filename || "")),
                filename: source.filename || "media.bin",
                filesize: source.buffer?.length
            };
        if (source?.url != null)
            return {
                url: source.url,
                mimetype: asMime(source.mimetype, this._mimeOf(source.filename || new URL(source.url).pathname, "application/octet-stream")),
                filename: source.filename || node_path_1.basename(new URL(source.url).pathname) || "media",
                filesize: source.filesize
            };
        if (source?.stream)
            return {
                stream: source.stream,
                mimetype: asMime(source.mimetype, this._mimeOf(source.filename || "", "application/octet-stream")),
                filename: source.filename || "media",
                filesize: source.filesize
            };
        if (typeof source === "string") {
            if (source.startsWith("data:") || /^https?:\/\//.test(source)) {
                return {
                    url: source,
                    mimetype: this._mimeOf(new URL(source).pathname, "application/octet-stream"),
                    filename: node_path_1.basename(new URL(source).pathname) || "media"
                };
            }
            const buf = node_fs_1.readFileSync(source);
            const filename = node_path_1.basename(source);
            return {
                data: buf,
                mimetype: this._mimeOf(filename),
                filename,
                filesize: buf.length
            };
        }
        throw new Error("unsupported media source");
    }
    async send(jid, source, options = {}) {
        const resolved = await this.resolveSource(source);
        const type = this._route(resolved.mimetype, options);
        const content = {};
        if (type === "sticker") {
            content.stickerMessage = {
                mediaPayload: resolved.data,
                fileName: resolved.filename,
                mimetype: "image/webp"
            };
        }
        else if (type === "image") {
            content.imageMessage = {
                mediaPayload: resolved.data,
                caption: options.caption || "",
                mimetype: resolved.mimetype,
                fileName: resolved.filename,
                fileLength: resolved.filesize
            };
        }
        else if (type === "video") {
            content.videoMessage = {
                mediaPayload: resolved.data,
                caption: options.caption || "",
                mimetype: resolved.mimetype,
                fileName: resolved.filename,
                fileLength: resolved.filesize
            };
        }
        else if (type === "audio") {
            content.audioMessage = {
                mediaPayload: resolved.data,
                mimetype: resolved.mimetype,
                fileName: resolved.filename,
                fileLength: resolved.filesize,
                ptt: options.ptt || false
            };
        }
        else {
            content.documentMessage = {
                mediaPayload: resolved.data,
                mimetype: resolved.mimetype,
                fileName: resolved.filename,
                fileLength: resolved.filesize
            };
        }
        return this._sock.sendMessage(jid, content, options);
    }
}
function makeMediaEngine(sock, options = {}) {
    return new MediaEngine(sock, options);
}
exports.makeMediaEngine = makeMediaEngine;
