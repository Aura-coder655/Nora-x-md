const log = (step, msg) => {
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    console.log(`[${time}] [${step}] : ${msg}`);
};

function unwrapQuoted(m) {
    if (!m) return null;
    if (m.ephemeralMessage) return unwrapQuoted(m.ephemeralMessage.message);
    if (m.viewOnceMessage) return unwrapQuoted(m.viewOnceMessage.message);
    if (m.viewOnceMessageV2) return unwrapQuoted(m.viewOnceMessageV2.message);
    return m;
}

async function resolveForwardTarget(sock, raw) {
    const input = String(raw || '').trim();
    if (!input) return null;

    // 1. WhatsApp Channel Link
    const chMatch = input.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i);
    if (chMatch) {
        if (typeof sock.newsletterMetadata !== 'function') throw new Error('Channel forwarding not supported in this Baileys version.');
        const meta = await sock.newsletterMetadata('invite', chMatch[1]);
        if (!meta?.id) throw new Error('Invalid or inaccessible Channel link.');
        return meta.id;
    }

    // 2. WhatsApp Group Invite Link
    const grpMatch = input.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/i);
    if (grpMatch) {
        const info = await sock.groupGetInviteInfo(grpMatch[1]);
        if (!info?.id) throw new Error('Invalid Group invite link.');
        return info.id;
    }

    // 3. Direct JID (@s.whatsapp.net / @g.us / @newsletter)
    if (input.includes('@')) return input;

    // 4. Phone Number
    const digits = input.replace(/[^0-9]/g, '');
    if (digits.length >= 7) return `${digits}@s.whatsapp.net`;

    return null;
}

