const axios = require('axios');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const API_BASE = (process.env.KIRAXMD_API || 'https://kiraxmd-api.onrender.com').replace(/\/+$/, '');
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function unwrapMsg(m) {
    if (!m) return null;
    if (m.ephemeralMessage) return unwrapMsg(m.ephemeralMessage.message);
    if (m.viewOnceMessage) return unwrapMsg(m.viewOnceMessage.message);
    if (m.viewOnceMessageV2) return unwrapMsg(m.viewOnceMessageV2.message);
    if (m.documentWithCaptionMessage) return unwrapMsg(m.documentWithCaptionMessage.message);
    return m;
}

function getQuery(msg, args) {
    let query = args.join(' ').trim();
    if (!query) {
        const q = unwrapMsg(msg.message?.extendedTextMessage?.contextInfo?.quotedMessage);
        query = q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || '';
    }
    return query.trim();
}

async function streamToBuffer(stream) {
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks);
}

async function uploadImageForMath(buffer) {
    const blob = new Blob([buffer], { type: 'image/jpeg' });
    const fileName = `math_${Date.now()}.jpg`;

    // 1. Primary: Uguu.se
    try {
        const form = new FormData();
        form.append('files[]', blob, fileName);
        const res = await fetch('https://uguu.se/upload', {
            method: 'POST',
            body: form,
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(25000)
        });
        const data = await res.json();
        if (data?.success && data?.files?.[0]?.url) return data.files[0].url;
    } catch {}

    // 2. Fallback: Catbox.moe
    const form = new FormData();
    form.append('reqtype', 'fileupload');
    form.append('fileToUpload', blob, fileName);
    const res = await fetch('https://catbox.moe/user/api.php', {
        method: 'POST',
        body: form,
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(30000)
    });
    const text = (await res.text()).trim();
    if (res.ok && text.startsWith('http')) return text;

    throw new Error('Failed to upload image for MathGPT.');
}

async function fetchGpt4WithRetry(prompt, retries = 2) {
    const apiURL = `${API_BASE}/api/gpt4?prompt=${encodeURIComponent(prompt)}&model=5.6`;
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
        try {
            const { data } = await axios.get(apiURL, { timeout: 60000 });
            if (data?.status && data?.result) return String(data.result);
            throw new Error('Invalid API response');
        } catch (err) {
            if (attempt > retries) throw new Error(err.message || 'GPT-4 failed after retries.');
            await sleep(1000);
        }
    }
}

