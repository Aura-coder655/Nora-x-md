const axios = require('axios');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const API_BASE = 'https://kiraxmd-api.onrender.com';
const NORA_FOOTER = '\n\n_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ_';

function unwrapMsg(m) {
    if (!m) return null;
    if (m.ephemeralMessage) return unwrapMsg(m.ephemeralMessage.message);
    if (m.viewOnceMessage) return unwrapMsg(m.viewOnceMessage.message);
    if (m.viewOnceMessageV2) return unwrapMsg(m.viewOnceMessageV2.message);
    if (m.viewOnceMessageV2Extension) return unwrapMsg(m.viewOnceMessageV2Extension.message);
    if (m.documentWithCaptionMessage) return unwrapMsg(m.documentWithCaptionMessage.message);
    return m;
}

async function getImageUrlOrUploadToUguu(msg, rawArgsText = '') {
    const urlMatch = rawArgsText.match(/https?:\/\/[^\s]+/i);
    if (urlMatch) return urlMatch[0];

    const rawQuoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quoted = unwrapMsg(rawQuoted);
    const selfMsg = unwrapMsg(msg.message);

    const imageMsg = quoted?.imageMessage || selfMsg?.imageMessage;
    if (imageMsg) {
        const stream = await downloadContentFromMessage(imageMsg, 'image');
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const buffer = Buffer.concat(chunks);

        const form = new FormData();
        form.append('files[]', new Blob([buffer]), `nora_${Date.now()}.jpg`);

        const res = await fetch('https://uguu.se/upload', {
            method: 'POST',
            body: form,
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(30000)
        });
        const data = await res.json();
        if (data?.success && data?.files?.[0]?.url) {
            return data.files[0].url;
        }
        throw new Error('Failed to upload image to Uguu.');
    }

    const qText = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
    const qUrl = qText.match(/https?:\/\/[^\s]+/i);
    if (qUrl) return qUrl[0];

    return null;
}

