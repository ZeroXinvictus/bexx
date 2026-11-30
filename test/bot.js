"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const readline = require("readline");
const pino = require("pino");
const bexx = require("@fidzzcodex/bexx");

const {
 makeWASocket,
 makeBexxVoIP,
 makeCacheableSignalKeyStore,
 useMultiFileAuthState,
 Browsers,
 DisconnectReason,
 AIRich,
 Carousel,
 Button,
 ButtonV2,
 ORich,
 generateTableContent,
 generateCodeBlockContent,
 generateLatexContent,
 generateListContent,
 buildBotRichResponse,
 replayPlanning,
 tokenizeCode,
 toUnified,
 getBanDetails,
 validateUsername,
 displayUsername,
 downloadMediaMessage,
 extractMessageContent,
 getContentType,
 getDevice,
 generateMessageID,
 jidEncode,
 jidDecode,
 isJidGroup,
 isJidBroadcast,
 isJidNewsletter,
 isLidUser,
 isPnUser,
 delay,
} = bexx;

const PREFIX = process.env.BOT_PREFIX ?? ".";
const OWNERS = (process.env.OWNER_NUMBER ?? "")
 .split(",")
 .map((value) => value.replace(/\D/g, ""))
 .filter(Boolean);
const AUTH_DIR = path.join(__dirname, "auth");
const SCHED_FILE = path.join(__dirname, ".bexx-scheduler.json");
const MAX_ATTEMPTS = 8;
const MAX_REPLY_LENGTH = 3500;
const SERVER = "s.whatsapp.net";
const STARTED_AT = Date.now();

const logger = pino({ level: "silent" });

const log = (message, extra) => {
 const line = extra ? `${message} ${JSON.stringify(extra)}` : message;
 process.stderr.write(`${line}\n`);
};

const config = {
 logger,
 printQRInTerminal: false,
 markOnlineOnConnect: false,
 syncFullHistory: false,
 generateHighQualityLinkPreview: true,
 queue: { concurrency: 4, ratePerSecond: 5, maxRetries: 5 },
 messages: { max: 5000, dedup: true },
 media: {},
 schedule: { file: SCHED_FILE },
 stability: { heartbeatIntervalMs: 30000, maxRetries: 8 },
};

const sockRef = { current: null };
const session = { attempts: 0 };

const formatCode = (code) => code.match(/.{1,4}/g)?.join("-") ?? code;
const digitsOf = (value) => String(value ?? "").replace(/\D/g, "");
const toJid = (value) => (String(value).includes("@") ? value : jidEncode(digitsOf(value), SERVER));
const clip = (value, limit = MAX_REPLY_LENGTH) => (value.length > limit ? `${value.slice(0, limit)}...` : value);
const pretty = (value) => clip(JSON.stringify(value, (_, item) => (typeof item === "bigint" ? item.toString() : item), 2) ?? "undefined");
const splitBar = (value) => value.split("|").map((part) => part.trim()).filter(Boolean);

const formatDuration = (ms) => {
 const total = Math.floor(ms / 1000);
 const days = Math.floor(total / 86400);
 const hours = Math.floor((total % 86400) / 3600);
 const minutes = Math.floor((total % 3600) / 60);
 const seconds = total % 60;
 return `${days}d ${hours}h ${minutes}m ${seconds}s`;
};

const readText = (message) => {
 const content = extractMessageContent(message) ?? message ?? {};
 return (
 content.conversation ??
 content.extendedTextMessage?.text ??
 content.imageMessage?.caption ??
 content.videoMessage?.caption ??
 content.documentMessage?.caption ??
 ""
 );
};

const getQuoted = (msg) => {
 const content = extractMessageContent(msg.message);
 if (!content) return null;
 const info = content[getContentType(content)]?.contextInfo;
 if (!info?.quotedMessage) return null;
 return {
 key: {
  remoteJid: msg.key.remoteJid,
  id: info.stanzaId,
  participant: info.participant,
  fromMe: false,
 },
 message: info.quotedMessage,
 };
};

