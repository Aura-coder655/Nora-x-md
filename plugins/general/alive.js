module.exports = {
    command: 'alive',
    aliases: ['on', 'status'],
    category: 'general',
    execute: async (sock, msg, args, { from, sender, config }) => {
        const uptime = process.uptime();
        const h = Math.floor(uptime / 3600).toString().padStart(2, '0');
        const m = Math.floor((uptime % 3600) / 60).toString().padStart(2, '0');
        const s = Math.floor(uptime % 60).toString().padStart(2, '0');
        const uptimeStr = `${h}ʜ ${m}ᴍ ${s}s`;

        const dateStr = new Date().toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });

        const ownerName = config?.settings?.ownerName || 'ᴍᴀᴅʜᴀᴠ';
        const targetJid = sender || msg.key.participant || msg.key.remoteJid;
        const userNum = String(targetJid || '').split('@')[0].split(':')[0];

        const aliveMsg =
            `*🦋 ɴᴏʀᴀ x ᴍᴅ ɪꜱ ᴀʟɪᴠᴇ 🦋*\n\n` +
            `ʜᴇʏ @${userNum} ✨\n\n` +
            `*📅 ᴅᴀᴛᴇ   : ${dateStr}*\n` +
            `*⏳ ᴜᴘᴛɪᴍᴇ : ${uptimeStr}*\n` +
            `*👨‍💻 ᴏᴡɴᴇʀ  : ${ownerName.toUpperCase()}*`;

        await sock.sendMessage(from, { react: { text: '✨', key: msg.key } });
        await sock.sendMessage(
            from,
            { text: aliveMsg, mentions: [targetJid] },
            { quoted: msg }
        );
    }
};