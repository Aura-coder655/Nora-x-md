const config = require('../../config');
const { jidNormalizedUser, downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { getSection, saveSection, onSync } = require('../../lib/dbSync');

const NORA_FOOTER = '\n\n_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ_';

// ==========================================
// 💾 UNIFIED DB (nora_database.json + MongoDB)
// ==========================================
let db = getSection('group2', { groups: {}, antidelete: { enabled: false, mode: 'chat', targetJid: '' } });
if (!db.groups) db.groups = {};
if (!db.antidelete) db.antidelete = { enabled: false, mode: 'chat', targetJid: '' };

onSync('group2', (fresh) => {
    if (fresh && typeof fresh === 'object') {
        db = {
            groups: fresh.groups || {},
            antidelete: fresh.antidelete || { enabled: false, mode: 'chat', targetJid: '' }
        };
    }
});

function saveDB() {
    saveSection('group2', db);
}
function getGroupConfig(jid) {
    if (!db.groups[jid]) {
        db.groups[jid] = {
            antilink: { enabled: false, filter: 'all', action: 'delete' },
            antipromote: false,
            antidemote: false,
            warns: {}
        };
    }
    return db.groups[jid];
}

// ==========================================
// 🆔 JID / LID SAFE HELPERS
// ==========================================
function cleanDigits(jid = '') {
    return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function normJid(jid = '') {
    if (!jid) return '';
    try {
        return jidNormalizedUser(jid);
    } catch {
        return jid;
    }
}

function getBotIds(sock) {
    const ids = new Set();
    if (sock?.user?.id) {
        ids.add(normJid(sock.user.id));
        ids.add(cleanDigits(sock.user.id));
    }
    if (sock?.user?.lid) {
        ids.add(normJid(sock.user.lid));
        ids.add(cleanDigits(sock.user.lid));
    }
    return ids;
}

function isBotJid(sock, jid) {
    if (!jid) return false;
    const botIds = getBotIds(sock);
    return botIds.has(normJid(jid)) || botIds.has(cleanDigits(jid));
}

function isOwnerOrSudo(jid) {
    if (!jid) return false;
    const num = cleanDigits(jid);
    if (!num) return false;
    const ownerNum = cleanDigits(config.ownerNumber);
    if (ownerNum && num === ownerNum) return true;
    const sudos = Array.isArray(global.sudoUsers) ? global.sudoUsers.map(cleanDigits) : [];
    return sudos.includes(num);
}

function findParticipant(participants = [], targetJid = '') {
    if (!targetJid) return null;
    const tNorm = normJid(targetJid);
    const tDigits = cleanDigits(targetJid);
    return participants.find(p => {
        const candidates = [p.id, p.lid, p.phoneNumber, p.pn].filter(Boolean);
        return candidates.some(c => normJid(c) === tNorm || (tDigits && cleanDigits(c) === tDigits));
    }) || null;
}

async function getAdminStatus(sock, groupJid, userJid) {
    try {
        const meta = await sock.groupMetadata(groupJid);
        const participants = meta?.participants || [];
        const botIds = getBotIds(sock);

        const botPart = participants.find(p => {
            const cands = [p.id, p.lid, p.phoneNumber, p.pn].filter(Boolean);
            return cands.some(c => botIds.has(normJid(c)) || botIds.has(cleanDigits(c)));
        });
        const userPart = findParticipant(participants, userJid);

        return {
            isBotAdmin: Boolean(botPart?.admin),
            isUserAdmin: Boolean(userPart?.admin),
            participants
        };
    } catch {
        return { isBotAdmin: false, isUserAdmin: false, participants: [] };
    }
}

function unwrapMsg(m) {
    if (!m) return null;
    if (m.ephemeralMessage) return unwrapMsg(m.ephemeralMessage.message);
    if (m.viewOnceMessage) return unwrapMsg(m.viewOnceMessage.message);
    if (m.viewOnceMessageV2) return unwrapMsg(m.viewOnceMessageV2.message);
    if (m.viewOnceMessageV2Extension) return unwrapMsg(m.viewOnceMessageV2Extension.message);
    if (m.documentWithCaptionMessage) return unwrapMsg(m.documentWithCaptionMessage.message);
    return m;
}

function extractText(msg) {
    const m = unwrapMsg(msg?.message);
    if (!m) return '';
    return (
        m.conversation ||
        m.extendedTextMessage?.text ||
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        m.documentMessage?.caption ||
        m.buttonsResponseMessage?.selectedDisplayText ||
        m.listResponseMessage?.title ||
        ''
    );
}

// ==========================================
// 🔗 ANTILINK REGEX ENGINE
// ==========================================
const LINK_PATTERNS = {
    whatsapp: /(?:https?:\/\/)?(?:www\.)?(?:chat\.whatsapp\.com\/[A-Za-z0-9]+|wa\.me\/\S+|whatsapp\.com\/channel\/\S+)/i,
    facebook: /(?:https?:\/\/)?(?:www\.|m\.)?(?:facebook\.com\/\S+|fb\.watch\/\S+|fb\.gg\/\S+|fb\.me\/\S+)/i,
    instagram: /(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com\/\S+|instagr\.am\/\S+)/i,
    all: /(?:https?:\/\/[^\s]+|www\.[^\s]+|chat\.whatsapp\.com\/[A-Za-z0-9]+|wa\.me\/\S+|\b[a-z0-9-]+\.(?:com|net|org|in|io|me|tv|gg|xyz|co|link|ly|be)\/\S*)/i
};

function matchesAntilink(text, filter = 'all') {
    if (!text) return false;
    const regex = LINK_PATTERNS[filter] || LINK_PATTERNS.all;
    return regex.test(text);
}

// Cooldown lock so 20 burst links all get deleted, but warn/kick runs once per 5s
const actionCooldown = new Map();
// Cache for Antidelete (max 500 messages to protect RAM)
const msgCache = new Map();
const MAX_CACHE = 500;

function cacheMessage(msg) {
    if (!msg?.key?.id || !msg?.message) return;
    const m = unwrapMsg(msg.message);
    if (!m || m.protocolMessage) return;

    if (msgCache.size >= MAX_CACHE) {
        const firstKey = msgCache.keys().next().value;
        msgCache.delete(firstKey);
    }
    msgCache.set(msg.key.id, {
        key: msg.key,
        message: m,
        pushName: msg.pushName || '',
        timestamp: Date.now()
    });
}

// ==========================================
// ⚡ CORE EVENT LISTENERS (ATTACHED ONCE)
// ==========================================
const attachedSocks = new WeakSet();

function attachGroup2Events(sock) {
    if (!sock || attachedSocks.has(sock)) return;
    attachedSocks.add(sock);

    // 1️⃣ MESSAGES.UPSERT (Burst Antilink + Antidelete Cache & Revoke)
    sock.ev.on('messages.upsert', async ({ messages }) => {
        if (!Array.isArray(messages) || !messages.length) return;

        // Process ALL messages in parallel (handles 20 links at once on the spot)
        await Promise.allSettled(messages.map(async (msg) => {
            if (!msg?.message || !msg?.key?.remoteJid) return;
            const from = msg.key.remoteJid;
            const m = unwrapMsg(msg.message);

            // --- A. ANTIDELETE REVOKE DETECTION ---
            if (m?.protocolMessage?.type === 0 && db.antidelete.enabled) {
                const revokedId = m.protocolMessage.key?.id;
                const cached = revokedId ? msgCache.get(revokedId) : null;
                if (!cached) return;
                msgCache.delete(revokedId);

                const senderJid = cached.key.participant || cached.key.remoteJid;
                if (isBotJid(sock, senderJid)) return;

                let destJid = from;
                if (db.antidelete.mode === 'sudo') {
                    const ownerNum = cleanDigits(config.ownerNumber);
                    destJid = ownerNum ? `${ownerNum}@s.whatsapp.net` : from;
                } else if (db.antidelete.mode === 'jid' && db.antidelete.targetJid) {
                    destJid = db.antidelete.targetJid;
                }

                const senderNum = cleanDigits(senderJid);
                const header =
                    `*🗑️ ᴀɴᴛɪ-ᴅᴇʟᴇᴛᴇ ʀᴇᴄᴏᴠᴇʀᴇᴅ*\n` +
                    `*ꜰʀᴏᴍ:* @${senderNum}\n` +
                    `*ᴄʜᴀᴛ:* ${from.endsWith('@g.us') ? from : 'DM'}\n`;

                const cm = cached.message;
                try {
                    if (cm.conversation || cm.extendedTextMessage?.text) {
                        const txt = cm.conversation || cm.extendedTextMessage.text;
                        await sock.sendMessage(destJid, {
                            text: `${header}\n*ᴍᴇꜱꜱᴀɢᴇ:*\n${txt}${NORA_FOOTER}`,
                            mentions: [senderJid]
                        });
                    } else if (cm.imageMessage) {
                        const stream = await downloadContentFromMessage(cm.imageMessage, 'image');
                        const chunks = [];
                        for await (const c of stream) chunks.push(c);
                        await sock.sendMessage(destJid, {
                            image: Buffer.concat(chunks),
                            caption: `${header}${cm.imageMessage.caption ? `\n*ᴄᴀᴘᴛɪᴏɴ:* ${cm.imageMessage.caption}` : ''}${NORA_FOOTER}`,
                            mentions: [senderJid]
                        });
                    } else if (cm.videoMessage) {
                        const stream = await downloadContentFromMessage(cm.videoMessage, 'video');
                        const chunks = [];
                        for await (const c of stream) chunks.push(c);
                        await sock.sendMessage(destJid, {
                            video: Buffer.concat(chunks),
                            caption: `${header}${cm.videoMessage.caption ? `\n*ᴄᴀᴘᴛɪᴏɴ:* ${cm.videoMessage.caption}` : ''}${NORA_FOOTER}`,
                            mentions: [senderJid]
                        });
                    } else if (cm.audioMessage) {
                        const stream = await downloadContentFromMessage(cm.audioMessage, 'audio');
                        const chunks = [];
                        for await (const c of stream) chunks.push(c);
                        await sock.sendMessage(destJid, { text: `${header}*ᴛʏᴘᴇ:* Audio/Voice${NORA_FOOTER}`, mentions: [senderJid] });
                        await sock.sendMessage(destJid, {
                            audio: Buffer.concat(chunks),
                            mimetype: cm.audioMessage.mimetype || 'audio/ogg; codecs=opus',
                            ptt: Boolean(cm.audioMessage.ptt)
                        });
                    } else if (cm.stickerMessage) {
                        const stream = await downloadContentFromMessage(cm.stickerMessage, 'sticker');
                        const chunks = [];
                        for await (const c of stream) chunks.push(c);
                        await sock.sendMessage(destJid, { text: `${header}*ᴛʏᴘᴇ:* Sticker${NORA_FOOTER}`, mentions: [senderJid] });
                        await sock.sendMessage(destJid, { sticker: Buffer.concat(chunks) });
                    }
                } catch {}
                return;
            }

            // Cache non-bot messages for antidelete
            if (db.antidelete.enabled && !msg.key.fromMe) {
                cacheMessage(msg);
            }

            // --- B. ANTILINK SPOT DELETE + WARN / KICK ---
            if (!from.endsWith('@g.us') || msg.key.fromMe) return;
            const gCfg = db.groups[from];
            if (!gCfg?.antilink?.enabled) return;

            const text = extractText(msg);
            if (!matchesAntilink(text, gCfg.antilink.filter)) return;

            const senderJid = msg.key.participant || msg.participant || '';
            if (!senderJid || isBotJid(sock, senderJid) || isOwnerOrSudo(senderJid)) return;

            const { isBotAdmin, isUserAdmin } = await getAdminStatus(sock, from, senderJid);
            if (!isBotAdmin || isUserAdmin) return;

            // 1. Delete EVERY violating message immediately (even 20 in a row)
            await sock.sendMessage(from, { delete: msg.key }).catch(() => {});

            // 2. Cooldown for warn/kick/notice so spammer isn't spammed back 20x
            const lockKey = `${from}:${cleanDigits(senderJid)}`;
            const now = Date.now();
            if (actionCooldown.has(lockKey) && now - actionCooldown.get(lockKey) < 5000) return;
            actionCooldown.set(lockKey, now);

            const action = gCfg.antilink.action || 'delete';
            const userNum = cleanDigits(senderJid);

            if (action === 'kick') {
                await sock.sendMessage(from, {
                    text: `🚫 *@${userNum} removed!* (${gCfg.antilink.filter.toUpperCase()} links are not allowed)${NORA_FOOTER}`,
                    mentions: [senderJid]
                }).catch(() => {});
                await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
            } else if (action === 'warn') {
                gCfg.warns = gCfg.warns || {};
                const wKey = cleanDigits(senderJid);
                gCfg.warns[wKey] = (gCfg.warns[wKey] || 0) + 1;
                const count = gCfg.warns[wKey];
                saveDB();

                if (count >= 3) {
                    delete gCfg.warns[wKey];
                    saveDB();
                    await sock.sendMessage(from, {
                        text: `🚫 *@${userNum} reached 3/3 warnings and was kicked!*${NORA_FOOTER}`,
                        mentions: [senderJid]
                    }).catch(() => {});
                    await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
                } else {
                    await sock.sendMessage(from, {
                        text: `⚠️ *@${userNum} Warning (${count}/3):* ${gCfg.antilink.filter.toUpperCase()} links are not allowed!${NORA_FOOTER}`,
                        mentions: [senderJid]
                    }).catch(() => {});
                }
            } else {
                await sock.sendMessage(from, {
                    text: `🗑️ *@${userNum}*, ${gCfg.antilink.filter.toUpperCase()} links are not allowed here!${NORA_FOOTER}`,
                    mentions: [senderJid]
                }).catch(() => {});
            }
        }));
    });

    // 2️⃣ GROUP-PARTICIPANTS.UPDATE (Antipromote & Antidemote)
    sock.ev.on('group-participants.update', async (update) => {
        try {
            const { id: groupJid, author, participants, action } = update || {};
            if (!groupJid || !author || !Array.isArray(participants) || !participants.length) return;
            if (action !== 'promote' && action !== 'demote') return;

            const gCfg = db.groups[groupJid];
            if (!gCfg) return;
            if (action === 'promote' && !gCfg.antipromote) return;
            if (action === 'demote' && !gCfg.antidemote) return;

            // Ignore if bot or owner/sudo did the action
            if (isBotJid(sock, author) || isOwnerOrSudo(author)) return;

            const { isBotAdmin } = await getAdminStatus(sock, groupJid, author);
            if (!isBotAdmin) return;

            // Filter out bot/owner from targets just in case
            const targets = participants.filter(p => !isBotJid(sock, p));
            if (!targets.length) return;

            if (action === 'promote') {
                // Demote author + demote promoted target(s) back to member
                const toDemote = [...new Set([author, ...targets])];
                await sock.groupParticipantsUpdate(groupJid, toDemote, 'demote').catch(() => {});
                await sock.sendMessage(groupJid, {
                    text:
                        `🛡️ *ᴀɴᴛɪ-ᴘʀᴏᴍᴏᴛᴇ ᴛʀɪɢɢᴇʀᴇᴅ*\n` +
                        `• @${cleanDigits(author)} tried to promote ${targets.map(t => '@' + cleanDigits(t)).join(', ')}\n` +
                        `• Both demoted back to member.${NORA_FOOTER}`,
                    mentions: toDemote
                }).catch(() => {});
            } else if (action === 'demote') {
                // Demote author + re-promote demoted target(s) back to admin
                await sock.groupParticipantsUpdate(groupJid, [author], 'demote').catch(() => {});
                await sock.groupParticipantsUpdate(groupJid, targets, 'promote').catch(() => {});
                await sock.sendMessage(groupJid, {
                    text:
                        `🛡️ *ᴀɴᴛɪ-ᴅᴇᴍᴏᴛᴇ ᴛʀɪɢɢᴇʀᴇᴅ*\n` +
                        `• @${cleanDigits(author)} tried to demote ${targets.map(t => '@' + cleanDigits(t)).join(', ')}\n` +
                        `• @${cleanDigits(author)} demoted & ${targets.map(t => '@' + cleanDigits(t)).join(', ')} restored as admin.${NORA_FOOTER}`,
                    mentions: [author, ...targets]
                }).catch(() => {});
            }
        } catch {}
    });
}

// ==========================================
// 🧩 COMMANDS EXPORT
// ==========================================
const commands = [
    // 1. ANTILINK
    {
        command: 'antilink',
        aliases: ['alink'],
        category: 'group',
        async execute(sock, msg, args, { reply, isOwner, sender, prefix }) {
            attachGroup2Events(sock);
            const from = msg.key.remoteJid;
            if (!from.endsWith('@g.us')) return reply('⚠️ *This command works only in groups!*');

            const { isUserAdmin, isBotAdmin } = await getAdminStatus(sock, from, sender);
            if (!isUserAdmin && !isOwner) return reply('⚠️ *Only Group Admins can use this command!*');
            if (!isBotAdmin) return reply('⚠️ *Make me a Group Admin first!*');

            const gCfg = getGroupConfig(from);
            const tokens = args.map(a => a.toLowerCase());

            if (!tokens.length || tokens[0] === 'status') {
                return reply(
                    `*🔗 ᴀɴᴛɪʟɪɴᴋ ꜱᴛᴀᴛᴜꜱ*\n` +
                    `• *ꜱᴛᴀᴛᴇ:* ${gCfg.antilink.enabled ? 'ON ✅' : 'OFF ❌'}\n` +
                    `• *ꜰɪʟᴛᴇʀ:* ${gCfg.antilink.filter.toUpperCase()}\n` +
                    `• *ᴀᴄᴛɪᴏɴ:* ${gCfg.antilink.action.toUpperCase()}\n\n` +
                    `_Usage:_\n` +
                    `• \`${prefix}antilink on whatsapp / facebook / instagram / all\`\n` +
                    `• \`${prefix}antilink on kick / warn / delete\`\n` +
                    `• \`${prefix}antilink off\``
                );
            }

            if (tokens.includes('off')) {
                gCfg.antilink.enabled = false;
                saveDB();
                return reply('❌ *ᴀɴᴛɪʟɪɴᴋ ᴅɪꜱᴀʙʟᴇᴅ*');
            }

            const validFilters = ['whatsapp', 'facebook', 'instagram', 'all'];
            const validActions = ['delete', 'warn', 'kick'];

            if (tokens.includes('on')) gCfg.antilink.enabled = true;

            for (const t of tokens) {
                if (validFilters.includes(t)) {
                    gCfg.antilink.filter = t;
                    gCfg.antilink.enabled = true;
                }
                if (validActions.includes(t)) {
                    gCfg.antilink.action = t;
                    gCfg.antilink.enabled = true;
                }
            }

            saveDB();
            return reply(
                `✅ *ᴀɴᴛɪʟɪɴᴋ ᴜᴘᴅᴀᴛᴇᴅ*\n` +
                `• *ꜱᴛᴀᴛᴇ:* ${gCfg.antilink.enabled ? 'ON ✅' : 'OFF ❌'}\n` +
                `• *ꜰɪʟᴛᴇʀ:* ${gCfg.antilink.filter.toUpperCase()}\n` +
                `• *ᴀᴄᴛɪᴏɴ:* ${gCfg.antilink.action.toUpperCase()}`
            );
        }
    },

    // 2. ANTIPROMOTE
    {
        command: 'antipromote',
        aliases: ['apromote'],
        category: 'group',
        async execute(sock, msg, args, { reply, isOwner, sender, prefix }) {
            attachGroup2Events(sock);
            const from = msg.key.remoteJid;
            if (!from.endsWith('@g.us')) return reply('⚠️ *This command works only in groups!*');

            const { isUserAdmin, isBotAdmin } = await getAdminStatus(sock, from, sender);
            if (!isUserAdmin && !isOwner) return reply('⚠️ *Only Group Admins can use this command!*');
            if (!isBotAdmin) return reply('⚠️ *Make me a Group Admin first!*');

            const gCfg = getGroupConfig(from);
            const opt = (args[0] || '').toLowerCase();

            if (opt === 'on') {
                gCfg.antipromote = true;
                saveDB();
                return reply('✅ *ᴀɴᴛɪ-ᴘʀᴏᴍᴏᴛᴇ ᴇɴᴀʙʟᴇᴅ*\n_Unauthorized promotions will demote both users._');
            }
            if (opt === 'off') {
                gCfg.antipromote = false;
                saveDB();
                return reply('❌ *ᴀɴᴛɪ-ᴘʀᴏᴍᴏᴛᴇ ᴅɪꜱᴀʙʟᴇᴅ*');
            }
            return reply(`*🛡️ ᴀɴᴛɪ-ᴘʀᴏᴍᴏᴛᴇ:* ${gCfg.antipromote ? 'ON ✅' : 'OFF ❌'}\n_Usage: ${prefix}antipromote on / off_`);
        }
    },

    // 3. ANTIDEMOTE
    {
        command: 'antidemote',
        aliases: ['ademote'],
        category: 'group',
        async execute(sock, msg, args, { reply, isOwner, sender, prefix }) {
            attachGroup2Events(sock);
            const from = msg.key.remoteJid;
            if (!from.endsWith('@g.us')) return reply('⚠️ *This command works only in groups!*');

            const { isUserAdmin, isBotAdmin } = await getAdminStatus(sock, from, sender);
            if (!isUserAdmin && !isOwner) return reply('⚠️ *Only Group Admins can use this command!*');
            if (!isBotAdmin) return reply('⚠️ *Make me a Group Admin first!*');

            const gCfg = getGroupConfig(from);
            const opt = (args[0] || '').toLowerCase();

            if (opt === 'on') {
                gCfg.antidemote = true;
                saveDB();
                return reply('✅ *ᴀɴᴛɪ-ᴅᴇᴍᴏᴛᴇ ᴇɴᴀʙʟᴇᴅ*\n_Unauthorized demotions will demote the actor & restore the victim._');
            }
            if (opt === 'off') {
                gCfg.antidemote = false;
                saveDB();
                return reply('❌ *ᴀɴᴛɪ-ᴅᴇᴍᴏᴛᴇ ᴅɪꜱᴀʙʟᴇᴅ*');
            }
            return reply(`*🛡️ ᴀɴᴛɪ-ᴅᴇᴍᴏᴛᴇ:* ${gCfg.antidemote ? 'ON ✅' : 'OFF ❌'}\n_Usage: ${prefix}antidemote on / off_`);
        }
    },

    // 4. ANTIDELETE
    {
        command: 'antidelete',
        aliases: ['adelete'],
        category: 'group',
        async execute(sock, msg, args, { reply, isOwner, prefix }) {
            attachGroup2Events(sock);
            if (!isOwner) return reply('⚠️ *Only Bot Owner/Sudo can configure Anti-Delete!*');

            const opt = (args[0] || '').trim().toLowerCase();

            if (!opt || opt === 'status') {
                return reply(
                    `*🗑️ ᴀɴᴛɪ-ᴅᴇʟᴇᴛᴇ ꜱᴛᴀᴛᴜꜱ*\n` +
                    `• *ꜱᴛᴀᴛᴇ:* ${db.antidelete.enabled ? 'ON ✅' : 'OFF ❌'}\n` +
                    `• *ᴍᴏᴅᴇ:* ${db.antidelete.mode.toUpperCase()}\n` +
                    (db.antidelete.mode === 'jid' ? `• *ᴛᴀʀɢᴇᴛ:* ${db.antidelete.targetJid}\n` : '') +
                    `\n_Usage:_\n` +
                    `• \`${prefix}antidelete chat\`\n` +
                    `• \`${prefix}antidelete sudo\`\n` +
                    `• \`${prefix}antidelete <number or jid>\`\n` +
                    `• \`${prefix}antidelete off\``
                );
            }

            if (opt === 'off') {
                db.antidelete.enabled = false;
                saveDB();
                return reply('❌ *ᴀɴᴛɪ-ᴅᴇʟᴇᴛᴇ ᴅɪꜱᴀʙʟᴇᴅ*');
            }

            if (opt === 'chat') {
                db.antidelete = { enabled: true, mode: 'chat', targetJid: '' };
                saveDB();
                return reply('✅ *ᴀɴᴛɪ-ᴅᴇʟᴇᴛᴇ:* ON (Mode: **CHAT** — sends back in same chat)');
            }

            if (opt === 'sudo') {
                db.antidelete = { enabled: true, mode: 'sudo', targetJid: '' };
                saveDB();
                return reply('✅ *ᴀɴᴛɪ-ᴅᴇʟᴇᴛᴇ:* ON (Mode: **SUDO** — sends to Owner DM)');
            }

            // Custom JID or Phone Number
            let target = args[0].trim();
            if (!target.includes('@')) {
                const digits = cleanDigits(target);
                if (digits.length < 7) return reply('⚠️ *Provide a valid phone number or JID!*');
                target = `${digits}@s.whatsapp.net`;
            }

            db.antidelete = { enabled: true, mode: 'jid', targetJid: target };
            saveDB();
            return reply(`✅ *ᴀɴᴛɪ-ᴅᴇʟᴇᴛᴇ:* ON (Mode: **JID**)\n• *ᴛᴀʀɢᴇᴛ:* \`${target}\``);
        }
    }
];

commands.init = attachGroup2Events;
module.exports = commands;