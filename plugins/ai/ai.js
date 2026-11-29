const axios = require('axios');

const API_BASE = 'https://kiraxmd-api.onrender.com';
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const MODELS = ['2.3', '4.3', '5.6', '8.8', '12', '98', '33'];

function getQuery(msg, args) {
    let query = args.join(' ').trim();
    if (!query) {
        const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        query = q?.conversation || q?.extendedTextMessage?.text || '';
    }
    return query.trim();
}

async function fetchGpt4WithRetry(prompt, retries = 2) {
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
        const randomModel = MODELS[Math.floor(Math.random() * MODELS.length)];
        const apiURL = `${API_BASE}/api/gpt4?prompt=${encodeURIComponent(prompt)}&model=${randomModel}`;
        try {
            const { data } = await axios.get(apiURL, { timeout: 60000 });
            if (data?.status && data?.result) return data.result;
            throw new Error('Invalid API response');
        } catch {
            if (attempt > retries) throw new Error('All models failed after retries.');
            await sleep(1000);
        }
    }
}

module.exports = [
    // 1. GPT-4
    {
        command: 'chatgpt4',
        aliases: ['gpt', 'gpt4'],
        category: 'ai',
        async execute(sock, msg, args, { reply }) {
            const from = msg.key.remoteJid;
            const query = getQuery(msg, args);
            if (!query) {
                return reply('⚠️ ᴡʜᴀᴛ ᴅᴏ ʏᴏᴜ ᴡᴀɴᴛ ᴛᴏ ᴀsᴋ?\n_ᴇxᴀᴍᴘʟᴇ: .ɢᴘᴛ ᴡʀɪᴛᴇ ᴀɴ ᴇꜱꜱᴀʏ ᴀʙᴏᴜᴛ ɪɴᴅɪᴀ_');
            }

            await sock.sendMessage(from, { react: { text: '🧠', key: msg.key } });
            try {
                let aiResponse = await fetchGpt4WithRetry(query, 2);
                aiResponse = aiResponse
                    .replace(/---\s*<Carousel[^>]*>[\s\S]*?<\/Carousel>/gi, '')
                    .replace(/<Carousel[^>]*>[\s\S]*?<\/Carousel>/gi, '')
                    .replace(/<Image[^>]*>/gi, '')
                    .replace(/<ElicitationsGroup[^>]*>[\s\S]*?<\/ElicitationsGroup>/gi, '')
                    .replace(/<Elicitation[^>]*>/gi, '')
                    .trim();

                await sock.sendMessage(from, { react: { text: '✨', key: msg.key } });
                await sock.sendMessage(from, { text: aiResponse }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ᴀɪ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    },

    // 2. CLAUDE
    {
        command: 'claude',
        aliases: ['claudeai'],
        category: 'ai',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const query = getQuery(msg, args);
            if (!query) {
                return reply(`⚠️ *Provide a prompt for Claude!*\n_Ex: ${prefix || '.'}claude essay about india_`);
            }

            await sock.sendMessage(from, { react: { text: '🤖', key: msg.key } });
            try {
                const { data } = await axios.get(`${API_BASE}/api/claude?text=${encodeURIComponent(query)}`, { timeout: 60000 });
                if (!data?.status || !data?.result) throw new Error('Claude did not return a response.');

                await sock.sendMessage(from, { react: { text: '✨', key: msg.key } });
                await sock.sendMessage(from, { text: data.result.trim() }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ᴄʟᴀᴜᴅᴇ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    },

    // 3. AI (GPT-3)
    {
        command: 'ai',
        aliases: ['gpt3', 'ask'],
        category: 'ai',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const query = getQuery(msg, args);
            if (!query) {
                return reply(`⚠️ *Ask something!*\n_Ex: ${prefix || '.'}ai hey_`);
            }

            await sock.sendMessage(from, { react: { text: '✨', key: msg.key } });
            try {
                const { data } = await axios.get(`${API_BASE}/api/ai?q=${encodeURIComponent(query)}`, { timeout: 60000 });
                if (!data?.status || !data?.result) throw new Error('AI did not return a response.');

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
                await sock.sendMessage(from, { text: data.result.trim() }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ᴀɪ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    }
];