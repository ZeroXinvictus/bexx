"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeRichEngine = makeRichEngine;
exports.generateRichMessage = generateRichMessage;
const { generateRichMessage: genRich } = require("../Utils/rich-message.js");
function makeRichEngine(_sock, _options) {
  const text = (value, opts = {}) => {
    const r = { text: value };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    if (Array.isArray(opts.inline_entities)) r.inline_entities = opts.inline_entities;
    return r;
  };
  const code = (body, opts = {}) => {
    const r = { code: { language: opts.language ?? "javascript", code: body } };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const image = (url, opts = {}) => {
    const r = { image: url };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const gallery = (urls, opts = {}) => {
    const r = { images: Array.isArray(urls) ? urls : [urls] };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const table = (headers, rows, opts = {}) => {
    const rr = Array.isArray(rows) ? rows : [rows];
    const r = { table: { title: opts.title ?? "", rows: [headers, ...rr.map(x => Array.isArray(x) ? x : [x])] } };
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const product = (p, opts = {}) => {
    const item = {
      title: p.title,
      brand: p.brand ?? "",
      price: p.price ?? "",
      sale_price: p.sale_price ?? p.salePrice ?? "",
      product_url: p.product_url ?? p.productUrl ?? "",
      image: p.image ?? "",
      icon: p.icon ?? p.image ?? ""
    };
    const r = { productSingle: item };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const products = (items, opts = {}) => {
    const arr = Array.isArray(items) ? items : [items];
    const r = {
      productMultiple: arr.map(p => ({
        title: p.title,
        brand: p.brand ?? "",
        price: p.price ?? "",
        sale_price: p.sale_price ?? p.salePrice ?? "",
        product_url: p.product_url ?? p.productUrl ?? "",
        image: p.image ?? "",
        icon: p.icon ?? p.image ?? ""
      }))
    };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const buttons = (items, opts = {}) => {
    const arr = Array.isArray(items) ? items : [items];
    const r = {
      footerActionV2: arr.map(a => ({
        cta_text: a.cta_text ?? a.label ?? a.text ?? "",
        cta_type: a.cta_type ?? a.type ?? "OPEN_URL",
        cta_url: a.cta_url ?? a.url ?? "",
        ...(a.cta_color || a.color ? { cta_color: a.cta_color ?? a.color } : {})
      }))
    };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const actions = buttons;
  const suggestions = (items, opts = {}) => {
    const r = { suggestions: Array.isArray(items) ? items : [items] };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const sources = (items, opts = {}) => {
    const r = { sources: Array.isArray(items) ? items : [items] };
    if (opts.title) r.title = opts.title;
    return r;
  };
  const video = (url, opts = {}) => {
    const r = { video: url };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const post = (items, opts = {}) => {
    const r = { post: Array.isArray(items) ? items : [items] };
    if (opts.title) r.title = opts.title;
    return r;
  };
  const reels = (items, opts = {}) => {
    const r = { reels: Array.isArray(items) ? items : [items] };
    if (opts.title) r.title = opts.title;
    return r;
  };
  const html = (payload, opts = {}) => {
    const r = { html: payload };
    if (opts.title) r.title = opts.title;
    if (opts.tip) r.tip = opts.tip;
    return r;
  };
  const imageV2 = (url, opts = {}) => {
    const spec = typeof url === "string" ? { url } : url;
    const r = { imgv2: { url: spec.url, mime_type: spec.mime ?? "image/jpeg", ...(spec.preview ? { preview_url: spec.preview } : {}), ...(spec.full ? { full_url: spec.full } : {}) } };
    if (opts.title) r.title = opts.title;
    return r;
  };
  const tip = (value) => ({ tip: value });
const latex = (items, opts = {}) => {
const arr = Array.isArray(items) ? items : [items];
const r = { latex: arr };
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
const map = (spec, opts = {}) => {
const r = { map: typeof spec === 'string' ? { center: spec } : spec };
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
const dynamic = (spec, opts = {}) => {
const r = { dynamic: Array.isArray(spec) ? spec : [spec] };
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
const inlineImage = (spec, opts = {}) => {
const r = { inlineImage: Array.isArray(spec) ? spec : [spec] };
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
const search = (items, opts = {}) => {
const r = { search: Array.isArray(items) ? items : [items] };
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
  const card = (spec = {}) => {
    const out = {};
    if (spec.text != null) out.text = spec.text;
    if (spec.title != null) out.title = spec.title;
    if (spec.response_id != null) out.response_id = spec.response_id;
    if (spec.tip != null) out.tip = spec.tip;
    if (Array.isArray(spec.inline_entities)) out.inline_entities = spec.inline_entities;
    if (spec.code != null) out.code = typeof spec.code === "string" ? { language: "javascript", code: spec.code } : spec.code;
    if (spec.table != null) out.table = spec.table;
    if (spec.html != null) out.html = spec.html;
    if (spec.image != null) out.image = spec.image;
    if (spec.images != null) out.images = spec.images;
    if (spec.imageV2 != null) out.imgv2 = typeof spec.imageV2 === "string" ? { url: spec.imageV2 } : spec.imageV2;
    if (spec.hscroll != null) out.hscroll = spec.hscroll;
    if (spec.video != null) out.video = spec.video;
    if (spec.product != null) out.productSingle = spec.product;
    if (spec.products != null) out.productMultiple = Array.isArray(spec.products) ? spec.products : [spec.products];
    if (spec.post != null) out.post = spec.post;
    if (spec.reels != null) out.reels = spec.reels;
    if (spec.sources != null) out.sources = spec.sources;
    if (spec.suggestions != null) out.suggestions = spec.suggestions;
if (spec.latex != null) out.latex = spec.latex;
if (spec.map != null) out.map = spec.map;
if (spec.dynamic != null) out.dynamic = spec.dynamic;
if (spec.inlineImage != null) out.inlineImage = spec.inlineImage;
if (spec.search != null) out.search = spec.search;
if (spec.quickReplies != null) out.quickReplies = spec.quickReplies;
if (spec.progress != null) out.progress = spec.progress;
if (spec.toast != null) out.toast = spec.toast;
if (spec.steps != null) out.steps = spec.steps;
if (spec.timeline != null) out.timeline = spec.timeline;
if (spec.quote != null) out.quote = spec.quote;
if (spec.accordion != null) out.accordion = spec.accordion;
    if (spec.buttons != null) out.footerActionV2 = (Array.isArray(spec.buttons) ? spec.buttons : [spec.buttons]).map(a => ({
      cta_text: a.cta_text ?? a.label ?? a.text ?? "",
      cta_type: a.cta_type ?? a.type ?? "OPEN_URL",
      cta_url: a.cta_url ?? a.url ?? ""
    }));
    else if (spec.footerActionV2 != null) out.footerActionV2 = spec.footerActionV2;
    else if (spec.footer != null) {
      if (typeof spec.footer === "string") out.footer = spec.footer;
      else if (Array.isArray(spec.footer)) out.footerActionV2 = spec.footer.map(a => ({
        cta_text: a.cta_text ?? a.label ?? a.text ?? "",
        cta_type: a.cta_type ?? a.type ?? "OPEN_URL",
        cta_url: a.cta_url ?? a.url ?? ""
      }));
      else out.footer = spec.footer;
    }
    for (const k of Object.keys(spec)) {
      if (!(k in out) && ["inline_entities", "imgv2", "imageV2", "hscroll", "hscrollV2", "footerActionV2", "buttons", "footer", "productSingle", "productMultiple"].includes(k))
        out[k] = spec[k];
    }
    return out;
  };
  const build = async (richMsg) => genRich(richMsg);
  const send = async (sockRef, jid, richMsg) => sockRef.sendMessage(jid, { richMessage: card(richMsg) }, { linkPreview: true });
const carousel = (cards, opts = {}) => {
const arr = Array.isArray(cards) ? cards : [cards];
const r = {
hscroll: arr.map(c => ({
title: c.title ?? c.header ?? "",
...(c.body_typename ? { body_typename: c.body_typename } : {}),
...(c.sections ? { sections: c.sections } : {}),
buttons: (c.buttons ?? c.ctas ?? []).map(b => ({
label: b.label ?? b.cta_text ?? "",
state: b.state ?? "PENDING",
kind: b.kind ?? "OTHER"
}))
}))
};
if (opts.title) r.title = opts.title;
return r;
};
const quickReplies = (items, opts = {}) => {
const arr = (Array.isArray(items) ? items : [items]).map((c, i) => ({
label: typeof c === "string" ? c : c.label ?? c.text ?? "",
value: typeof c === "string" ? c : (c.value ?? c.id ?? "qr_" + i),
__typename: "GenAIQuickReplyChip"
}));
const r = { quickReplies: arr };
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
const progress = (spec, opts = {}) => {
const s = typeof spec === "number" ? { value: spec } : spec;
const r = {
progress: {
label: s.label ?? "Working…",
value: Math.max(0, Math.min(100, Number(s.value) || 0)),
indeterminate: Boolean(s.indeterminate),
__typename: "GenAIProgressPrimitive"
}
};
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
const toast = (spec, opts = {}) => {
const s = typeof spec === "string" ? { message: spec } : spec;
const r = {
toast: {
message: s.message,
type: s.type ?? "info",
durationMs: s.durationMs,
__typename: "GenAIToastPrimitive"
}
};
if (opts.title) r.title = opts.title;
return r;
};
const steps = (spec, opts = {}) => {
const s = Array.isArray(spec) ? { steps: spec } : spec;
const r = {
steps: {
steps: (s.steps || []).map((st, i) => {
const label = typeof st === "string" ? st : st.label ?? st.name ?? "";
const status = typeof st === "string"
? (i < (s.currentIndex ?? 0) ? "done" : i === (s.currentIndex ?? 0) ? "active" : "pending")
: st.status ?? (i < (s.currentIndex ?? 0) ? "done" : i === (s.currentIndex ?? 0) ? "active" : "pending");
return { label, status };
}),
currentIndex: s.currentIndex ?? 0,
__typename: "GenAIStepIndicatorPrimitive"
}
};
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
const timeline = (spec, opts = {}) => {
const s = Array.isArray(spec) ? { events: spec } : spec;
const r = {
timeline: {
events: (s.events || []).map(ev => ({
time: ev.time ?? "",
label: ev.label ?? ev.title ?? "",
description: ev.description ?? "",
icon: ev.icon ?? "",
__typename: "GenAITimelineEvent"
})),
__typename: "GenAITimelinePrimitive"
}
};
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
const quote = (spec, opts = {}) => {
const s = typeof spec === "string" ? { text: spec } : spec;
const r = {
quote: {
text: s.text,
author: s.author ?? "",
source: s.source ?? "",
url: s.url ?? "",
__typename: "GenAIQuoteBlockPrimitive"
}
};
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
const accordion = (spec, opts = {}) => {
const s = Array.isArray(spec) ? { sections: spec } : spec;
const r = {
accordion: {
sections: (s.sections || []).map(sec => ({
title: sec.title ?? sec.header ?? "",
body: sec.body ?? sec.text ?? "",
open: Boolean(sec.open),
__typename: "GenAIAccordionSection"
})),
__typename: "GenAIAccordionPrimitive"
}
};
if (opts.title) r.title = opts.title;
if (opts.tip) r.tip = opts.tip;
return r;
};
  const presets = {
    hello: () => card({
      title: "Bexx Rich Demo",
      text: "Halo! Ini **demo rich** dari this library dengan [link](https://github.com/ZeroXinvictus/bexx) + rumus $E=mc^2$.",
      image: "https://mmg.whatsapp.net/f/fxYwZQ",
      buttons: [
        { label: "Detail", url: "https://github.com/ZeroXinvictus/bexx" },
        { label: "Coba lagi", url: "https://wa.me" }
      ],
      suggestions: ["Jelaskan lebih detail", "Kirim contoh lain", "Buatkan code"]
    }),
    code: (body, lang = "javascript") => card({
      title: "Code",
      code: { language: lang, code: body },
      tip: "Copy dari balok kode di atas."
    }),
    product: (p) => card({
      product: p,
      buttons: p.product_url ? [{ label: "Beli sekarang", url: p.product_url }] : undefined
    }),
gallery: (urls, title) => card({ images: urls, title }),
shop: (items, title = "Pilihan") => {
const r = card({ title });
r.productMultiple = (Array.isArray(items) ? items : [items]).map(p => ({
title: p.title, brand: p.brand ?? "", price: p.price ?? "",
sale_price: p.sale_price ?? "", product_url: p.product_url ?? "",
image: p.image ?? "", icon: p.icon ?? p.image ?? ""
}));
return r;
},
features: (cards, title = "Features") => {
const norm = (Array.isArray(cards) ? cards : [cards]).map(c => ({
title: c.title ?? "",
...(c.sections ? { sections: c.sections } : {}),
buttons: (c.buttons ?? []).map(b => ({ label: b.label ?? "", state: b.state ?? "PENDING", kind: b.kind ?? "OTHER" }))
}));
return card({ title, hscroll: norm });
},
map: (lat, lon, annotations = [], title = "Location") => {
const anns = annotations.map((a, idx) => ({
 annotationNumber: idx + 1,
 latitude: typeof a === 'number' ? a : a.latitude,
 longitude: typeof a === 'number' ? a : a.longitude,
 title: typeof a === 'string' ? a : a.title || "", body: typeof a === 'string' ? "" : a.body || ""
}));
return card({ title, map: { center: { lat, lon }, annotations: anns } });
},
latex: (exprs, title = "Formulas") => {
const arr = Array.isArray(exprs) ? exprs : [exprs];
const items = arr.map(e => ({ expression: typeof e === 'string' ? e : e.expression, url: typeof e === 'string' ? '' : e.url }));
return card({ title, latex: items });
},
search: (results, title = "Results") => {
const arr = Array.isArray(results) ? results : [results];
return card({ title, search: arr });
},
quickReplies: (items, title = "Pilih") => card({
title,
text: "Kamu mau yang mana?",
quickReplies: (Array.isArray(items) ? items : [items]).map((c, i) => ({
label: typeof c === "string" ? c : c.label ?? c.text ?? "",
value: typeof c === "string" ? c : (c.value ?? c.id ?? "qr_" + i)
}))
}),
progress: (value, label = "Mengolah…") => card({
title: "Status",
text: label,
progress: { label, value }
}),
steps: (labels, current = 0, title = "Langkah") => {
const norm = (Array.isArray(labels) ? labels : (labels?.steps || [])).map((l, i) => ({
label: typeof l === "string" ? l : l.label ?? "",
status: typeof l === "string"
? (i < current ? "done" : i === current ? "active" : "pending")
: l.status
}));
const r = card({ title });
r.steps = { steps: norm, currentIndex: current };
return r;
},
timeline: (events, title = "Timeline") => {
const r = card({ title });
r.timeline = { events: Array.isArray(events) ? events : [events] };
return r;
}
}
  return {
    text, code, image, gallery, table, product, products,
    buttons, actions, suggestions, sources, video, post, reels, html, imageV2, tip,
latex, map, dynamic, inlineImage, search, carousel, card, build, send, presets,
 quickReplies, progress, toast, steps, timeline, quote, accordion
  };
}
function generateRichMessage(rich) {
  return genRich(rich);
}