const MEDIA_BUILDERS = {
 image: (url, caption) => ({ image: { url }, caption }),
 video: (url, caption) => ({ video: { url }, caption }),
 gif: (url, caption) => ({ video: { url }, caption, gifPlayback: true }),
 audio: (url) => ({ audio: { url }, mimetype: "audio/mp4", ptt: false }),
 voice: (url) => ({ audio: { url }, mimetype: "audio/mp4", ptt: true }),
 document: (url, caption) => ({
  document: { url },
  fileName: path.basename(url.split("?")[0]) || "file",
  caption,
 }),
 sticker: (url) => ({ sticker: { url } }),
};

const REVEAL_KEYS = { imageMessage: "image", videoMessage: "video", audioMessage: "audio" };

const catalog = [];
const registry = new Map();

const define = (spec) => {
 catalog.push(spec);
 [spec.name, ...(spec.aliases ?? [])].forEach((name) => registry.set(name, spec));
};

define({
 name: "menu",
 aliases: ["help", "start"],
 category: "Inti",
 desc: "Tampilkan daftar fitur",
 run: async ({ reply }) => {
  const groups = new Map();
  for (const spec of catalog) {
   if (!groups.has(spec.category)) groups.set(spec.category, []);
   groups.get(spec.category).push(spec);
  }
  const sections = [...groups].map(([category, items]) => {
   const lines = items.map((spec) => `${PREFIX}${spec.name}${spec.usage ? ` ${spec.usage}` : ""} - ${spec.desc}`);
   return `*${category}*\n${lines.join("\n")}`;
  });
  await reply(`*BEXX BOT*\nPrefix: ${PREFIX}\n\n${sections.join("\n\n")}`);
 },
});

define({
 name: "ping",
 category: "Inti",
 desc: "Uji antrean pengiriman",
 run: async ({ sock, jid, reply }) => {
  const started = Date.now();
  await sock.queue.send(jid, { text: "pong (via sock.queue)" }, { msgId: `ping-${started}` });
  await reply(`Dikirim lewat sock.queue dalam ${Date.now() - started} ms\n${pretty(sock.queue.metrics())}`);
 },
});

define({
 name: "uptime",
 category: "Inti",
 desc: "Lama bot berjalan",
 run: async ({ reply }) => reply(`Aktif selama ${formatDuration(Date.now() - STARTED_AT)}`),
});

define({
 name: "me",
 category: "Inti",
 desc: "Info akun bot",
 run: async ({ sock, reply }) => reply(pretty({ user: sock.user, prefix: PREFIX, owners: OWNERS.length })),
});

define({
 name: "metrics",
 category: "Engine",
 desc: "Metrik semua engine",
 run: async ({ sock, reply }) =>
  reply(
   pretty({
    queue: sock.queue.metrics(),
    messages: sock.messages.metrics(),
    scheduleSize: sock.schedule.size,
    stability: sock.stability.health(),
   })
  ),
});

define({
 name: "stability",
 category: "Engine",
 desc: "Kesehatan koneksi",
 run: async ({ sock, reply }) => {
  const health = sock.stability.health();
  await reply(
   `up=${health.up}\nretries=${health.retries}/${health.maxRetries}\nlastError=${health.lastError}\nuptimeMs=${health.uptimeMs}`
  );
 },
});

define({
 name: "cache",
 category: "Engine",
 desc: "Uji cache dan deduplikasi pesan",
 run: async ({ sock, reply }) => {
  sock.messages.set("cache-test", { v: "stored" });
  const stored = sock.messages.get("cache-test");
  const firstDuplicate = sock.messages.isDuplicate("cache-test");
  sock.messages.set("cache-test", { v: "stored" });
  const secondDuplicate = sock.messages.isDuplicate("cache-test");
  await reply(
   `stored=${JSON.stringify(stored)}\ndedup=${firstDuplicate}->${secondDuplicate}\nsize=${sock.messages.size()}`
  );
 },
});

define({
 name: "schedule",
 aliases: ["remind"],
 category: "Engine",
 usage: "<detik> <teks>",
 desc: "Kirim pesan terjadwal yang tersimpan di disk",
 run: async ({ sock, jid, args, reply }) => {
  const seconds = Number(args[0]);
  const text = args.slice(1).join(" ");
  if (!Number.isFinite(seconds) || seconds <= 0 || !text) {
   return reply(`Format: ${PREFIX}schedule <detik> <teks>`);
  }
  const job = sock.schedule.add(jid, { text }, { dueAt: Date.now() + seconds * 1000 });
  await reply(`Job ${job.id} akan terkirim dalam ${seconds} detik (total antrean ${sock.schedule.size})`);
 },
});

