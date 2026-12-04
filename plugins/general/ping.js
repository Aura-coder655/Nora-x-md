module.exports = {
    command: 'ping',
    aliases: ['speed', 'latency'],
    category: 'general',
    execute: async (sock, msg, args, { from }) => {
        const start = Date.now();
        const pingMsg = await sock.sendMessage(from, {
            text: '◌ _ɴᴏʀᴀ ᴘɪɴɢɪɴɢ..._'
        }, { quoted: msg });

        const latency = Date.now() - start;

        await sock.sendMessage(from, {
            text: `⚡ *ɴᴏʀᴀ ʟᴀᴛᴇɴᴄʏ:* ${latency} ᴍꜱ`,
            edit: pingMsg.key
        });
    }
};