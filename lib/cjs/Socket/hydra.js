"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = require("crypto");
const index_js_1 = require("../../WAProto/index.cjs");
const WABinary_1 = require("../WABinary");
const link_preview_js_1 = require("../Utils/link-preview");
const generics_1 = require("../Utils/generics");
const WAProto = index_js_1.proto;
class hydra {
 constructor(utils, waUploadToServer, relayMessageFn, config, sock) {
  this.utils = utils;
  this.relayMessage = relayMessageFn;
  this.waUploadToServer = waUploadToServer;
  this.config = config;
  this.sock = sock;
 }
 detectType(content) {
  if (content.requestPaymentMessage) return "PAYMENT";
  if (content.productMessage) return "PRODUCT";
  if (content.interactiveButtons) return "INTERACTIVE_BUTTONS";
  if (content.interactiveMessage) return "INTERACTIVE";
  if (content.albumMessage) return "ALBUM";
  if (content.eventMessage) return "EVENT";
  if (content.pollResultMessage) return "POLL_RESULT";
  if (content.statusMentionMessage) return "STATUS_MENTION";
  if (content.orderMessage) return "ORDER";
  if (content.groupStatus) return "GROUP_STATUS";
  if (content.carouselMessage || content.carousel) return "CAROUSEL";
  if (content.stickerPack) return "STICKER_PACK";
  if (content.aiRich || content.AIRich) return "AIRICH";
  if (content.video && content.motion === true) return "MOTION";
  return null;
 }
 async handleCarousel(content, jid, quoted) {
  const root = content.carouselMessage || content.carousel || {};
  const { caption = "", footer = "", cards = [], contextInfo } = root;
  if (!Array.isArray(cards) || cards.length === 0) {
   throw new Error("carousel requires at least one card");
  }
  const IM = WAProto.Message.InteractiveMessage;
  const toParamsJson = (value) => (typeof value === "string" ? value : JSON.stringify(value ?? {}));
  const buildButtons = (buttons) => (buttons || []).map((btn) => ({
   name: btn.name,
   buttonParamsJson: toParamsJson(btn.buttonParamsJson ?? btn.params)
  }));
  const uploadImage = async (url) => {
   const { imageMessage } = await this.utils.prepareWAMessageMedia({ image: { url } }, { upload: this.waUploadToServer });
   return imageMessage;
  };
  const carouselCards = await Promise.all(cards.map(async (card, index) => {
   if (card.header || card.body || card.nativeFlowMessage) {
    const header = card.header || {};
    const hasMedia = !!(header.imageMessage || header.videoMessage);
    if (!hasMedia && !header.productMessage) {
     throw new Error("Carousel card [" + index + "] must include imageMessage/videoMessage in header");
    }
    return {
     header: IM.Header.create({ ...header, hasMediaAttachment: hasMedia }),
     body: IM.Body.create({ text: card.body?.text || "" }),
     footer: IM.Footer.create({ text: card.footer?.text || "" }),
     nativeFlowMessage: IM.NativeFlowMessage.create({
      ...(card.nativeFlowMessage || {}),
      buttons: buildButtons(card.nativeFlowMessage?.buttons),
      messageParamsJson: toParamsJson(card.nativeFlowMessage?.messageParamsJson)
     })
    };
   }
   if (!card.imageUrl) {
    throw new Error("Carousel card [" + index + "] requires imageUrl");
   }
   const body = IM.Body.create({ text: card.bodyText || "" });
   const cardFooter = IM.Footer.create({ text: card.footerText || "" });
   const nativeFlowMessage = IM.NativeFlowMessage.create({
    buttons: buildButtons(card.buttons),
    messageParamsJson: toParamsJson(card.messageParamsJson)
   });
   if (card.productTitle) {
    return {
     header: IM.Header.create({
      title: card.headerTitle || "",
      subtitle: card.headerSubtitle || "",
      productMessage: {
       product: {
        productImage: await uploadImage(card.imageUrl),
        productId: card.productId || "123456",
        title: card.productTitle,
        description: card.productDescription || "",
        currencyCode: card.currencyCode || "IDR",
        priceAmount1000: card.priceAmount1000 || "100000",
        retailerId: card.retailerId || "Retailer",
        url: card.url || "",
        productImageCount: 1
       },
       businessOwnerJid: card.businessOwnerJid || "0@s.whatsapp.net"
      },
      hasMediaAttachment: false
     }),
     body,
     footer: cardFooter,
     nativeFlowMessage
    };
   }
   return {
    header: IM.Header.create({
     title: card.headerTitle || "",
     subtitle: card.headerSubtitle || "",
     hasMediaAttachment: true,
     imageMessage: await uploadImage(card.imageUrl)
    }),
    body,
    footer: cardFooter,
    nativeFlowMessage
   };
  }));
  const msg = await this.utils.generateWAMessageFromContent(jid, {
   interactiveMessage: IM.create({
    header: IM.Header.create({ hasMediaAttachment: false }),
    body: IM.Body.create({ text: caption }),
    footer: IM.Footer.create({ text: footer }),
    ...(contextInfo ? { contextInfo } : {}),
    carouselMessage: IM.CarouselMessage.create({
     cards: carouselCards,
     messageVersion: 1
    })
   })
  }, { quoted });
  await this.relayMessage(jid, msg.message, {
   messageId: msg.key.id,
   additionalNodes: [{
    tag: "biz",
    attrs: {},
    content: [{
     tag: "interactive",
     attrs: { type: "native_flow", v: "1" },
     content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }]
    }]
   }]
  });
  return msg;
 }
 async handleStickerPack(stickerPack, jid, quoted) {
  const userJid = WABinary_1.jidNormalizedUser(this.sock?.authState?.creds?.me?.id || "");
  const msg = await this.utils.generateWAMessage(jid, { stickerPack }, {
   userJid,
   quoted,
   logger: this.config?.logger,
   options: this.config?.options || {},
   mediaCache: this.config?.mediaCache,
   mediaUploadTimeoutMs: this.config?.mediaUploadTimeoutMs,
   upload: this.waUploadToServer
  });
  await this.relayMessage(jid, msg.message, { messageId: msg.key.id });
  return msg;
 }
 async handlePayment(content, quoted) {
  const data = content.requestPaymentMessage;
  let notes = {};
  if (data.sticker?.stickerMessage) {
   notes = {
    stickerMessage: {
     ...data.sticker.stickerMessage,
     contextInfo: {
      stanzaId: quoted?.key?.id,
      participant: quoted?.key?.participant || content.sender,
      quotedMessage: quoted?.message
     }
    }
   };
  } else if (data.note) {
   notes = {
    extendedTextMessage: {
     text: data.note,
     contextInfo: {
      stanzaId: quoted?.key?.id,
      participant: quoted?.key?.participant || content.sender,
      quotedMessage: quoted?.message
     }
    }
   };
  }
  return {
   requestPaymentMessage: WAProto.Message.RequestPaymentMessage.fromObject({
    expiryTimestamp: data.expiry || 0,
    amount1000: data.amount || 0,
    currencyCodeIso4217: data.currency || "IDR",
    requestFrom: data.from || "0@s.whatsapp.net",
    noteMessage: notes,
    background: data.background ?? {
     id: "DEFAULT",
     placeholderArgb: 0xFFF0F0F0
    }
   })
  };
 }
 async handleProduct(content, jid, quoted) {
  const { title, description, thumbnail, productId, retailerId, url, body = "", footer = "", buttons = [] } = content.productMessage;
  let productImage;
  if (Buffer.isBuffer(thumbnail)) {
   const { imageMessage } = await this.utils.generateWAMessageContent({ image: thumbnail }, { upload: this.waUploadToServer });
   productImage = imageMessage;
  } else if (typeof thumbnail === "object" && thumbnail.url) {
   const { imageMessage } = await this.utils.generateWAMessageContent({ image: { url: thumbnail.url } }, { upload: this.waUploadToServer });
   productImage = imageMessage;
  }
  return {
   viewOnceMessage: {
    message: {
     interactiveMessage: {
      body: { text: body },
      footer: { text: footer },
      header: {
       title,
       hasMediaAttachment: true,
       productMessage: {
        product: {
         productImage,
         productId,
         title,
         description,
         currencyCode: "IDR",
         priceAmount1000: "0",
         retailerId,
         url,
         productImageCount: 1
        },
        businessOwnerJid: "0@s.whatsapp.net"
       },
       mediaKey: ""
      },
      nativeFlowMessage: {
       buttons: buttons.map((b) => ({
        name: b.name || b.text,
        buttonParamsJson: JSON.stringify(b.params || b)
       })),
       messageParamsJson: "{}"
      }
     }
    },
    type: 1
   }
  };
 }
 async handleStatusWhatsApp(content, jids = []) {
  const userJid = WABinary_1.jidNormalizedUser(this.sock.authState.creds.me.id);
  const allUsers = new Set();
  allUsers.add(userJid);
  for (const id of jids) {
   if (WABinary_1.isJidGroup(id)) {
    try {
     const metadata = await this.sock.groupMetadata(id);
     metadata.participants.forEach((p) => allUsers.add(WABinary_1.jidNormalizedUser(p.id)));
    } catch (error) {
     this.config.logger.error("Error getting metadata for group " + id + ": " + error.message);
    }
   } else if (WABinary_1.isPnUser(id)) {
    allUsers.add(WABinary_1.jidNormalizedUser(id));
   }
  }
  const uniqueUsers = Array.from(allUsers);
  const getRandomHexColor = () => "#" + Math.floor(Math.random() * 16777215).toString(16).padStart(6, "0");
  const isMedia = content.image || content.video || content.audio;
  const isAudio = !!content.audio;
  const messageContent = { ...content };
  if (isMedia && !isAudio) {
   if (messageContent.text) {
    messageContent.caption = messageContent.text;
    delete messageContent.text;
   }
   delete messageContent.ptt;
   delete messageContent.font;
   delete messageContent.backgroundColor;
   delete messageContent.textColor;
  }
  if (isAudio) {
   delete messageContent.text;
   delete messageContent.caption;
   delete messageContent.font;
   delete messageContent.textColor;
  }
  const font = !isMedia ? content.font || Math.floor(Math.random() * 9) : undefined;
  const textColor = !isMedia ? content.textColor || getRandomHexColor() : undefined;
  const backgroundColor = (!isMedia || isAudio) ? content.backgroundColor || getRandomHexColor() : undefined;
  const ptt = isAudio ? (typeof content.ptt === "boolean" ? content.ptt : true) : undefined;
  const msg = await this.utils.generateWAMessage(WABinary_1.STORIES_JID, messageContent, {
   logger: this.config.logger,
   userJid,
   getUrlInfo: (text) => link_preview_js_1.getUrlInfo(text, {
    thumbnailWidth: this.config.linkPreviewImageThumbnailWidth,
    fetchOpts: { timeout: 3000, ...(this.config.options || {}) },
    logger: this.config.logger,
    uploadImage: this.config.generateHighQualityLinkPreview ? this.waUploadToServer : undefined
   }),
   upload: this.waUploadToServer,
   mediaCache: this.config.mediaCache,
   options: this.config.options,
   font,
   textColor,
   backgroundColor,
   ptt
  });
  await this.relayMessage(WABinary_1.STORIES_JID, msg.message, {
   messageId: msg.key.id,
   statusJidList: uniqueUsers,
   additionalNodes: [{
    tag: "meta",
    attrs: {},
    content: [{
     tag: "mentioned_users",
     attrs: {},
     content: jids.map((jid) => ({
      tag: "to",
      attrs: { jid: WABinary_1.jidNormalizedUser(jid) }
 }))
 }
 ]
 }
 ]
 });
  for (const id of jids) {
   try {
    const normalizedId = WABinary_1.jidNormalizedUser(id);
    const isPrivate = WABinary_1.isPnUser(normalizedId);
    const type = isPrivate ? "statusMentionMessage" : "groupStatusMentionMessage";
    const protocolMessage = {
     [type]: {
      message: {
       protocolMessage: {
        key: msg.key,
        type: 25
       }
      },
      messageContextInfo: {
       messageSecret: crypto_1.randomBytes(32)
      }
     }
    };
    const statusMsg = await this.utils.generateWAMessageFromContent(normalizedId, protocolMessage, {
     userJid: WABinary_1.jidNormalizedUser(this.sock?.authState?.creds?.me?.id || "")
    });
    await this.relayMessage(normalizedId, statusMsg.message, {
     additionalNodes: [{
      tag: "meta",
      attrs: isPrivate ? { is_status_mention: "true" } : { is_group_status_mention: "true" }
     }]
    });
    await generics_1.delay(2000);
   } catch (error) {
    this.config.logger.error("Error sending to " + id + ": " + error.message);
   }
  }
  return msg;
 }
 async handle(content, jid, quoted) {
  const type = this.detectType(content);
  switch (type) {
   case "CAROUSEL":
    return this.handleCarousel(content, jid, quoted);
   case "STICKER_PACK":
    return this.handleStickerPack(content.stickerPack, jid, quoted);
   case "PAYMENT":
    return this.handlePayment(content, quoted);
   case "PRODUCT":
    return this.handleProduct(content, jid, quoted);
   default:
    return null;
  }
 }

}
exports.hydra = hydra;
exports.default = hydra;