define({
 name: "broadcast",
 aliases: ["bc"],
 category: "Engine",
 usage: "<teks>",
 desc: "Siarkan pesan ke semua grup lewat queue",
 owner: true,
 run: async ({ sock, rest, reply }) => {
  if (!rest) return reply(`Format: ${PREFIX}broadcast <teks>`);
  const groups = Object.keys(await sock.groupFetchAllParticipating());
  await Promise.all(
   groups.map((id) => sock.queue.send(id, { text: rest }, { msgId: `bc-${Date.now()}-${id}` }))
  );
  await reply(`Siaran masuk antrean untuk ${groups.length} grup`);
 },
});

define({
 name: "mediaengine",
 category: "Engine",
 desc: "Uji sock.media dengan deteksi MIME otomatis",
 run: async ({ sock, jid, reply }) => {
  const file = path.join(os.tmpdir(), `bexx-${Date.now()}.png`);
  fs.writeFileSync(
   file,
   Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
   )
  );
  try {
   await sock.media.send(jid, file, { caption: "bexx media engine" });
   await reply("sock.media mengirim gambar uji dengan MIME terdeteksi otomatis");
  } finally {
   fs.rmSync(file, { force: true });
  }
 },
});

define({
 name: "say",
 category: "Kirim",
 usage: "<teks>",
 desc: "Kirim teks biasa",
 run: async ({ sock, jid, rest, reply }) => {
  if (!rest) return reply(`Format: ${PREFIX}say <teks>`);
  await sock.sendMessage(jid, { text: rest });
 },
});

define({
 name: "mention",
 category: "Kirim",
 desc: "Sebut pengirim perintah",
 run: async ({ sock, jid, sender, senderUser, msg }) =>
  sock.sendMessage(jid, { text: `Halo @${senderUser}`, mentions: [sender] }, { quoted: msg }),
});

define({
 name: "tagall",
 category: "Grup",
 desc: "Sebut semua anggota grup",
 group: true,
 run: async ({ sock, jid, rest, msg }) => {
  const meta = await sock.groupMetadata(jid);
  const ids = meta.participants.map((participant) => participant.id);
  const lines = ids.map((id) => `@${jidDecode(id)?.user}`);
  await sock.sendMessage(jid, { text: `${rest || "Perhatian semua"}\n\n${lines.join("\n")}`, mentions: ids }, { quoted: msg });
 },
});

define({
 name: "hidetag",
 category: "Grup",
 usage: "<teks>",
 desc: "Sebut semua anggota tanpa menampilkan daftar",
 group: true,
 run: async ({ sock, jid, rest, reply }) => {
  if (!rest) return reply(`Format: ${PREFIX}hidetag <teks>`);
  const meta = await sock.groupMetadata(jid);
  await sock.sendMessage(jid, { text: rest, mentions: meta.participants.map((participant) => participant.id) });
 },
});

define({
 name: "groupinfo",
 category: "Grup",
 desc: "Info grup saat ini",
 group: true,
 run: async ({ sock, jid, reply }) => {
  const meta = await sock.groupMetadata(jid);
  await reply(
   pretty({
    id: meta.id,
    subject: meta.subject,
    owner: meta.owner,
    members: meta.participants.length,
    created: meta.creation ? new Date(meta.creation * 1000).toISOString() : null,
    desc: meta.desc ?? null,
   })
  );
 },
});

define({
 name: "admins",
 category: "Grup",
 desc: "Daftar admin grup",
 group: true,
 run: async ({ sock, jid, msg }) => {
  const meta = await sock.groupMetadata(jid);
  const admins = meta.participants.filter((participant) => participant.admin).map((participant) => participant.id);
  const lines = admins.map((id) => `@${jidDecode(id)?.user}`);
  await sock.sendMessage(jid, { text: `Admin grup:\n${lines.join("\n")}`, mentions: admins }, { quoted: msg });
 },
});

define({
 name: "location",
 aliases: ["loc"],
 category: "Kirim",
 usage: "<lat> <lon> [nama]",
 desc: "Kirim lokasi",
 run: async ({ sock, jid, args, reply }) => {
  const latitude = Number(args[0]);
  const longitude = Number(args[1]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
   return reply(`Format: ${PREFIX}location <lat> <lon> [nama]`);
  }
  await sock.sendMessage(jid, {
   location: { degreesLatitude: latitude, degreesLongitude: longitude },
   name: args.slice(2).join(" ") || "Lokasi",
  });
 },
});