module.exports = [
    // ==========================================
    // 🚫 1. BAN COMMAND 
    // ==========================================
    {
        command: 'ban',
        aliases: ['botban'],
        category: 'owner',
        async execute(sock, msg, args, { reply, isOwner, senderNumber }) {
            if (!isOwner && !global.sudoUsers.includes(senderNumber)) return reply('⚠️ ᴛʜɪs ᴄᴏᴍᴍᴀɴᴅ ɪs ᴏɴʟʏ ꜰᴏʀ ᴛʜᴇ ᴏᴡɴᴇʀ ᴏʀ sᴜᴅᴏ!');

            let targetNum = null;
            const quotedMsg = msg.message?.extendedTextMessage?.contextInfo;

            if (quotedMsg && quotedMsg.participant) targetNum = quotedMsg.participant.split('@')[0].split(':')[0];
            else if (quotedMsg && quotedMsg.mentionedJid && quotedMsg.mentionedJid.length > 0) targetNum = quotedMsg.mentionedJid[0].split('@')[0].split(':')[0];
            else if (args.length > 0) targetNum = args.join('').replace(/[^0-9]/g, '');

            if (!targetNum || targetNum.length < 5) return reply('⚠️ ᴘʀᴏᴠɪᴅᴇ ᴀ ᴠᴀʟɪᴅ ᴜsᴇʀ ᴛᴏ ʙᴀɴ');
            if (isOwner && targetNum === senderNumber) return reply('⚠️ ʏᴏᴜ ᴄᴀɴɴᴏᴛ ʙᴀɴ ʏᴏᴜʀsᴇʟꜰ!');
            if (global.bannedUsers.includes(targetNum)) return reply(`ℹ️ @${targetNum} ɪs ᴀʟʀᴇᴀᴅʏ ʙᴀɴɴᴇᴅ!`);

            global.bannedUsers.push(targetNum);
            global.saveDB();

            log('BOT-BAN', `User banned: ${targetNum}`);
            await sock.sendMessage(msg.key.remoteJid, { text: `✅ ɴᴏʀᴀ ʙᴀɴɴᴇᴅ @${targetNum} sᴜᴄᴄᴇssꜰᴜʟʟʏ!`, mentions: [`${targetNum}@s.whatsapp.net`] }, { quoted: msg });
        }
    },

    // ==========================================
    // ✨ 2. UNBAN COMMAND
    // ==========================================
    {
        command: 'unban',
        aliases: ['botunban'],
        category: 'owner',
        async execute(sock, msg, args, { reply, isOwner, senderNumber }) {
            if (!isOwner && !global.sudoUsers.includes(senderNumber)) return reply('⚠️ ᴛʜɪs ᴄᴏᴍᴍᴀɴᴅ ɪs ᴏɴʟʏ ꜰᴏʀ ᴛʜᴇ ᴏᴡɴᴇʀ ᴏʀ sᴜᴅᴏ!');

            let targetNum = null;
            const quotedMsg = msg.message?.extendedTextMessage?.contextInfo;

            if (quotedMsg && quotedMsg.participant) targetNum = quotedMsg.participant.split('@')[0].split(':')[0];
            else if (quotedMsg && quotedMsg.mentionedJid && quotedMsg.mentionedJid.length > 0) targetNum = quotedMsg.mentionedJid[0].split('@')[0].split(':')[0];
            else if (args.length > 0) targetNum = args.join('').replace(/[^0-9]/g, '');

            if (!targetNum) return reply('⚠️ ᴘʀᴏᴠɪᴅᴇ ᴀ ᴠᴀʟɪᴅ ᴜsᴇʀ ᴛᴏ ᴜɴʙᴀɴ!');

            const index = global.bannedUsers.indexOf(targetNum);
            if (index > -1) {
                global.bannedUsers.splice(index, 1);
                global.saveDB();

                log('BOT-UNBAN', `User unbanned: ${targetNum}`);
                await sock.sendMessage(msg.key.remoteJid, { text: `✅ ɴᴏʀᴀ ᴜɴʙᴀɴɴᴇᴅ @${targetNum} sᴜᴄᴄᴇssꜰᴜʟʟʏ!`, mentions: [`${targetNum}@s.whatsapp.net`] }, { quoted: msg });
            } else {
                await sock.sendMessage(msg.key.remoteJid, { text: `ℹ️ @${targetNum} ɪs ɴᴏᴛ ɪɴ ᴛʜᴇ ʙᴀɴɴᴇᴅ ʟɪsᴛ.`, mentions: [`${targetNum}@s.whatsapp.net`] }, { quoted: msg });
            }
        }
    },

    // ==========================================
    // 👑 3. ADD SUDO
    // ==========================================
    {
        command: 'addsudo',
        category: 'owner',
        async execute(sock, msg, args, { reply, isOwner }) {
            if (!isOwner) return reply('⚠️ ᴏɴʟʏ ᴛʜᴇ ᴍᴀɪɴ ᴏᴡɴᴇʀ ᴄᴀɴ ᴜsᴇ ᴛʜɪs!');

            let targetNum = null;
            const quotedMsg = msg.message?.extendedTextMessage?.contextInfo;

            if (quotedMsg && quotedMsg.participant) targetNum = quotedMsg.participant.split('@')[0].split(':')[0];
            else if (quotedMsg && quotedMsg.mentionedJid && quotedMsg.mentionedJid.length > 0) targetNum = quotedMsg.mentionedJid[0].split('@')[0].split(':')[0];
            else if (args.length > 0) targetNum = args.join('').replace(/[^0-9]/g, '');

            if (!targetNum || targetNum.length < 5) return reply('⚠️ ᴘʀᴏᴠɪᴅᴇ ᴀ ᴠᴀʟɪᴅ ᴜsᴇʀ!');
            if (global.sudoUsers.includes(targetNum)) return reply('ℹ️ ᴜsᴇʀ ɪs ᴀʟʀᴇᴀᴅʏ ᴀ sᴜᴅᴏ!');

            global.sudoUsers.push(targetNum);
            global.saveDB();

            log('SUDO-ADD', `Added: ${targetNum}`);
            await sock.sendMessage(msg.key.remoteJid, { text: `✅ ɴᴏʀᴀ ᴀᴅᴅᴇᴅ @${targetNum} ᴀs sᴜᴅᴏ!`, mentions: [`${targetNum}@s.whatsapp.net`] }, { quoted: msg });
        }
    },

    // ==========================================
    // 🗑️ 4. DEL SUDO
    // ==========================================
    {
        command: 'delsudo',
        category: 'owner',
        async execute(sock, msg, args, { reply, isOwner }) {
            if (!isOwner) return reply('⚠️ ᴏɴʟʏ ᴛʜᴇ ᴍᴀɪɴ ᴏᴡɴᴇʀ ᴄᴀɴ ᴜsᴇ ᴛʜɪs!');

            let targetNum = null;
            const quotedMsg = msg.message?.extendedTextMessage?.contextInfo;

            if (quotedMsg && quotedMsg.participant) targetNum = quotedMsg.participant.split('@')[0].split(':')[0];
            else if (quotedMsg && quotedMsg.mentionedJid && quotedMsg.mentionedJid.length > 0) targetNum = quotedMsg.mentionedJid[0].split('@')[0].split(':')[0];
            else if (args.length > 0) targetNum = args.join('').replace(/[^0-9]/g, '');

            if (!targetNum) return reply('⚠️ ᴘʀᴏᴠɪᴅᴇ ᴀ ᴠᴀʟɪᴅ ᴜsᴇʀ!');

            const index = global.sudoUsers.indexOf(targetNum);
            if (index > -1) {
                global.sudoUsers.splice(index, 1);
                global.saveDB();

                log('SUDO-DEL', `Removed: ${targetNum}`);
                await sock.sendMessage(msg.key.remoteJid, { text: `✅ ɴᴏʀᴀ ʀᴇᴍᴏᴠᴇᴅ @${targetNum} ꜰʀᴏᴍ sᴜᴅᴏ!`, mentions: [`${targetNum}@s.whatsapp.net`] }, { quoted: msg });
            } else {
                reply(`ℹ️ ᴜsᴇʀ ɪs ɴᴏᴛ ᴀ sᴜᴅᴏ.`);
            }
        }
    },

    // ==========================================
    // 📋 5. LIST SUDO
    // ==========================================
    {
        command: 'listsudo',
        category: 'owner',
        async execute(sock, msg, args, { reply, isOwner, senderNumber }) {
            if (!isOwner && !global.sudoUsers.includes(senderNumber)) return reply('⚠️ ᴏɴʟʏ ᴏᴡɴᴇʀ/sᴜᴅᴏ ᴄᴀɴ ᴜsᴇ ᴛʜɪs!');
            if (global.sudoUsers.length === 0) return reply('ℹ️ ɴᴏ sᴜᴅᴏ ᴜsᴇʀs ꜰᴏᴜɴᴅ.');

            let listMsg = `*◈ ɴᴏʀᴀ sᴜᴅᴏ ʟɪsᴛ ◈*\n\n`;
            let mentions = [];

            global.sudoUsers.forEach((num, i) => {
                listMsg += `${i + 1}. @${num}\n`;
                mentions.push(`${num}@s.whatsapp.net`);
            });

            await sock.sendMessage(msg.key.remoteJid, { text: listMsg.trim(), mentions }, { quoted: msg });
        }
    },

    // ==========================================
    // ↪️ 6. FORWARD (Number / JID / Group Link / Channel Link)
    // ==========================================
    {
        command: 'forward',
        aliases: ['fwd', 'send'],
        category: 'owner',
        async execute(sock, msg, args, { reply, isOwner, senderNumber, prefix }) {
            if (!isOwner && !global.sudoUsers.includes(senderNumber)) {
                return reply('⚠️ ᴛʜɪs ᴄᴏᴍᴍᴀɴᴅ ɪs ᴏɴʟʏ ꜰᴏʀ ᴛʜᴇ ᴏᴡɴᴇʀ ᴏʀ sᴜᴅᴏ!');
            }

            const from = msg.key.remoteJid;
            const ctx = msg.message?.extendedTextMessage?.contextInfo;
            const quoted = unwrapQuoted(ctx?.quotedMessage);

            if (!quoted) {
                return reply(
                    `⚠️ *ʀᴇᴘʟʏ ᴛᴏ ᴀ ᴍᴇꜱꜱᴀɢᴇ ᴛᴏ ꜰᴏʀᴡᴀʀᴅ!*\n` +
                    `_Ex: ${prefix || '.'}forward 919876543210_\n` +
                    `_Ex: ${prefix || '.'}forward 120363xxx@g.us_\n` +
                    `_Ex: ${prefix || '.'}forward https://chat.whatsapp.com/xxx_\n` +
                    `_Ex: ${prefix || '.'}forward https://whatsapp.com/channel/xxx_`
                );
            }

            const rawTargets = args.join(' ').split(/[\s,]+/).filter(Boolean);
            if (!rawTargets.length) {
                return reply(`⚠️ *ᴘʀᴏᴠɪᴅᴇ ᴀ ɴᴜᴍʙᴇʀ, ᴊɪᴅ, ɢʀᴏᴜᴘ ʟɪɴᴋ, ᴏʀ ᴄʜᴀɴɴᴇʟ ʟɪɴᴋ!*`);
            }

            await sock.sendMessage(from, { react: { text: '↪️', key: msg.key } });

            const forwardObj = {
                key: {
                    remoteJid: from,
                    fromMe: false,
                    id: ctx.stanzaId || `FWD_${Date.now()}`,
                    participant: ctx.participant
                },
                message: quoted
            };

            let sentCount = 0;
            const errors = [];

            for (const raw of rawTargets) {
                try {
                    const targetJid = await resolveForwardTarget(sock, raw);
                    if (!targetJid) {
                        errors.push(`• \`${raw}\`: Invalid target`);
                        continue;
                    }
                    await sock.sendMessage(targetJid, { forward: forwardObj });
                    sentCount++;
                    log('FORWARD', `Forwarded to ${targetJid}`);
                } catch (err) {
                    errors.push(`• \`${raw}\`: ${err.message}`);
                }
            }

            await sock.sendMessage(from, { react: { text: sentCount > 0 ? '✅' : '❌', key: msg.key } });
            let statusMsg = `✅ *ꜰᴏʀᴡᴀʀᴅᴇᴅ ᴛᴏ ${sentCount}/${rawTargets.length} ᴛᴀʀɢᴇᴛ(ꜱ)!*`;
            if (errors.length) statusMsg += `\n\n*⚠️ ꜰᴀɪʟᴇᴅ:*\n${errors.join('\n')}`;
            reply(statusMsg);
        }
    }
];