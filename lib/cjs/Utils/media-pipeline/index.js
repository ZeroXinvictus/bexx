"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeMediaPipeline = makeMediaPipeline;
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { pipeline } = require("stream/promises");

function makeMediaPipeline(config = {}) {
    const { logger, cacheDir = "./media-cache", maxCacheSize = 100 * 1024 * 1024 } = config;
    
    if (!fs.existsSync(cacheDir)) {
        fs.mkdirSync(cacheDir, { recursive: true });
    }
    
    const cache = new Map();
    let currentCacheSize = 0;
    
    const pipeline = {
        async downloadMedia(message, options = {}) {
            const { mediaKey, mediaType, directPath, url, fileLength } = message;
            const cacheKey = `${mediaType}-${mediaKey.toString("hex")}`;
            
            if (cache.has(cacheKey)) {
                logger?.debug(`Cache hit for ${cacheKey}`);
                return cache.get(cacheKey);
            }
            
            const buffer = await this._downloadFromUrl(url, { mediaKey, mediaType, fileLength });
            
            if (options.cache !== false && buffer.length < 50 * 1024 * 1024) {
                this._addToCache(cacheKey, buffer);
            }
            
            return buffer;
        },
        
        async _downloadFromUrl(url, { mediaKey, mediaType, fileLength }) {
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`Failed to download media: ${response.status}`);
            }
            
            const chunks = [];
            for await (const chunk of response.body) {
                chunks.push(chunk);
            }
            return Buffer.concat(chunks);
        },
        
        async uploadMedia(buffer, mediaType, options = {}) {
            const mediaKey = crypto.randomBytes(32);
            const fileEncSha256 = crypto.createHash("sha256").update(buffer).digest();
            const fileSha256 = crypto.createHash("sha256").update(buffer).digest();
            
            const uploadUrl = await this._getUploadUrl(mediaType, buffer.length);
            await this._uploadToUrl(uploadUrl, buffer);
            
            return {
                mediaKey,
                fileEncSha256,
                fileSha256,
                directPath: uploadUrl.directPath,
                url: uploadUrl.url,
                fileLength: buffer.length,
                mimetype: options.mimetype || this._getMimetype(mediaType)
            };
        },
        
        async _getUploadUrl(mediaType, fileLength) {
            return {
                url: "https://mock-upload.whatsapp.net",
                directPath: `/mock/${crypto.randomBytes(16).toString("hex")}`
            };
        },
        
        async _uploadToUrl(uploadUrl, buffer) {
            await fetch(uploadUrl.url, {
                method: "POST",
                body: buffer,
                headers: { "Content-Type": "application/octet-stream" }
            });
        },
        
        _getMimetype(mediaType) {
            const types = {
                image: "image/jpeg",
                video: "video/mp4",
                audio: "audio/ogg",
                document: "application/pdf",
                sticker: "image/webp"
            };
            return types[mediaType] || "application/octet-stream";
        },
        
        _addToCache(key, buffer) {
            if (currentCacheSize + buffer.length > maxCacheSize) {
                this._evictCache(buffer.length);
            }
            cache.set(key, buffer);
            currentCacheSize += buffer.length;
        },
        
        _evictCache(neededSpace) {
            for (const [key, buffer] of cache.entries()) {
                if (currentCacheSize < neededSpace) break;
                cache.delete(key);
                currentCacheSize -= buffer.length;
            }
        },
        
        clearCache() {
            cache.clear();
            currentCacheSize = 0;
        },
        
        getCacheStats() {
            return { entries: cache.size, size: currentCacheSize, maxSize: maxCacheSize };
        }
    };
    
    return pipeline;
}