define({
 name: "contact",
 category: "Kirim",
 usage: "<nomor> <nama>",
 desc: "Kirim kontak vCard",
 run: async ({ sock, jid, args, reply }) => {
  const number = digitsOf(args[0]);
  const name = args.slice(1).join(" ");
  if (!number || !name) return reply(`Format: ${PREFIX}contact <nomor> <nama>`);
  const vcard = `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL;type=CELL;waid=${number}:+${number}\nEND:VCARD`;
  await sock.sendMessage(jid, { contacts: { displayName: name, contacts: [{ vcard }] } });
 },
});

define({
 name: "react",
 category: "Kirim",
 usage: "[emoji]",
 desc: "Beri reaksi ke pesan yang dibalas",
 run: async ({ sock, jid, args, quoted, msg }) => {
  await sock.sendMessage(jid, { react: { text: args[0] ?? "\u{1F49A}", key: quoted?.key ?? msg.key } });
 },
});

define({
 name: "poll",
 category: "Kirim",
 usage: "<judul>|<opsi1>|<opsi2>",
 desc: "Buat polling",
 run: async ({ sock, jid, rest, reply }) => {
  const [name, ...values] = splitBar(rest);
  if (!name || values.length < 2) return reply(`Format: ${PREFIX}poll <judul>|<opsi1>|<opsi2>`);
  await sock.sendMessage(jid, { poll: { name, values, selectableCount: 1 } });
 },
});

define({
 name: "forward",
 aliases: ["fwd"],
 category: "Kirim",
 usage: "[nomor]",
 desc: "Teruskan pesan yang dibalas",
 run: async ({ sock, jid, args, quoted, reply }) => {
  if (!quoted) return reply("Balas pesan yang ingin diteruskan");
  const target = args[0] ? toJid(args[0]) : jid;
  await sock.sendMessage(target, { forward: quoted });
 },
});

define({
 name: "media",
 category: "Kirim",
 usage: "<image|video|gif|audio|voice|document|sticker> <url> [caption]",
 desc: "Kirim media dari URL",
 run: async ({ sock, jid, args, reply }) => {
  const [kind, url, ...caption] = args;
  const build = MEDIA_BUILDERS[kind?.toLowerCase()];
  if (!build || !url) {
   return reply(`Format: ${PREFIX}media <${Object.keys(MEDIA_BUILDERS).join("|")}> <url> [caption]`);
  }
  await sock.sendMessage(jid, build(url, caption.join(" ") || undefined));
 },
});

define({
 name: "viewonce",
 aliases: ["vo"],
 category: "Kirim",
 usage: "<url> [caption]",
 desc: "Kirim gambar sekali lihat",
 run: async ({ sock, jid, args, reply }) => {
  if (!args[0]) return reply(`Format: ${PREFIX}viewonce <url> [caption]`);
  await sock.sendMessage(jid, { image: { url: args[0] }, caption: args.slice(1).join(" ") || undefined, viewOnce: true });
 },
});

define({
 name: "reveal",
 aliases: ["rvo"],
 category: "Kirim",
 desc: "Buka media sekali lihat yang dibalas lalu kirim ulang",
 run: async ({ sock, jid, quoted, msg, reply }) => {
  if (!quoted) return reply("Balas pesan sekali lihat");
  const inner = extractMessageContent(quoted.message);
  const type = inner ? getContentType(inner) : null;
  const key = REVEAL_KEYS[type];
  if (!key) return reply("Pesan yang dibalas bukan gambar, video, atau audio");
  const buffer = await downloadMediaMessage(quoted, "buffer", {}, { logger, reuploadRequest: sock.updateMediaMessage });
  const caption = inner[type].caption;
  await sock.sendMessage(jid, { [key]: buffer, ...(caption ? { caption } : {}) }, { quoted: msg });
 },
});

define({
 name: "status",
 category: "Kirim",
 usage: "<teks>",
 desc: "Unggah status teks",
 owner: true,
 run: async ({ sock, sender, rest, reply }) => {
  if (!rest) return reply(`Format: ${PREFIX}status <teks>`);
  await sock.sendMessage("status@broadcast", { text: rest }, { statusJidList: [sender] });
  await reply("Status terkirim");
 },
});

