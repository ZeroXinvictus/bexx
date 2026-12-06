"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("crypto");
const node_fs_1 = require("fs");
const node_child_process_1 = require("child_process");
const parseWebp = (b) => {
  if (b.length < 30 || b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP")
    throw new Error("sticker harus berupa WebP");
  const c = b.toString("ascii", 12, 16);
  if (c === "VP8 ")
    return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, isAnimated: false };
  if (c === "VP8L")
    return {
      width: 1 + (b[21] | ((b[22] & 0x3f) << 8)),
      height: 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)),
      isAnimated: false
    };
  if (c === "VP8X")
    return {
      width: 1 + b.readUIntLE(24, 3),
      height: 1 + b.readUIntLE(27, 3),
      isAnimated: (b[20] & 2) !== 0
    };
  throw new Error("WebP chunk tidak didukung: " + c);
};
const toOpus = (input) => new Promise((resolve, reject) => {
  const ffmpeg = "ffmpeg";
  try {
    node_child_process_1.spawnSync(ffmpeg, ["-version"]);
  }
  catch {
    return resolve({ buf: input, mimetype: "audio/ogg; codecs=opus", seconds: undefined, asIs: true });
  }
  const p = node_child_process_1.spawn(ffmpeg, [
    "-v", "info",
    "-i", "pipe:0",
    "-vn",
    "-map_metadata", "-1",
    "-c:a", "libopus", "-b:a", "64k", "-ar", "48000", "-ac", "1",
    "-f", "ogg",
    "pipe:1"
  ]);
  const out = [];
  let err = "";
  p.stdout.on("data", d => out.push(d));
  p.stderr.on("data", d => err += d);
  p.on("error", reject);
  p.on("close", (code) => {
    if (code !== 0)
      return reject(new Error("ffmpeg gagal: " + err.slice(-300)));
    const t = [...err.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].pop();
    resolve({
      buf: Buffer.concat(out),
      mimetype: "audio/ogg; codecs=opus",
      seconds: t ? Math.round(Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3])) : undefined
    });
  });
  p.stdin.on("error", () => { });
  p.stdin.end(input);
});
class AudioStickerEngine {
  constructor(sock, options = {}) {
    this._sock = sock;
    this._options = options;
  }
  async _toBuffer(source, fallbackMime) {
    const { resolveSource } = this._sock.media ? { resolveSource: this._sock.media.resolveSource.bind(this._sock.media) } : {};
    const resolved = resolveSource
      ? await resolveSource(source)
      : { data: source, mimetype: fallbackMime, filename: "media" };
    if (resolved.data)
      return { buf: Buffer.isBuffer(resolved.data) ? resolved.data : Buffer.from(resolved.data), mime: resolved.mimetype };
    if (resolved.url) {
      const data = await node_fs_1.promises.readFile(resolved.url);
      return { buf: data, mime: resolved.mimetype };
    }
    if (resolved.stream) {
      const chunks = [];
      for await (const c of resolved.stream)
        chunks.push(c);
      return { buf: Buffer.concat(chunks), mime: resolved.mimetype };
    }
    throw new Error("audio sticker: sumber tidak bisa dibaca (butuh Buffer / file / stream / URL)");
  }
  _toOpus(buf) {
    return toOpus(buf);
  }
  async _upload(buf, mime, forceType) {
    const { prepareWAMessageMedia } = require("../Utils/messages.js");
    const type = forceType || (mime === "image/webp" ? "sticker" : mime.startsWith("audio/") ? "audio" : mime.startsWith("video/") ? "video" : "document");
    const content = {};
    content[type] = { data: buf, mimetype: mime, ...(type === "audio" ? { ptt: true } : {}) };
    const opts = {
      upload: this._sock.waUploadToServer,
      logger: this._options.logger,
      mediaCache: this._options.mediaCache,
      options: this._options
    };
    const prepared = await prepareWAMessageMedia(content, opts);
    const msg = prepared[`${type}Message`];
    if (!msg)
      throw new Error("audio sticker: upload media gagal");
    return { proto: msg, type };
  }
  async send(jid, { sticker, audio }, opts = {}) {
    if (!sticker || !audio)
      throw new Error("audio sticker butuh { sticker, audio }");
    const stickerBuf = await this._toBuffer(sticker, "image/webp");
    const webpBuf = stickerBuf.buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      stickerBuf.buf.subarray(8, 12).toString("ascii") === "WEBP"
      ? stickerBuf.buf
      : stickerBuf.buf; 
    const dims = parseWebp(webpBuf);
    const audioBuf = await this._toBuffer(audio, "audio/ogg");
    const isVideoSource = audioBuf.mime.startsWith("video/");
    const opus = audioBuf.buf.subarray(0, 4).toString("ascii") === "OggS" && !isVideoSource
      ? { buf: audioBuf.buf, mimetype: "audio/ogg; codecs=opus", seconds: undefined, asIs: true }
      : await this._toOpus(audioBuf.buf);
    const seconds = opts.seconds ?? opus.seconds;
    const stickerU = await this._upload(webpBuf, "image/webp", "sticker");
    const audioU = await this._upload(opus.buf, opus.mimetype, "audio");
    if (!stickerU.proto?.directPath || !audioU.proto?.directPath)
      throw new Error("audio sticker: upload gagal (directPath tidak ada)");
const toU8 = (v) => {
if (!v) return null;
if (v instanceof Uint8Array) return v;
if (Buffer.isBuffer(v)) return new Uint8Array(v);
if (typeof v === "object" && Array.isArray(v.data)) return new Uint8Array(v.data);
return null;
};
const toNum = (v) => {
if (v == null) return undefined;
const n = Number(v);
return Number.isFinite(n) ? n : undefined;
};
const now = Math.floor(Date.now() / 1000);
const audioMsg = {
url: audioU.proto.url,
mimetype: opus.mimetype,
fileSha256: toU8(audioU.proto.fileSha256),
fileEncSha256: toU8(audioU.proto.fileEncSha256),
fileLength: toNum(audioU.proto.fileLength) ?? opus.buf.length,
mediaKey: toU8(audioU.proto.mediaKey),
directPath: audioU.proto.directPath,
mediaKeyTimestamp: toNum(audioU.proto.mediaKeyTimestamp) ?? now,
ptt: true,
...(seconds != null ? { seconds: toNum(seconds) ?? seconds } : {})
};
const stickerMsg = {
url: stickerU.proto.url,
fileSha256: toU8(stickerU.proto.fileSha256),
fileEncSha256: toU8(stickerU.proto.fileEncSha256),
mediaKey: toU8(stickerU.proto.mediaKey),
mimetype: "image/webp",
height: dims.height,
width: dims.width,
directPath: stickerU.proto.directPath,
fileLength: toNum(stickerU.proto.fileLength) ?? webpBuf.length,
mediaKeyTimestamp: toNum(stickerU.proto.mediaKeyTimestamp) ?? now,
isAnimated: opts.isAnimated ?? dims.isAnimated,
stickerSentTs: Date.now(),
audioMessage: audioMsg,
contextInfo: {
mediaDomainInfo: {
mediaKeyDomain: "MEDIA_KEY_DOMAIN_E2EE",
e2EeMediaKey: toU8(stickerU.proto.mediaKey)
},
experienceIds: [13001]
}
};
const { proto } = require("../../WAProto/index.cjs");
const protoMsg = proto.Message.fromObject({
stickerMessage: stickerMsg,
messageContextInfo: { messageSecret: new Uint8Array(node_crypto_1.randomBytes(32)) }
});
const originalSend = this._sock._originalSendMessage || this._sock.sendMessage;
this._sock._originalSendMessage = originalSend;
const result = await originalSend(jid, protoMsg, opts);
return { ok: true, size: opus.buf.length, seconds: seconds ?? null, key: result?.key };
}
}
const makeAudioStickerEngine = (sock, options) => new AudioStickerEngine(sock, options);
exports.makeAudioStickerEngine = makeAudioStickerEngine;