module.exports = [
    // 1. GPT-4 (model=5.6)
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
                await sock.sendMessage(from, { text: String(data.result).trim() }, { quoted: msg });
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
                await sock.sendMessage(from, { text: String(data.result).trim() }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ᴀɪ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    },

    // 4. DEEPSEEK
    {
        command: 'deepseek',
        aliases: ['ds', 'deepseekai'],
        category: 'ai',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const query = getQuery(msg, args);
            if (!query) {
                return reply(`⚠️ *Provide a prompt for DeepSeek!*\n_Ex: ${prefix || '.'}deepseek hey_`);
            }

            await sock.sendMessage(from, { react: { text: '🐋', key: msg.key } });
            try {
                const { data } = await axios.get(`${API_BASE}/api/deepseek?prompt=${encodeURIComponent(query)}`, { timeout: 60000 });
                const answer = data?.result?.response;
                if (!data?.status || !answer) throw new Error('DeepSeek did not return a response.');

                await sock.sendMessage(from, { react: { text: '✨', key: msg.key } });
                await sock.sendMessage(from, { text: String(answer).trim() }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ᴅᴇᴇᴘꜱᴇᴇᴋ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    },

    // 5. GEMINI
    {
        command: 'gemini',
        aliases: ['geminiai', 'bard'],
        category: 'ai',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const query = getQuery(msg, args);
            if (!query) {
                return reply(`⚠️ *Provide a prompt for Gemini!*\n_Ex: ${prefix || '.'}gemini heyy_`);
            }

            await sock.sendMessage(from, { react: { text: '💎', key: msg.key } });
            try {
                const { data } = await axios.get(`${API_BASE}/api/gemini?q=${encodeURIComponent(query)}`, { timeout: 60000 });
                if (!data?.status || !data?.result) throw new Error('Gemini did not return a response.');

                await sock.sendMessage(from, { react: { text: '✨', key: msg.key } });
                await sock.sendMessage(from, { text: String(data.result).trim() }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ɢᴇᴍɪɴɪ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    },

    // 6. MATHGPT (Text & Image Solver)
    {
        command: 'mathgpt',
        aliases: ['math', 'solve'],
        category: 'ai',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const p = prefix || '.';
            const root = unwrapMsg(msg.message);
            const quoted = unwrapMsg(root?.extendedTextMessage?.contextInfo?.quotedMessage);
            const imgNode = quoted?.imageMessage || root?.imageMessage || null;

            const query = args.join(' ').trim();
            const isUrl = /^https?:\/\/\S+/i.test(query);

            if (!query && !imgNode) {
                return reply(
                    `⚠️ *Provide a math problem or reply to a math image!*\n` +
                    `_Text: ${p}mathgpt 2+2_\n` +
                    `_Image: Reply to a math photo with ${p}mathgpt_`
                );
            }

            await sock.sendMessage(from, { react: { text: '🧮', key: msg.key } });
            try {
                let apiUrl;
                if (imgNode) {
                    const stream = await downloadContentFromMessage(imgNode, 'image');
                    const buf = await streamToBuffer(stream);
                    const imgUrl = await uploadImageForMath(buf);
                    apiUrl = `${API_BASE}/api/mathgpt?image=${encodeURIComponent(imgUrl)}` +
                        (query ? `&q=${encodeURIComponent(query)}` : '');
                } else if (isUrl) {
                    apiUrl = `${API_BASE}/api/mathgpt?image=${encodeURIComponent(query)}`;
                } else {
                    apiUrl = `${API_BASE}/api/mathgpt?q=${encodeURIComponent(query)}`;
                }

                const { data } = await axios.get(apiUrl, { timeout: 60000 });
                const answer = data?.result?.answer;
                if (!data?.status || !answer) throw new Error('MathGPT could not solve this problem.');

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
                await sock.sendMessage(from, { text: String(answer).trim() }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ᴍᴀᴛʜɢᴘᴛ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    },

    // 7. NOTEGPT
    {
        command: 'notegpt',
        aliases: ['note', 'notes'],
        category: 'ai',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const query = getQuery(msg, args);
            if (!query) {
                return reply(`⚠️ *Provide a topic for NoteGPT!*\n_Ex: ${prefix || '.'}notegpt tea_`);
            }

            await sock.sendMessage(from, { react: { text: '📝', key: msg.key } });
            try {
                const { data } = await axios.get(`${API_BASE}/api/notegpt?prompt=${encodeURIComponent(query)}`, { timeout: 60000 });
                const text = data?.result?.text;
                if (!data?.status || !text) throw new Error('NoteGPT did not return notes.');

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
                await sock.sendMessage(from, { text: String(text).trim() }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ɴᴏᴛᴇɢᴘᴛ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    },

    // 8. STORY AI
    {
        command: 'storyai',
        aliases: ['story', 'writestory'],
        category: 'ai',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const query = getQuery(msg, args);
            if (!query) {
                return reply(`⚠️ *Provide a topic for Story AI!*\n_Ex: ${prefix || '.'}storyai man_`);
            }

            await sock.sendMessage(from, { react: { text: '📖', key: msg.key } });
            try {
                const { data } = await axios.get(`${API_BASE}/api/storyai?text=${encodeURIComponent(query)}`, { timeout: 60000 });
                const story = data?.result?.story;
                if (!data?.status || !story) throw new Error('Story AI did not return a story.');

                await sock.sendMessage(from, { react: { text: '✨', key: msg.key } });
                await sock.sendMessage(from, { text: String(story).trim() }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ꜱᴛᴏʀʏᴀɪ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    },

    // 9. TALK AI
    {
        command: 'talkai',
        aliases: ['talk', 'chat'],
        category: 'ai',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const query = getQuery(msg, args);
            if (!query) {
                return reply(`⚠️ *Say something to Talk AI!*\n_Ex: ${prefix || '.'}talkai heyy_`);
            }

            await sock.sendMessage(from, { react: { text: '💬', key: msg.key } });
            try {
                const { data } = await axios.get(`${API_BASE}/api/talkai?q=${encodeURIComponent(query)}`, { timeout: 60000 });
                const response = data?.result?.response;
                if (!data?.status || !response) throw new Error('Talk AI did not return a response.');

                await sock.sendMessage(from, { react: { text: '✨', key: msg.key } });
                await sock.sendMessage(from, { text: String(response).trim() }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ ᴛᴀʟᴋᴀɪ ᴇʀʀᴏʀ: ${error.message}`);
            }
        }
    }
];