define({
 name: "airich",
 category: "Builder",
 usage: "<teks>",
 desc: "Pesan AI Rich dengan teks, tabel, dan kode",
 run: async ({ sock, jid, rest, reply }) => {
  if (!rest) return reply(`Format: ${PREFIX}airich <teks>`);
  const rich = new AIRich(sock);
  rich
   .addText(rest)
   .addTable("Status Bot", ["Metrik", "Nilai"], [
    ["Uptime", formatDuration(Date.now() - STARTED_AT)],
    ["Terkirim", String(sock.queue.metrics().sent)],
    ["Cache", String(sock.messages.size())],
   ])
   .addCode(pretty(sock.queue.metrics()), "json");
  await rich.send(jid);
 },
});

define({
 name: "carousel",
 category: "Builder",
 usage: "<url1> <url2> ...",
 desc: "Carousel dari beberapa URL gambar",
 run: async ({ sock, jid, args, reply }) => {
  if (args.length < 2) return reply(`Format: ${PREFIX}carousel <url1> <url2> ...`);
  const carousel = new Carousel(sock);
  args.forEach((imageUrl, index) => carousel.addCard({ imageUrl, bodyText: `Kartu ${index + 1}` }));
  await carousel.send(jid);
 },
});

const defineButton = (name, Builder, desc) =>
 define({
  name,
  category: "Builder",
  usage: "<teks>|<label>=<url>|<label>=<url>",
  desc,
  run: async ({ sock, jid, rest, reply }) => {
   const [text, ...pairs] = splitBar(rest);
   const buttons = pairs.map((pair) => {
    const index = pair.indexOf("=");
    return index > 0 ? [pair.slice(0, index).trim(), pair.slice(index + 1).trim()] : null;
   });
   if (!text || !buttons.length || buttons.includes(null)) {
    return reply(`Format: ${PREFIX}${name} <teks>|<label>=<url>|<label>=<url>`);
   }
   const builder = new Builder(sock);
   builder.setText(text);
   buttons.forEach(([label, url]) => builder.addButton(label, url));
   await builder.send(jid);
  },
 });

defineButton("button", Button, "Pesan dengan tombol tautan");
defineButton("buttonv2", ButtonV2, "Pesan tombol versi 2");

define({
 name: "orich",
 category: "Builder",
 usage: "<teks>",
 desc: "Pesan ORich",
 run: async ({ sock, jid, rest, reply }) => {
  if (!rest) return reply(`Format: ${PREFIX}orich <teks>`);
  const rich = new ORich(sock);
  rich.addText(rest);
  await rich.send(jid);
 },
});

define({
 name: "table",
 category: "Builder",
 usage: "<judul>|<kolom1,kolom2>|<a,b;c,d>",
 desc: "Pesan tabel",
 run: async ({ sock, jid, rest, reply }) => {
  const [title, header, body] = splitBar(rest);
  if (!title || !header || !body) return reply(`Format: ${PREFIX}table <judul>|<kolom1,kolom2>|<a,b;c,d>`);
  const columns = header.split(",").map((value) => value.trim());
  const rows = body.split(";").map((row) => row.split(",").map((value) => value.trim()));
  await sock.sendMessage(jid, generateTableContent(title, columns, rows));
 },
});

define({
 name: "code",
 category: "Builder",
 usage: "<bahasa>|<kode>",
 desc: "Pesan blok kode",
 run: async ({ sock, jid, rest, reply }) => {
  const index = rest.indexOf("|");
  if (index < 1) return reply(`Format: ${PREFIX}code <bahasa>|<kode>`);
  const language = rest.slice(0, index).trim();
  const source = rest.slice(index + 1).trim();
  await sock.sendMessage(jid, generateCodeBlockContent(source, undefined, { language }));
 },
});

define({
 name: "latex",
 category: "Builder",
 usage: "<rumus>",
 desc: "Pesan rumus LaTeX",
 run: async ({ sock, jid, rest, reply }) => {
  if (!rest) return reply(`Format: ${PREFIX}latex <rumus>`);
  await sock.sendMessage(jid, generateLatexContent(rest));
 },
});

