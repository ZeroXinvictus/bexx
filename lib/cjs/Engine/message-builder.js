"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeMessageBuilderEngine = makeMessageBuilderEngine;
function makeMessageBuilderEngine(sock, _options) {
	const sendPoll = (jid, name, options, opts = {}) => {
		const content = {
			pollCreationMessageV5: {
				name,
				v5: {
					options: (Array.isArray(options) ? options : [options]).map(o => ({
						text: typeof o === "string" ? o : o.text ?? o.label ?? "",
						locality: o.locality ?? ""
					})),
					selections: [],
					...(opts.pollType ? { pollType: opts.pollType } : {}),
					...(opts.selectableCount != null ? { selectableCount: opts.selectableCount } : {})
				}
			}
		};
		return sock.sendMessage(jid, content, opts);
	};
	const react = (key, reaction) => {
		const content = {
			reactionMessage: {
				key,
				text: reaction ?? "✅"
			}
		};
		const jid = key?.remoteJid;
if (!jid) throw new Error("react: key.remoteJid is required");
		return sock.sendMessage(jid, content);
	};
	const edit = (key, text) => {
		const content = {
			extendedTextMessage: {
				text,
				contextInfo: {
					participant: key?.fromMe ? "0@s.whatsapp.net" : key?.remoteJid,
					quotation: { key }
				}
			}
		};
		const jid = key?.remoteJid ?? sock.user?.id;
		return sock.sendMessage(jid, content);
	};
	const sendContact = (jid, name, number, opts = {}) => {
		const vcard = generateVCard(name, number, opts);
		const content = {
			contactMessage: {
				contact: {
					displayName: name,
					vcard
				}
			}
		};
		return sock.sendMessage(jid, content, opts);
	};
	const sendLocation = (jid, lat, lon, label = "", description = "", opts = {}) => {
		const content = {
			locationMessage: {
				degreesLatitude: lat,
				degreesLongitude: lon,
				name: label,
				message: description,
				accurate: opts.accurate ?? true,
				...(opts.locName ? { locName: opts.locName } : {})
			}
		};
		return sock.sendMessage(jid, content, opts);
	};
	const sendOrder = (jid, items, currency, note = "", opts = {}) => {
		const content = {
			orderMessage: {
				items: (Array.isArray(items) ? items : [items]).map(i => ({
					productId: i.productId ?? "",
					price: i.price ?? 0,
					quantity: i.quantity ?? 1,
					itemCount: i.itemCount ?? i.quantity ?? 1,
					productImage: i.img ?? i.productImage,
					...(i.productName ? { productName: i.productName } : {})
				})),
				orderDetails: note,
				...(opts.orderId ? { orderId: opts.orderId } : {}),
				...(opts.orderDate ? { orderDate: opts.orderDate } : {}),
				...(opts.thumbnail ? { thumbnail: opts.thumbnail } : {})
			}
		};
		return sock.sendMessage(jid, content, opts);
	};
	const sendPayment = (jid, amount, currency = "IDR", note = "", opts = {}) => {
		const content = {
			paymentRequestMessage: {
				amount1000: Math.floor(amount / 1000),
				currencyCode: currency,
				request3panToken: opts.request3panToken ?? "",
				transactionSize: 0,
				...(note ? { note } : {})
			}
		};
		return sock.sendMessage(jid, content, opts);
	};
	const sendButtons = (jid, text, buttons, opts = {}) => {
		const content = {
			buttonsMessage: {
				text,
				buttons: (Array.isArray(buttons) ? buttons : [buttons]).map((b, i) => ({
					...(typeof b === "string"
						? { text: b, type: 1, id: `btn_${i}` }
						: {
							text: b.text ?? b.label ?? `Button ${i + 1}`,
							type: b.type ?? 1,
							id: b.id ?? `btn_${i}`,
							...(b.nativeFlowInfo ? { nativeFlowInfo: b.nativeFlowInfo } : {})
						}
					)
				})),
				...(opts.footer ? { footerText: opts.footer } : {})
			}
		};
		return sock.sendMessage(jid, content, opts);
	};
	const sendList = (jid, title, sections, opts = {}) => {
		const content = {
			listMessage: {
				title,
				description: opts.description ?? "",
				buttonText: opts.buttonText ?? "Menu",
				sections: (Array.isArray(sections) ? sections : [sections]).map(sec => ({
					title: sec.title ?? sec.sectionTitle ?? "Section",
					rows: (sec.rows ?? sec).map(r => ({
						rowId: r.rowId ?? r.id ?? r,
						title: r.title ?? r,
						description: r.description ?? ""
					}))
				}))
			}
		};
		return sock.sendMessage(jid, content, opts);
	};
	const sendMessageWithQuote = (jid, content, quotedKey, opts = {}) => {
		const cached = sock.messages?.get(quotedKey.id ?? quotedKey);
		const msg = cached?.message ?? {};
		const fullContent = {
			...content,
			contextInfo: {
				quotation: { key: quotedKey, message: msg, conversation: msg.conversation }
			}
		};
		return sock.sendMessage(jid, fullContent, opts);
	};
	const getGroupMembers = async (jid) => {
		const meta = await sock.groupMetadata(jid);
		return (meta?.participants ?? []).map(p => ({
			id: p.id,
			oldestId: p.oldestId,
			jid: p.jid,
			lid: p.lid,
			...(p.promotedTimestamp ? { promotedTimestamp: p.promotedTimestamp } : {})
		}));
	};
	const pinMessage = (key) => sock.sendMessage(key?.remoteJid ?? sock.user?.id, { pinInChatMessage: { key, pin: true } });
	const unpinMessage = (key) => sock.sendMessage(key?.remoteJid ?? sock.user?.id, { pinInChatMessage: { key, pin: false } });
	const readReceipt = (jid, key, type = "READ") => sock.sendReceipt(jid, "0@s.whatsapp.net", [key?.id ?? key], type);
	const generateVCard = (name, number, opts = {}) => {
		const lines = [
			"BEGIN:VCARD",
			"VERSION:3.0",
			`FN:${name}`,
			`TEL;type=CELL${opts.org ? ";type=WORK" : ""}:${number}`,
			...(opts.org ? [`ORG:${opts.org}`] : []),
			...(opts.note ? [`NOTE:${opts.note}`] : []),
			"END:VCARD"
		];
		return lines.join("\n");
	};
const sendLiveLocation = (jid, lat, lon, caption = "", opts = {}) => {
	const content = {
		liveLocationMessage: {
			degreesLatitude: lat,
			degreesLongitude: lon,
			caption,
			...(opts.accuracy != null ? { accuracyInMeters: opts.accuracy } : {}),
			...(opts.duration != null ? { sequenceNumber: opts.duration } : {}),
			...(opts.jpegThumbnail ? { jpegThumbnail: opts.jpegThumbnail } : {})
		}
	};
	return sock.sendMessage(jid, content, opts);
};
const sendGroupInvite = (jid, invite, opts = {}) => {
	if (!invite?.inviteCode)
		throw new Error("sendGroupInvite: inviteCode is required");
	const content = {
		groupInviteMessage: {
			groupJid: invite.groupJid ?? "",
			inviteCode: invite.inviteCode,
			...(invite.groupName ? { groupName: invite.groupName } : {}),
			...(invite.expiration != null ? { inviteExpiration: invite.expiration } : {}),
			...(invite.caption ? { caption: invite.caption } : {}),
			...(invite.jpegThumbnail ? { jpegThumbnail: invite.jpegThumbnail } : {})
		}
	};
	return sock.sendMessage(jid, content, opts);
};
const sendComment = (key, content) => {
	if (!key?.id)
		throw new Error("sendComment: key.id is required");
	const jid = key.remoteJid ?? key.jid;
	if (!jid)
		throw new Error("sendComment: key.remoteJid is required");
	const targetKey = {
		remoteJid: jid,
		id: key.id,
		fromMe: key.fromMe ?? false
	};
	let msg;
	if (typeof content === "string") {
		msg = { conversation: content };
	}
	else if (content?.text) {
		msg = { extendedTextMessage: { text: content.text } };
	}
	else {
		throw new Error("sendComment: content must be a string or { text }");
	}
	const c = {
		commentMessage: {
			message: msg,
			targetMessageKey: targetKey
		}
	};
	return sock.sendMessage(jid, c, content.opts ?? {});
};
const sendNewsletterAdminInvite = (jid, invite, opts = {}) => {
	if (!invite?.newsletterJid)
		throw new Error("sendNewsletterAdminInvite: newsletterJid is required");
	const content = {
		newsletterAdminInviteMessage: {
			newsletterJid: invite.newsletterJid,
			...(invite.newsletterName ? { newsletterName: invite.newsletterName } : {}),
			...(invite.caption ? { caption: invite.caption } : {}),
			...(invite.expiration != null ? { inviteExpiration: invite.expiration } : {})
		}
	};
	return sock.sendMessage(jid, content, opts);
};
const sendNewsletterFollowerInvite = (jid, invite, opts = {}) => {
	if (!invite?.newsletterJid)
		throw new Error("sendNewsletterFollowerInvite: newsletterJid is required");
	const content = {
		newsletterFollowerInviteMessage: {
			newsletterJid: invite.newsletterJid,
			...(invite.newsletterName ? { newsletterName: invite.newsletterName } : {}),
			...(invite.caption ? { caption: invite.caption } : {})
		}
	};
	return sock.sendMessage(jid, content, opts);
};
const sendQuestion = (jid, text, opts = {}) => {
	if (!text)
		throw new Error("sendQuestion: text is required");
	const content = {
		questionMessage: {
			message: {
				extendedTextMessage: {
					text,
					contextInfo: {
						...(opts.contextInfo ?? {}),
						isQuestion: true
					}
				}
			}
		}
	};
	return sock.sendMessage(jid, content, opts);
};
return {
		sendPoll,
		react,
		edit,
		sendContact,
		sendLocation,
		sendLiveLocation,
		sendOrder,
		sendPayment,
		sendButtons,
		sendList,
		sendGroupInvite,
		sendComment,
		sendNewsletterAdminInvite,
		sendNewsletterFollowerInvite,
		sendQuestion,
		sendMessageWithQuote,
		getGroupMembers,
		pinMessage,
		unpinMessage,
		readReceipt,
		generateVCard
};
}
