"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeStickerPackEngine = makeStickerPackEngine;
const crypto = require("crypto");
const WAProto = require("../../../WAProto/index.cjs").proto;

function makeStickerPackEngine(sock, config = {}) {
    const { logger } = config;
    const packs = new Map();
    
    const engine = {
        async createPack(name, author, stickers = []) {
            const packId = crypto.randomBytes(16).toString("hex");
            const pack = {
                id: packId,
                name,
                author,
                stickers: stickers.map((s, i) => ({
                    ...s,
                    id: s.id || crypto.randomBytes(8).toString("hex"),
                    order: i
                })),
                createdAt: Date.now(),
                updatedAt: Date.now()
            };
            
            packs.set(packId, pack);
            logger?.debug(`Created sticker pack: ${name} (${packId})`);
            return pack;
        },
        
        async addSticker(packId, sticker) {
            const pack = packs.get(packId);
            if (!pack) throw new Error("Pack not found");
            
            const newSticker = {
                ...sticker,
                id: sticker.id || crypto.randomBytes(8).toString("hex"),
                order: pack.stickers.length
            };
            
            pack.stickers.push(newSticker);
            pack.updatedAt = Date.now();
            return newSticker;
        },
        
        async removeSticker(packId, stickerId) {
            const pack = packs.get(packId);
            if (!pack) throw new Error("Pack not found");
            
            pack.stickers = pack.stickers.filter(s => s.id !== stickerId);
            pack.updatedAt = Date.now();
        },
        
        async publishPack(packId) {
            const pack = packs.get(packId);
            if (!pack) throw new Error("Pack not found");
            
            const stickerMessages = pack.stickers.map(s => ({
                stickerMessage: {
                    mediaPayload: s.media,
                    fileName: s.fileName || "sticker.webp",
                    mimetype: "image/webp"
                }
            }));
            
            const node = {
                tag: "iq",
                attrs: {
                    to: "sticker-pack@s.whatsapp.net",
                    type: "set",
                    id: sock.generateMessageTag()
                },
                content: [
                    {
                        tag: "create_pack",
                        attrs: {
                            pack_id: packId,
                            name: pack.name,
                            author: pack.author
                        },
                        content: stickerMessages.map((sm, i) => ({
                            tag: "sticker",
                            attrs: { order: i.toString() },
                            content: sm
                        }))
                    }
                ]
            };
            
            await sock.sendNode(node);
            logger?.debug(`Published sticker pack ${packId}`);
            return { success: true, packId };
        },
        
        async getPack(packId) {
            return packs.get(packId);
        },
        
        getAllPacks() {
            return Array.from(packs.values());
        },
        
        async deletePack(packId) {
            packs.delete(packId);
        }
    };
    
    return engine;
}