define({
 name: "list",
 category: "Builder",
 usage: "<judul>|<item1>|<item2>",
 desc: "Pesan daftar pilihan",
 run: async ({ sock, jid, rest, reply }) => {
  const [title, ...items] = splitBar(rest);
  if (!title || !items.length) return reply(`Format: ${PREFIX}list <judul>|<item1>|<item2>`);
  await sock.sendMessage(jid, generateListContent(title, items));
 },
});

define({
 name: "plan",
 category: "Builder",
 usage: "<langkah1>|<langkah2>",
 desc: "Putar ulang animasi perencanaan agen",
 run: async ({ sock, jid, rest, reply }) => {
  const titles = splitBar(rest);
  if (!titles.length) return reply(`Format: ${PREFIX}plan <langkah1>|<langkah2>`);
  await replayPlanning(
   sock,
   jid,
   titles.map((title) => ({ title, status: 0 })),
   { text: "Selesai." }
  );
 },
});

define({
 name: "rich",
 category: "Builder",
 usage: "<teks>",
 desc: "Pesan bot kaya fitur dengan indikator progres",
 run: async ({ sock, jid, rest, reply }) => {
  if (!rest) return reply(`Format: ${PREFIX}rich <teks>`);
  await sock.sendMessage(
   jid,
   buildBotRichResponse({ text: rest, capabilities: ["PROGRESS_INDICATOR", "AGENTIC_PLANNING"] })
  );
 },
});

define({
 name: "highlight",
 category: "Builder",
 usage: "<bahasa> <kode>",
 desc: "Tokenisasi kode untuk penyorotan sintaks",
 run: async ({ args, reply }) => {
  const [language, ...code] = args;
  if (!language || !code.length) return reply(`Format: ${PREFIX}highlight <bahasa> <kode>`);
  await reply(pretty(toUnified(tokenizeCode(code.join(" "), language))));
 },
});

define({
 name: "jidinfo",
 category: "Utilitas",
 usage: "[nomor|jid]",
 desc: "Analisis JID",
 run: async ({ args, sender, reply }) => {
  const jid = args[0] ? toJid(args[0]) : sender;
  await reply(
   pretty({
    jid,
    decoded: jidDecode(jid),
    group: isJidGroup(jid),
    broadcast: isJidBroadcast(jid),
    newsletter: isJidNewsletter(jid),
    lid: isLidUser(jid),
    phoneNumber: isPnUser(jid),
   })
  );
 },
});

define({
 name: "hash",
 category: "Utilitas",
 usage: "<teks>",
 desc: "Hitung SHA-256 dan MD5",
 run: async ({ rest, reply }) => {
  if (!rest) return reply(`Format: ${PREFIX}hash <teks>`);
  await reply(
   `sha256: ${crypto.createHash("sha256").update(rest).digest("hex")}\nmd5: ${crypto
    .createHash("md5")
    .update(rest)
    .digest("hex")}`
  );
 },
});

define({
 name: "msgid",
 category: "Utilitas",
 desc: "Buat ID pesan baru",
 run: async ({ reply }) => reply(generateMessageID()),
});

define({
 name: "device",
 category: "Utilitas",
 desc: "Deteksi perangkat pengirim pesan yang dibalas",
 run: async ({ quoted, msg, reply }) => reply(`Perangkat: ${getDevice((quoted?.key ?? msg.key).id)}`),
});

define({
 name: "username",
 category: "Utilitas",
 usage: "<nama>",
 desc: "Validasi dan format username WhatsApp",
 run: async ({ args, reply }) => {
  if (!args[0]) return reply(`Format: ${PREFIX}username <nama>`);
  await reply(pretty({ valid: validateUsername(args[0]), display: displayUsername(args[0]) }));
 },
});

define({
 name: "bancheck",
 category: "Utilitas",
 usage: "<token>",
 desc: "Cek status banding dengan token",
 owner: true,
 run: async ({ args, reply }) => {
  if (!args[0]) return reply(`Format: ${PREFIX}bancheck <token>`);
  await reply(pretty(await getBanDetails(args[0])));
 },
});

define({
 name: "voip",
 category: "Lanjutan",
 usage: "[nomor]",
 desc: "Klien VoIP dua arah, panggil nomor bila diberikan",
 owner: true,
 run: async ({ sock, args, reply }) => {
  const voip = await makeBexxVoIP(sock, { debug: false });
  voip.on("callstate", ({ state, name }) => log("voip.callstate", { state, name }));
  if (!args[0]) return reply(`Klien VoIP siap. Kirim ${PREFIX}voip <nomor> untuk menelepon`);
  await voip.call(jidEncode(digitsOf(args[0]), SERVER));
  await reply(`Memanggil ${digitsOf(args[0])}`);
 },
});