module.exports = [
    // 1. REMOVEBG
    {
        command: 'removebg',
        aliases: ['rbg', 'rmbg', 'nobg'],
        category: 'utility',
        async execute(sock, msg, args, { reply, footerText }) {
            const from = msg.key.remoteJid;
            await sock.sendMessage(from, { react: { text: '🔍', key: msg.key } });

            try {
                const imgUrl = await getImageUrlOrUploadToUguu(msg, args.join(' ').trim());
                if (!imgUrl) {
                    await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                    return reply('⚠️ *Reply to an image or provide a valid Image URL!*');
                }

                const { data } = await axios.get(`${API_BASE}/api/removebg?url=${encodeURIComponent(imgUrl)}`, { timeout: 45000 });
                if (!data?.status || !data?.result?.removed_bg) {
                    throw new Error('Could not remove background from the image.');
                }

                const base64Data = data.result.removed_bg.replace(/^data:image\/\w+;base64,/, '');
                const imageBuffer = Buffer.from(base64Data, 'base64');

                await sock.sendMessage(from, {
                    image: imageBuffer,
                    caption: `*◈ ɴᴏʀᴀ ʀᴇᴍᴏᴠᴇ-ʙɢ*\n*⚡ ʙᴀᴄᴋɢʀᴏᴜɴᴅ ʀᴇᴍᴏᴠᴇᴅ ✓*` + (footerText || NORA_FOOTER)
                }, { quoted: msg });

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (e) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ꜰᴀɪʟᴇᴅ:* ${e.message}`);
            }
        }
    },

    // 2. OCR
    {
        command: 'ocr',
        aliases: ['img2text', 'readimg'],
        category: 'utility',
        async execute(sock, msg, args, { reply, footerText, prefix }) {
            const from = msg.key.remoteJid;
            const rawText = args.join(' ').trim();
            const langArg = args.find(a => /^[a-z]{3}$/i.test(a) && !/^https?:/i.test(a)) || 'eng';

            await sock.sendMessage(from, { react: { text: '🔍', key: msg.key } });

            try {
                const imgUrl = await getImageUrlOrUploadToUguu(msg, rawText);
                if (!imgUrl) {
                    await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                    return reply(`⚠️ *Reply to an image or provide an Image URL!*\n_Ex: ${prefix || '.'}ocr (reply to photo)_`);
                }

                const { data } = await axios.get(
                    `${API_BASE}/api/ocr?url=${encodeURIComponent(imgUrl)}&lang=${encodeURIComponent(langArg)}`,
                    { timeout: 60000 }
                );
                if (!data?.status || !data?.result?.text) {
                    throw new Error('No text detected in the image.');
                }

                const out =
                    `*◈ ɴᴏʀᴀ ᴏᴄʀ*\n` +
                    `*ʟᴀɴɢ:* ${data.result.language || langArg} • *ᴄᴏɴꜰɪᴅᴇɴᴄᴇ:* ${data.result.confidence ?? 'N/A'}%\n\n` +
                    `${data.result.text.trim()}` +
                    (footerText || NORA_FOOTER);

                await sock.sendMessage(from, { text: out }, { quoted: msg });
                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (e) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ᴏᴄʀ ꜰᴀɪʟᴇᴅ:* ${e.message}`);
            }
        }
    },

    // 3. UPSCALE
    {
        command: 'upscale',
        aliases: ['hd', 'enhance', 'remini'],
        category: 'utility',
        async execute(sock, msg, args, { reply, footerText, prefix }) {
            const from = msg.key.remoteJid;
            await sock.sendMessage(from, { react: { text: '✨', key: msg.key } });

            try {
                const imgUrl = await getImageUrlOrUploadToUguu(msg, args.join(' ').trim());
                if (!imgUrl) {
                    await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                    return reply(`⚠️ *Reply to an image or provide an Image URL!*\n_Ex: ${prefix || '.'}upscale (reply to photo)_`);
                }

                const { data } = await axios.get(`${API_BASE}/api/upscale?url=${encodeURIComponent(imgUrl)}`, { timeout: 90000 });
                if (!data?.status || !data?.result?.upscaled) {
                    throw new Error('Failed to upscale image.');
                }

                const res = data.result;
                const caption =
                    `*◈ ɴᴏʀᴀ ʜᴅ ᴜᴘꜱᴄᴀʟᴇ*\n` +
                    `*⚡ ꜱᴄᴀʟᴇ:* ${res.scale || 2}x • *⏱️ ᴛɪᴍᴇ:* ${res.time_taken || 'N/A'}` +
                    (footerText || NORA_FOOTER);

                await sock.sendMessage(from, {
                    image: { url: res.upscaled },
                    caption
                }, { quoted: msg });

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (e) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ᴜᴘꜱᴄᴀʟᴇ ꜰᴀɪʟᴇᴅ:* ${e.message}`);
            }
        }
    },

    // 4. WEATHER
    {
        command: 'weather',
        aliases: ['wthr', 'forecast'],
        category: 'utility',
        async execute(sock, msg, args, { reply, footerText, prefix }) {
            const from = msg.key.remoteJid;
            const city = args.join(' ').trim();
            if (!city) {
                return reply(`⚠️ *Provide a city name!*\n_Ex: ${prefix || '.'}weather kollam_`);
            }

            await sock.sendMessage(from, { react: { text: '🌤️', key: msg.key } });

            try {
                const { data } = await axios.get(
                    `${API_BASE}/api/weather?city=${encodeURIComponent(city)}&days=7`,
                    { timeout: 30000 }
                );
                if (!data?.status || !data?.result?.current) {
                    throw new Error('Weather data not found.');
                }

                const { location: loc, current: cur, forecast = [] } = data.result;
                let text =
                    `*🌤️ ᴡᴇᴀᴛʜᴇʀ — ${loc.name}, ${loc.region || loc.country}*\n\n` +
                    `*ᴄᴏɴᴅɪᴛɪᴏɴ:* ${cur.condition}\n` +
                    `*ᴛᴇᴍᴘ:* ${cur.temp_c}°C (Feels like ${cur.feels_like_c}°C)\n` +
                    `*ʜᴜᴍɪᴅɪᴛʏ:* ${cur.humidity_percent}%\n` +
                    `*ᴡɪɴᴅ:* ${cur.wind_kmh} km/h\n` +
                    `*ᴘʀᴇꜱꜱᴜʀᴇ:* ${cur.pressure_hpa} hPa\n`;

                if (forecast.length) {
                    text += `\n*📅 ꜰᴏʀᴇᴄᴀꜱᴛ:*\n`;
                    forecast.slice(0, 5).forEach(f => {
                        text += `• *${f.date}:* ${f.condition.trim()} (${f.min_temp_c}°C - ${f.max_temp_c}°C)\n`;
                    });
                }

                await sock.sendMessage(from, { text: text.trim() + (footerText || NORA_FOOTER) }, { quoted: msg });
                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (e) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ᴡᴇᴀᴛʜᴇʀ ꜰᴀɪʟᴇᴅ:* ${e.message}`);
            }
        }
    }
];