define({
 name: "pair",
 category: "Lanjutan",
 desc: "Minta kode pairing baru",
 owner: true,
 run: async ({ sock, reply }) => reply(`Kode pairing: ${formatCode(await sock.requestPairingCode())}`),
});

const buildContext = (sock, msg, text, args) => {
 const jid = msg.key.remoteJid;
 const sender = msg.key.fromMe ? sock.user.id : msg.key.participant ?? jid;
 const senderUser = jidDecode(sender)?.user ?? digitsOf(sender);
 return {
  sock,
  msg,
  jid,
  sender,
  senderUser,
  text,
  args,
  rest: args.join(" "),
  quoted: getQuoted(msg),
  isGroup: isJidGroup(jid),
  isOwner: Boolean(msg.key.fromMe) || OWNERS.includes(senderUser),
  reply: (content, options = {}) =>
   sock.sendMessage(jid, typeof content === "string" ? { text: content } : content, { quoted: msg, ...options }),
 };
};

const dispatch = async (sock, msg) => {
 const jid = msg.key.remoteJid;
 if (!jid || jid === "status@broadcast" || isJidNewsletter(jid)) return;
 const text = readText(msg.message).trim();
 if (!text) return;
 const prefixed = text.startsWith(PREFIX);
 if (msg.key.fromMe && !prefixed) return;
 const isGroup = isJidGroup(jid);
 if (isGroup && !prefixed) return;
 const [name = "", ...args] = (prefixed ? text.slice(PREFIX.length) : text).trim().split(/\s+/);
 const ctx = buildContext(sock, msg, text, args);
 const spec = registry.get(name.toLowerCase());
 if (!spec) {
  await ctx.reply(`Perintah tidak dikenal. Ketik ${PREFIX}menu untuk daftar fitur`);
  return;
 }
 if (spec.owner && !ctx.isOwner) return ctx.reply("Perintah ini khusus owner");
 if (spec.group && !ctx.isGroup) return ctx.reply("Perintah ini hanya bisa dipakai di grup");
 await sock.sendPresenceUpdate("composing", jid).catch(() => {});
 await delay(400);
 try {
  await spec.run(ctx);
 } catch (err) {
  await ctx.reply(`Gagal menjalankan ${spec.name}: ${err.message}`);
 } finally {
  await sock.sendPresenceUpdate("paused", jid).catch(() => {});
 }
};

const runBootSelfChecks = (sock) => {
 log("ENGINES", {
  queue: sock.queue.metrics().sent >= 0,
  cache: sock.messages.size() >= 0,
  schedule: sock.schedule.size >= 0,
  stability: sock.stability.health().up,
  media: true,
 });
 log("READY", { commands: catalog.length, prefix: PREFIX });
};

const handleClose = (error, number) => {
 const code = error?.output?.statusCode;
 const isRegistered = sockRef.current?.authState?.creds?.registered ?? false;

 if (code === DisconnectReason.loggedOut) {
  log("LOGGED OUT", { hint: "sesi dihapus, jalankan ulang untuk pairing" });
  fs.rmSync(AUTH_DIR, { recursive: true, force: true });
  process.exit(0);
 }

 if (code === DisconnectReason.connectionReplaced) {
  log("REPLACED", { hint: "koneksi digantikan perangkat lain" });
  process.exit(0);
 }

 if (code === 408) {
  log("BAN DETECTED (408)", { reason: error?.message });
  process.exit(0);
 }

 if (code === DisconnectReason.connectionClosed && !isRegistered) {
  log("PAIRING NOT COMPLETE (428)", {
   hint: "input pairing code di HP. Library v0.0.6+ pakai keep-alive 10s jadi waktu lebih panjang.",
  });
  process.exit(0);
 }

 session.attempts += 1;
 if (session.attempts > MAX_ATTEMPTS) {
  log("GIVING UP", { attempts: session.attempts, hint: "hapus folder auth/ dan jalankan ulang" });
  process.exit(1);
 }

 const wait = Math.min(30000, 2000 * session.attempts);
 log("RECONNECTING", { code: code ?? "none", attempt: session.attempts, inMs: wait });
 setTimeout(() => {
  connect(number).catch((err) => log("RECONNECT FAILED", { err: err.message }));
 }, wait);
};

const renderQr = async (qrData) => {
 const qrFile = path.join(__dirname, "qr.png");
 try {
  const qrcode = require("qrcode");
  await qrcode.toFile(qrFile, qrData, { width: 256, margin: 2 });
  log("QR SAVED", { file: qrFile, hint: "scan dengan WhatsApp -> Linked Devices -> Link a Device" });
 } catch (e) {
  log("QR FILE FAILED", { err: e.message, hint: "scan QR via terminal atau render sendiri" });
  console.log("\n=== QR DATA (scan via browser) ===");
  console.log(qrData);
  console.log("==============================\n");
 }
};

const bindEvents = (sock, saveCreds, number) => {
 sock.ev.on("creds.update", saveCreds);

 sock.ev.on("pairing.success", ({ method, me, registered }) => {
  log("PAIRING OK", { method, me: me?.id, registered });
 });

 sock.ev.on("connection.update", ({ connection, qr, isNewLogin, lastDisconnect }) => {
  if (isNewLogin) log("paired (new login), socket restarting");
  if (qr) {
   log("QR AVAILABLE", { hint: "scan QR untuk pairing" });
   renderQr(qr);
  }
  if (connection === "open") {
   session.attempts = 0;
   log("OPEN", { me: sock.user?.id ?? "(unknown)" });
   runBootSelfChecks(sock);
  }
  if (connection === "close") {
   handleClose(lastDisconnect?.error, number);
  }
 });

 sock.ev.on("messages.upsert", ({ messages, type }) => {
  if (type !== "notify") return;
  for (const msg of messages) {
   if (msg._bexxDuplicate || !msg.message) continue;
   if (msg.key.id) sock.messages?.set(msg.key.id, { message: msg.message, key: msg.key });
   dispatch(sock, msg).catch((err) => log("DISPATCH FAILED", { err: err.message }));
  }
 });
};

const requestPairing = (sock, number) => {
 if (sock.authState.creds.registered || !number) return;
 sock
 .waitForSocketOpen()
 .then(() => sock.requestPairingCode(digitsOf(number)))
 .then((code) => {
  log("PAIRING CODE", {
   code: formatCode(code),
   raw: code,
   hint: "WhatsApp -> Linked Devices -> Link a Device -> Use pairing code",
  });
 })
 .catch((err) => log("PAIRING CODE FAILED", { err: err.message, hint: "coba scan QR instead" }));
};

const connect = async (number) => {
 const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
 const sock = makeWASocket({
  ...config,
  browser: Browsers.ubuntu("Chrome"),
  getMessage: async (key) => sockRef.current?.messages?.get(key.id) ?? undefined,
  auth: {
   creds: state.creds,
   keys: makeCacheableSignalKeyStore(state.keys, logger),
  },
 });
 sockRef.current = sock;
 bindEvents(sock, saveCreds, number);
 sock.registerSocketEndHandler((error) => {
  if (error?.output?.statusCode === 408) log("BAN DETECTED (408)", { reason: error?.message });
 });
 requestPairing(sock, number);
};

const readStdinLines = () =>
 new Promise((resolve) => {
  let data = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
   data += chunk;
  });
  process.stdin.on("end", () => resolve(data.split("\n").map((line) => line.trim()).filter(Boolean)));
 });

const askNumber = () =>
 new Promise((resolve) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question("Nomor WhatsApp (angka saja tanpa +, contoh 628123456789): ", (answer) => {
   rl.close();
   resolve(digitsOf(answer));
  });
 });

const resolveNumber = async () => {
 if (fs.existsSync(path.join(AUTH_DIR, "creds.json"))) return "";
 if (process.env.WA_NUMBER) return digitsOf(process.env.WA_NUMBER);
 if (!process.stdin.isTTY) return digitsOf((await readStdinLines())[0]);
 return askNumber();
};

const main = async () => {
 const number = await resolveNumber();
 log("NUMBER", { number: number || "(saved session)" });
 await connect(number);
};

main().catch((err) => {
 log("FAILED", { err: err.message ?? String(err) });
 process.exit(1);
});
