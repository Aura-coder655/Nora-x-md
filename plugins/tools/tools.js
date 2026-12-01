const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const execFileAsync = promisify(execFile);
const API_BASE = (process.env.KIRAXMD_API || 'https://kiraxmd-api.onrender.com').replace(/\/+$/, '');
const NORA_FOOTER = '_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ_';

const log = (step, msg) => {
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    console.log(`[${time}] [TOOLS-${step}] : ${msg}`);
};

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function fetchWithRetry(url, tag, retries = 3, timeout = 30000) {
    let lastErr;
    for (let i = 1; i <= retries; i++) {
        try {
            log(tag, `API Attempt ${i}/${retries}...`);
            const { data } = await axios.get(url, { timeout });
            if (data && data.status && data.result) {
                return data;
            }
            throw new Error('Invalid API response format');
        } catch (err) {
            lastErr = err;
            log(`${tag}-RETRY`, `Attempt ${i} failed (${err.message})`);
            if (i < retries) await sleep(1200);
        }
    }
    throw new Error(lastErr?.message || 'API failed after 3 retries');
}

function unwrapBasic(m) {
    if (!m) return null;
    if (m.ephemeralMessage) return unwrapBasic(m.ephemeralMessage.message);
    if (m.documentWithCaptionMessage) return unwrapBasic(m.documentWithCaptionMessage.message);
    return m;
}

function unwrapAll(m) {
    if (!m) return null;
    if (m.ephemeralMessage) return unwrapAll(m.ephemeralMessage.message);
    if (m.viewOnceMessage) return unwrapAll(m.viewOnceMessage.message);
    if (m.viewOnceMessageV2) return unwrapAll(m.viewOnceMessageV2.message);
    if (m.viewOnceMessageV2Extension) return unwrapAll(m.viewOnceMessageV2Extension.message);
    if (m.documentWithCaptionMessage) return unwrapAll(m.documentWithCaptionMessage.message);
    return m;
}

async function downloadToTemp(mediaMsg, mediaType, ext) {
    const tempFile = path.join(os.tmpdir(), `nova_tool_${Date.now()}_${Math.floor(Math.random() * 10000)}.${ext}`);
    const stream = await downloadContentFromMessage(mediaMsg, mediaType);
    const writeStream = fs.createWriteStream(tempFile);
    await new Promise((resolve, reject) => {
        stream.pipe(writeStream);
        stream.on('error', reject);
        writeStream.on('finish', resolve);
        writeStream.on('error', reject);
    });
    return tempFile;
}

async function cleanup(...files) {
    for (const f of files) {
        if (f && await fs.pathExists(f)) await fs.remove(f).catch(() => {});
    }
}

async function convertToMp3Temp(inputPath) {
    const outPath = path.join(os.tmpdir(), `nova_shazam_${Date.now()}_${Math.floor(Math.random() * 10000)}.mp3`);
    await execFileAsync('ffmpeg', [
        '-y',
        '-i', inputPath,
        '-t', '25',
        '-vn',
        '-acodec', 'libmp3lame',
        '-ab', '128k',
        '-ar', '44100',
        outPath
    ]);
    return outPath;
}

// Primary: Catbox -> Fallback: Uguu (used by .url & .qr)
async function uploadMediaUrl(filePath, fileName) {
    const fileBuf = await fs.readFile(filePath);
    const blob = new Blob([fileBuf]);

    try {
        log('URL-CATBOX', 'Uploading to Catbox (1/1)...');
        const form = new FormData();
        form.append('reqtype', 'fileupload');
        form.append('fileToUpload', blob, fileName);

        const res = await fetch('https://catbox.moe/user/api.php', {
            method: 'POST',
            body: form,
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(20000)
        });
        const text = (await res.text()).trim();
        if (res.ok && text.startsWith('http')) {
            log('URL-CATBOX', `Success: ${text}`);
            return { url: text, host: 'Catbox' };
        }
        throw new Error(text || `HTTP ${res.status}`);
    } catch (err) {
        log('URL-CATBOX-FAIL', `Failed (${err.message}). Switching to Uguu...`);
    }

    for (let i = 1; i <= 3; i++) {
        try {
            log('URL-UGUU', `Uploading to Uguu (${i}/3)...`);
            const form = new FormData();
            form.append('files[]', blob, fileName);

            const res = await fetch('https://uguu.se/upload', {
                method: 'POST',
                body: form,
                headers: { 'User-Agent': 'Mozilla/5.0' },
                signal: AbortSignal.timeout(30000)
            });

            const data = await res.json();
            if (data?.success && data?.files?.[0]?.url) {
                log('URL-UGUU', `Success: ${data.files[0].url}`);
                return { url: data.files[0].url, host: 'Uguu' };
            }
            throw new Error('Invalid Uguu response');
        } catch (err) {
            log('URL-UGUU-RETRY', `Attempt ${i} failed: ${err.message}`);
            if (i < 3) await sleep(1200);
        }
    }

    throw new Error('Upload failed on both Catbox and Uguu.');
}

// Primary: Uguu -> Fallback: Catbox (used by .find)
async function uploadShazamMp3(filePath, fileName) {
    const fileBuf = await fs.readFile(filePath);
    const blob = new Blob([fileBuf], { type: 'audio/mpeg' });

    // 1. Primary: Uguu
    for (let i = 1; i <= 2; i++) {
        try {
            log('SHAZAM-UGUU', `Uploading MP3 to Uguu (${i}/2)...`);
            const form = new FormData();
            form.append('files[]', blob, fileName);

            const res = await fetch('https://uguu.se/upload', {
                method: 'POST',
                body: form,
                headers: { 'User-Agent': 'Mozilla/5.0' },
                signal: AbortSignal.timeout(30000)
            });

            const data = await res.json();
            if (data?.success && data?.files?.[0]?.url) {
                log('SHAZAM-UGUU', `Success: ${data.files[0].url}`);
                return { url: data.files[0].url, host: 'Uguu' };
            }
            throw new Error('Invalid Uguu response');
        } catch (err) {
            log('SHAZAM-UGUU-FAIL', `Attempt ${i} failed: ${err.message}`);
            if (i < 2) await sleep(1000);
        }
    }

    // 2. Fallback: Catbox
    log('SHAZAM-CATBOX', 'Switching to Catbox fallback...');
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
    if (res.ok && text.startsWith('http')) {
        log('SHAZAM-CATBOX', `Success: ${text}`);
        return { url: text, host: 'Catbox' };
    }

    throw new Error('MP3 upload failed on both Uguu and Catbox.');
}

const LANG_MAP = {
    ml: 'Malayalam', malayalam: 'ml',
    en: 'English', english: 'en',
    hi: 'Hindi', hindi: 'hi',
    ta: 'Tamil', tamil: 'ta',
    te: 'Telugu', telugu: 'te',
    kn: 'Kannada', kannada: 'kn',
    ar: 'Arabic', arabic: 'ar',
    ja: 'Japanese', japanese: 'ja',
    ko: 'Korean', korean: 'ko',
    'zh-cn': 'Chinese', chinese: 'zh-CN', zh: 'zh-CN',
    es: 'Spanish', spanish: 'es',
    fr: 'French', french: 'fr',
    de: 'German', german: 'de',
    ru: 'Russian', russian: 'ru',
    pt: 'Portuguese', portuguese: 'pt',
    it: 'Italian', italian: 'it',
    tr: 'Turkish', turkish: 'tr',
    id: 'Indonesian', indonesian: 'id',
    ur: 'Urdu', urdu: 'ur',
    bn: 'Bengali', bengali: 'bn',
    ne: 'Nepali', nepali: 'ne', nepal: 'ne'
};

const VALID_CODES = {
    ml: 'Malayalam', en: 'English', hi: 'Hindi', ta: 'Tamil', te: 'Telugu',
    kn: 'Kannada', ar: 'Arabic', ja: 'Japanese', ko: 'Korean', 'zh-CN': 'Chinese',
    es: 'Spanish', fr: 'French', de: 'German', ru: 'Russian', pt: 'Portuguese',
    it: 'Italian', tr: 'Turkish', id: 'Indonesian', ur: 'Urdu', bn: 'Bengali', ne: 'Nepali'
};

function resolveLangCode(input) {
    if (!input) return null;
    const key = input.toLowerCase().trim();
    if (key === 'zh-cn') return 'zh-CN';
    if (VALID_CODES[key]) return key;
    if (LANG_MAP[key] && VALID_CODES[LANG_MAP[key]]) return LANG_MAP[key];
    return null;
}

module.exports = [
    // 🖼️ 1. GETPP
    {
        command: 'getpp',
        aliases: ['pp', 'dp'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix, sender }) {
            const from = msg.key.remoteJid;
            const ctx = msg.message?.extendedTextMessage?.contextInfo;

            let targetJid = null;

            if (args.length > 0) {
                const digits = args.join('').replace(/[^0-9]/g, '');
                if (digits.length >= 7) {
                    targetJid = `${digits}@s.whatsapp.net`;
                }
            } else if (ctx?.mentionedJid?.length > 0) {
                targetJid = ctx.mentionedJid[0];
            } else if (ctx?.participant) {
                targetJid = ctx.participant;
            } else {
                targetJid = sender;
            }

            if (!targetJid) {
                return reply(`⚠️ *ᴘʀᴏᴠɪᴅᴇ ᴀ ᴠᴀʟɪᴅ ɴᴜᴍʙᴇʀ!*\n_ᴇx: ${prefix}getpp 919876543210_`);
            }

            log('GETPP', `Fetching PP for: ${targetJid}`);
            await sock.sendMessage(from, { react: { text: '🔍', key: msg.key } });

            try {
                let ppUrl = null;
                for (let i = 1; i <= 3; i++) {
                    try {
                        ppUrl = await sock.profilePictureUrl(targetJid, 'image');
                        if (ppUrl) break;
                    } catch (err) {
                        log('GETPP-RETRY', `Attempt ${i}/3 failed: ${err.message}`);
                        if (i === 3) throw err;
                        await sleep(800);
                    }
                }

                await sock.sendMessage(from, {
                    image: { url: ppUrl },
                    caption: `*👤 ᴘʀᴏꜰɪʟᴇ ᴘɪᴄᴛᴜʀᴇ*\n*ɴᴜᴍʙᴇʀ:* +${targetJid.split('@')[0]}\n\n${NORA_FOOTER}`
                }, { quoted: msg });

                log('GETPP-SUCCESS', `Sent PP for ${targetJid}`);
                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                log('GETPP-ERR', err.message);
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply('❌ *ᴄᴏᴜʟᴅ ɴᴏᴛ ꜰᴇᴛᴄʜ ᴘᴘ:* User has no profile picture or privacy is restricted.');
            }
        }
    },

    // 📱 2. QR
    {
        command: 'qr',
        aliases: ['qrcode', 'qrscan'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const rawQuoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
            const quoted = unwrapAll(rawQuoted);
            const query = args.join(' ').trim();

            const isRepliedImage = Boolean(quoted?.imageMessage);
            const isImageUrl = /^https?:\/\/.+\.(png|jpe?g|webp|jfif|gif)(\?.*)?$/i.test(query) || /^https?:\/\/.+\/cdn\/.+/i.test(query);

            if (!query && !isRepliedImage) {
                return reply(
                    `⚠️ *ᴘʀᴏᴠɪᴅᴇ ᴛᴇxᴛ ᴏʀ ʀᴇᴘʟʏ ᴛᴏ ᴀ ǫʀ ɪᴍᴀɢᴇ!*\n` +
                    `_ɢᴇɴᴇʀᴀᴛᴇ: ${prefix}qr hello_\n` +
                    `_ꜱᴄᴀɴ: ${prefix}qr <image_url> (or reply to QR image)_`
                );
            }

            await sock.sendMessage(from, { react: { text: '⏳', key: msg.key } });
            let tempPath = null;

            try {
                if (isRepliedImage || isImageUrl) {
                    let scanUrl = query;

                    if (isRepliedImage) {
                        log('QR-SCAN', 'Downloading replied QR image...');
                        tempPath = await downloadToTemp(quoted.imageMessage, 'image', 'jpg');
                        const uploaded = await uploadMediaUrl(tempPath, `qr_${Date.now()}.jpg`);
                        scanUrl = uploaded.url;
                    }

                    log('QR-SCAN', `Scanning QR from: ${scanUrl}`);
                    const apiUrl = `${API_BASE}/api/qr?action=generate&url=${encodeURIComponent(scanUrl)}`;
                    const data = await fetchWithRetry(apiUrl, 'QR-SCAN', 3);

                    if (!data.result?.text) throw new Error('No QR code detected in image.');

                    log('QR-SCAN-SUCCESS', `Decoded: ${data.result.text}`);
                    await sock.sendMessage(from, {
                        text: `╭━━〔 ǫʀ ꜱᴄᴀɴɴᴇʀ 〕━━╮\n┃\n┃  ${data.result.text}\n┃\n╰━━━━━━━━━━━━━━━━━╯\n\n${NORA_FOOTER}`
                    }, { quoted: msg });

                    await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
                    return;
                }

                log('QR-GEN', `Generating QR for: ${query}`);
                const apiUrl = `${API_BASE}/api/qr?action=generate&text=${encodeURIComponent(query)}`;
                const data = await fetchWithRetry(apiUrl, 'QR-GEN', 3);

                let imgPayload;
                if (data.result?.base64) {
                    const b64 = data.result.base64.replace(/^data:image\/\w+;base64,/, '');
                    imgPayload = Buffer.from(b64, 'base64');
                } else if (data.result?.image_url) {
                    imgPayload = { url: data.result.image_url };
                } else {
                    throw new Error('QR image data missing');
                }

                await sock.sendMessage(from, {
                    image: imgPayload,
                    caption: `*◈ ǫʀ ɢᴇɴᴇʀᴀᴛᴇᴅ*\n*ᴅᴀᴛᴀ:* ${query}\n\n${NORA_FOOTER}`
                }, { quoted: msg });

                log('QR-GEN-SUCCESS', 'QR sent successfully!');
                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                log('QR-ERR', err.message);
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ǫʀ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            } finally {
                await cleanup(tempPath);
            }
        }
    },

    // 🔗 3. TINYURL
    {
        command: 'tinyurl',
        aliases: ['tiny', 'short', 'shorten'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            let url = args[0]?.trim();

            if (!url) {
                const rawQuoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
                const qText = rawQuoted?.conversation || rawQuoted?.extendedTextMessage?.text || '';
                const match = qText.match(/https?:\/\/[^\s]+/);
                if (match) url = match[0];
            }

            if (!url) {
                return reply(`⚠️ *ᴘʀᴏᴠɪᴅᴇ ᴀ ᴜʀʟ ᴛᴏ ꜱʜᴏʀᴛᴇɴ!*\n_ᴇx: ${prefix}tinyurl https://youtube.com/..._`);
            }

            if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

            log('TINYURL', `Shortening: ${url}`);
            await sock.sendMessage(from, { react: { text: '🔗', key: msg.key } });

            try {
                const apiUrl = `${API_BASE}/api/tinyurl?url=${encodeURIComponent(url)}`;
                const data = await fetchWithRetry(apiUrl, 'TINYURL', 3);

                log('TINYURL-SUCCESS', `Short URL: ${data.result.short_url}`);
                await sock.sendMessage(from, {
                    text: `*🔗 ᴛɪɴʏᴜʀʟ ꜱʜᴏʀᴛᴇɴᴇʀ*\n\n*ꜱʜᴏʀᴛ ᴜʀʟ:* ${data.result.short_url}\n*ᴏʀɪɡɪɴᴀʟ:* ${data.result.original_url}\n\n${NORA_FOOTER}`
                }, { quoted: msg });

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                log('TINYURL-ERR', err.message);
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ᴛɪɴʏᴜʀʟ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            }
        }
    },

    // 🌐 4. TRANSLATE
    {
        command: 'translate',
        aliases: ['tr', 'trt'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;

            if (!args.length || args[0].toLowerCase() === 'list' || args[0].toLowerCase() === 'langs') {
                const langLines = Object.entries(VALID_CODES)
                    .map(([code, name]) => `┃  ◈ \`${code}\` : ${name}`)
                    .join('\n');

                return reply(
                    `╭━━〔 ᴛʀᴀɴꜱʟᴀᴛᴇ ʟᴀɴɢᴜᴀɢᴇꜱ 〕━━╮\n` +
                    `${langLines}\n` +
                    `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                    `_ᴜꜱᴀɢᴇ: ${prefix}tr ml hello_\n` +
                    `_ᴏʀ ʀᴇᴘʟʏ ᴛᴏ ᴀ ᴍᴇꜱꜱᴀɢᴇ ᴡɪᴛʜ: ${prefix}tr ml_`
                );
            }

            const targetCode = resolveLangCode(args[0]);
            if (!targetCode) {
                return reply(`⚠️ *ɪɴᴠᴀʟɪᴅ ʟᴀɴɢᴜᴀɢᴇ ᴄᴏᴅᴇ!* ᴛʏᴘᴇ \`${prefix}tr list\` ᴛᴏ ꜱᴇᴇ ᴀᴠᴀɪʟᴀʙʟᴇ ʟᴀɴɢᴜᴀɢᴇꜱ.`);
            }

            let textToTranslate = args.slice(1).join(' ').trim();
            if (!textToTranslate) {
                const rawQuoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
                const q = unwrapAll(rawQuoted);
                textToTranslate = q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || q?.videoMessage?.caption || '';
            }

            if (!textToTranslate) {
                return reply(`⚠️ *ᴘʀᴏᴠɪᴅᴇ ᴛᴇxᴛ ᴏʀ ʀᴇᴘʟʏ ᴛᴏ ᴀ ᴍᴇꜱꜱᴀɢᴇ!*\n_ᴇx: ${prefix}tr ${targetCode} hey tell about india_`);
            }

            log('TRANSLATE', `Translating to [${targetCode}]...`);
            await sock.sendMessage(from, { react: { text: '🌐', key: msg.key } });

            try {
                const apiUrl = `${API_BASE}/api/translate?text=${encodeURIComponent(textToTranslate)}&to=${encodeURIComponent(targetCode)}`;
                const data = await fetchWithRetry(apiUrl, 'TRANSLATE', 3);

                const res = data.result;
                log('TRANSLATE-SUCCESS', `${res.from} -> ${res.to}`);

                await sock.sendMessage(from, {
                    text:
                        `*🌐 ᴛʀᴀɴꜱʟᴀᴛɪᴏɴ (${(res.from || 'auto').toUpperCase()} ➔ ${VALID_CODES[targetCode]})*\n\n` +
                        `${res.translated_text}\n\n${NORA_FOOTER}`
                }, { quoted: msg });

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                log('TRANSLATE-ERR', err.message);
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ᴛʀᴀɴꜱʟᴀᴛᴇ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            }
        }
    },

    // ☁️ 5. URL
    {
        command: 'url',
        aliases: ['tourl', 'upload'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const rawQuoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
            const target = unwrapAll(rawQuoted) || unwrapAll(msg.message);

            let mediaMsg = null, mediaType = null, ext = 'bin', fileName = null;

            if (target?.imageMessage) {
                mediaMsg = target.imageMessage; mediaType = 'image'; ext = 'jpg';
            } else if (target?.videoMessage) {
                mediaMsg = target.videoMessage; mediaType = 'video'; ext = 'mp4';
            } else if (target?.audioMessage) {
                mediaMsg = target.audioMessage; mediaType = 'audio'; ext = target.audioMessage.ptt ? 'ogg' : 'mp3';
            } else if (target?.stickerMessage) {
                mediaMsg = target.stickerMessage; mediaType = 'sticker'; ext = 'webp';
            } else if (target?.documentMessage) {
                mediaMsg = target.documentMessage; mediaType = 'document';
                fileName = target.documentMessage.fileName || `file_${Date.now()}.bin`;
                ext = path.extname(fileName).replace('.', '') || 'bin';
            }

            if (!mediaMsg) {
                return reply(`⚠️ *ʀᴇᴘʟʏ ᴛᴏ ᴀɴ ɪᴍᴀɢᴇ, ᴠɪᴅᴇᴏ, ᴀᴜᴅɪᴏ, ꜱᴛɪᴄᴋᴇʀ, ᴏʀ ᴅᴏᴄᴜᴍᴇɴᴛ ᴡɪᴛʜ ${prefix}url*`);
            }

            log('URL-START', `Preparing ${mediaType} for upload...`);
            await sock.sendMessage(from, { react: { text: '☁️', key: msg.key } });

            let tempPath = null;
            try {
                tempPath = await downloadToTemp(mediaMsg, mediaType, ext);
                const finalName = fileName || `nora_${Date.now()}.${ext}`;
                const sizeMB = ((await fs.stat(tempPath)).size / (1024 * 1024)).toFixed(2);

                const uploaded = await uploadMediaUrl(tempPath, finalName);

                await sock.sendMessage(from, {
                    text:
                        `*☁️ ᴍᴇᴅɪᴀ ᴜᴘʟᴏᴀᴅᴇᴅ (${uploaded.host})*\n\n` +
                        `*ᴜʀʟ:* ${uploaded.url}\n` +
                        `*ꜱɪᴢᴇ:* ${sizeMB} ᴍʙ\n\n${NORA_FOOTER}`
                }, { quoted: msg });

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                log('URL-ERR', err.message);
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ᴜᴘʟᴏᴀᴅ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            } finally {
                await cleanup(tempPath);
            }
        }
    },

   // 👁️ 6. VV
    {
        command: 'vv',
        aliases: ['viewonce', 'rvo', 'reveal'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
            const stanzaId = contextInfo?.stanzaId;

            // Check RAM cache first (has intact url + mediaKey), fallback to quotedMessage
            const cachedMsg = stanzaId && global.vvCache?.get(stanzaId);
            const rawQuoted = cachedMsg || contextInfo?.quotedMessage;

            if (!rawQuoted) {
                return reply(`⚠️ *ʀᴇᴘʟʏ ᴛᴏ ᴀ ᴠɪᴇᴡ-ᴏɴᴄᴇ ɪᴍᴀɢᴇ, ᴠɪᴅᴇᴏ, ᴏʀ ᴠᴏɪᴄᴇ ɴᴏᴛᴇ ᴡɪᴛʜ ${prefix}vv*`);
            }

            log('VV-SOURCE', cachedMsg ? `Loaded from vvCache (ID: ${stanzaId})` : 'Loaded from quotedMessage');

            // Deep unwrap nested ephemeral / viewOnce wrappers
            let unwrapped = unwrapBasic(rawQuoted);
            let isViewOnceWrapper = false;

            while (unwrapped) {
                if (unwrapped.ephemeralMessage?.message) {
                    unwrapped = unwrapped.ephemeralMessage.message;
                } else if (unwrapped.viewOnceMessage?.message) {
                    isViewOnceWrapper = true;
                    unwrapped = unwrapped.viewOnceMessage.message;
                } else if (unwrapped.viewOnceMessageV2?.message) {
                    isViewOnceWrapper = true;
                    unwrapped = unwrapped.viewOnceMessageV2.message;
                } else if (unwrapped.viewOnceMessageV2Extension?.message) {
                    isViewOnceWrapper = true;
                    unwrapped = unwrapped.viewOnceMessageV2Extension.message;
                } else {
                    break;
                }
            }

            let mediaMsg = null, mediaType = null, ext = 'bin';

            if (unwrapped?.imageMessage && (isViewOnceWrapper || unwrapped.imageMessage.viewOnce)) {
                mediaMsg = unwrapped.imageMessage; mediaType = 'image'; ext = 'jpg';
            } else if (unwrapped?.videoMessage && (isViewOnceWrapper || unwrapped.videoMessage.viewOnce)) {
                mediaMsg = unwrapped.videoMessage; mediaType = 'video'; ext = 'mp4';
            } else if (unwrapped?.audioMessage && (isViewOnceWrapper || unwrapped.audioMessage.viewOnce)) {
                mediaMsg = unwrapped.audioMessage; mediaType = 'audio'; ext = 'ogg';
            }

            if (!mediaMsg) {
                log('VV-SKIP', `Not a view-once message. Keys: ${Object.keys(unwrapped || {}).join(', ')}`);
                return reply('⚠️ *ᴛʜᴀᴛ ɪꜱ ɴᴏᴛ ᴀ ᴠɪᴇᴡ-ᴏɴᴄᴇ ᴍᴇꜱꜱᴀɢᴇ!*');
            }

            const hasUrl = Boolean(mediaMsg.url);
            const hasDirectPath = Boolean(mediaMsg.directPath);
            const hasMediaKey = Boolean(mediaMsg.mediaKey);

            log('VV-DEBUG', `Type: ${mediaType} | url: ${hasUrl} | directPath: ${hasDirectPath} | mediaKey: ${hasMediaKey}`);

            if (!hasUrl && !hasDirectPath) {
                log('VV-ERR', 'Media URL & directPath missing (sent before bot started, already opened, or stripped by WA).');
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                return reply('⚠️ *ᴠɪᴇᴡ-ᴏɴᴄᴇ ᴍᴇᴅɪᴀ ᴇxᴘɪʀᴇᴅ ᴏʀ ɴᴏᴛ ᴄᴀᴄʜᴇᴅ!*\n_Note: Only view-once messages received while Nora is online can be recovered if WhatsApp strips the link._');
            }

            if (!hasMediaKey) {
                log('VV-ERR', 'MediaKey missing — cannot decrypt view-once media.');
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                return reply('⚠️ *ᴄᴀɴɴᴏᴛ ᴅᴇᴄʀʏᴘᴛ ᴛʜɪꜱ ᴠɪᴇᴡ-ᴏɴᴄᴇ ᴍᴇᴅɪᴀ (ᴍɪꜱꜱɪɴɢ ᴍᴇᴅɪᴀ ᴋᴇʏ).*');
            }

            log('VV-START', `Revealing view-once ${mediaType}...`);
            await sock.sendMessage(from, { react: { text: '👁️', key: msg.key } });

            let tempPath = null;
            try {
                tempPath = await downloadToTemp(mediaMsg, mediaType, ext);
                const origCap = mediaMsg.caption ? `${mediaMsg.caption}\n\n${NORA_FOOTER}` : NORA_FOOTER;

                if (mediaType === 'image') {
                    await sock.sendMessage(from, { image: { url: tempPath }, caption: origCap }, { quoted: msg });
                } else if (mediaType === 'video') {
                    await sock.sendMessage(from, { video: { url: tempPath }, mimetype: 'video/mp4', caption: origCap }, { quoted: msg });
                } else if (mediaType === 'audio') {
                    await sock.sendMessage(from, {
                        audio: { url: tempPath },
                        mimetype: mediaMsg.mimetype || 'audio/ogg; codecs=opus',
                        ptt: Boolean(mediaMsg.ptt)
                    }, { quoted: msg });
                }

                log('VV-SUCCESS', `View-once ${mediaType} revealed!`);
                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                log('VV-ERR', `${err.message}`);
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ᴠᴠ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            } finally {
                await cleanup(tempPath);
            }
        }
    },

    // 📸 7. SS
    {
        command: 'ss',
        aliases: ['fullss', 'screenshot', 'ssweb'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            let url = args[0]?.trim();

            if (!url) {
                const rawQuoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
                const qText = rawQuoted?.conversation || rawQuoted?.extendedTextMessage?.text || '';
                const match = qText.match(/https?:\/\/[^\s]+/);
                if (match) url = match[0];
            }

            if (!url) {
                return reply(`⚠️ *ᴘʀᴏᴠɪᴅᴇ ᴀ ᴡᴇʙꜱɪᴛᴇ ᴜʀʟ!*\n_ᴇx: ${prefix}ss https://google.com_`);
            }

            if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

            log('SS-START', `Capturing screenshot for: ${url}`);
            await sock.sendMessage(from, { react: { text: '📸', key: msg.key } });

            try {
                const apiUrl = `${API_BASE}/api/fullss?url=${encodeURIComponent(url)}`;
                const data = await fetchWithRetry(apiUrl, 'SS', 3, 45000);

                log('SS-SUCCESS', `Screenshot URL: ${data.result.image_url}`);
                await sock.sendMessage(from, {
                    image: { url: data.result.image_url },
                    caption: `*📸 ᴡᴇʙ ꜱᴄʀᴇᴇɴꜱʜᴏᴛ*\n*ᴜʀʟ:* ${data.result.target_url || url}\n\n${NORA_FOOTER}`
                }, { quoted: msg });

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                log('SS-ERR', err.message);
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ꜱᴄʀᴇᴇɴꜱʜᴏᴛ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            }
        }
    },

    // 📜 8. LATIN
    {
        command: 'latin',
        aliases: ['latinquote', 'latinsaying'],
        category: 'tools',
        async execute(sock, msg, args, { reply }) {
            const from = msg.key.remoteJid;
            await sock.sendMessage(from, { react: { text: '📜', key: msg.key } });

            try {
                const data = await fetchWithRetry(`${API_BASE}/api/latin`, 'LATIN', 3);
                const r = data.result;
                await sock.sendMessage(from, {
                    text:
                        `*📜 ʟᴀᴛɪɴ ᴘʜʀᴀꜱᴇ (#${r.id})*\n\n` +
                        `*“${r.latin}”*\n` +
                        `_ᴍᴇᴀɴɪɴɢ:_ ${r.meaning}\n\n${NORA_FOOTER}`
                }, { quoted: msg });

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ʟᴀᴛɪɴ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            }
        }
    },

    // 📦 9. APK DOWNLOADER
    {
        command: 'apk',
        aliases: ['apkdl', 'app'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const query = args.join(' ').trim();

            if (!query) {
                return reply(`⚠️ *ᴘʀᴏᴠɪᴅᴇ ᴀɴ ᴀᴘᴘ ɴᴀᴍᴇ!*\n_ᴇx: ${prefix || '.'}apk whatsapp_`);
            }

            await sock.sendMessage(from, { react: { text: '📦', key: msg.key } });

            try {
                const apiUrl = `${API_BASE}/api/apk?q=${encodeURIComponent(query)}`;
                const data = await fetchWithRetry(apiUrl, 'APK', 3, 45000);
                const r = data.result;

                if (!r?.download_link) {
                    throw new Error('APK download link not found.');
                }

                const safeName = String(r.name || query).replace(/[\\/:*?"<>|]/g, '').trim();

                await sock.sendMessage(from, {
                    document: { url: r.download_link },
                    mimetype: 'application/vnd.android.package-archive',
                    fileName: `${safeName}.apk`,
                    caption:
                        `*📦 ɴᴏʀᴀ ᴀᴘᴋ ᴅᴏᴡɴʟᴏᴀᴅᴇʀ*\n\n` +
                        `*ᴀᴘᴘ:* ${r.name || query}\n` +
                        `*ꜱɪᴢᴇ:* ${r.size || 'N/A'}\n\n${NORA_FOOTER}`
                }, { quoted: msg });

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ᴀᴘᴋ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            }
        }
    },

    // 🎶 10. LYRICS
    {
        command: 'lyrics',
        aliases: ['ly', 'lyric', 'songlyrics'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix, footerText }) {
            const from = msg.key.remoteJid;
            const query = args.join(' ').trim();
            const p = prefix || '.';

            if (!query) {
                return reply(
                    `⚠️ *ᴘʀᴏᴠɪᴅᴇ ᴀ ꜱᴏɴɢ ɴᴀᴍᴇ!*\n` +
                    `_Ex: ${p}lyrics alone pt ll_\n` +
                    `_Ex: ${p}lyrics koodappirannor_`
                );
            }

            await sock.sendMessage(from, { react: { text: '🎵', key: msg.key } });

            try {
                const apiUrl = `${API_BASE}/api/lyrics?q=${encodeURIComponent(query)}`;
                const data = await fetchWithRetry(apiUrl, 'LYRICS', 3);
                const res = data.result;

                if (!res?.lyrics) {
                    throw new Error('Lyrics not found for this song.');
                }

                const title = res.title || query;
                const artist = res.artist || 'Unknown Artist';
                const album = res.album ? `\n*💿 ᴀʟʙᴜᴍ:* ${res.album}` : '';
                const duration = res.duration ? `\n*⏱️ ᴅᴜʀᴀᴛɪᴏɴ:* ${res.duration}` : '';
                const lyricsText = String(res.lyrics).trim();

                const body =
                    `*🎶 ɴᴏʀᴀ ʟʏʀɪᴄꜱ*\n` +
                    `━━━━━━━━━━━━━━━━━━\n` +
                    `*🎵 ᴛɪᴛʟᴇ:* ${title}\n` +
                    `*🎤 ᴀʀᴛɪꜱᴛ:* ${artist}` +
                    `${album}${duration}\n` +
                    `━━━━━━━━━━━━━━━━━━\n\n` +
                    `${lyricsText}\n\n` +
                    (footerText || NORA_FOOTER);

                await sock.sendMessage(from, { text: body }, { quoted: msg });
                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ʟʏʀɪᴄꜱ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            }
        }
    },

    // 🎧 11. SONG FINDER (SHAZAM)
    {
        command: 'find',
        aliases: ['shazam', 'whatsong', 'songfind', 'identify'],
        category: 'tools',
        async execute(sock, msg, args, { reply, prefix, footerText }) {
            const from = msg.key.remoteJid;
            const p = prefix || '.';
            const rawQuoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
            const quoted = unwrapAll(rawQuoted);

            let mediaMsg = null;
            let mediaType = null;
            let ext = 'mp3';
            let isVideo = false;

            if (quoted?.videoMessage) {
                mediaMsg = quoted.videoMessage;
                mediaType = 'video';
                ext = 'mp4';
                isVideo = true;
            } else if (quoted?.audioMessage) {
                mediaMsg = quoted.audioMessage;
                mediaType = 'audio';
                ext = quoted.audioMessage.ptt ? 'ogg' : 'mp3';
            } else if (quoted?.documentMessage) {
                const mime = String(quoted.documentMessage.mimetype || '');
                if (mime.startsWith('video/')) {
                    mediaMsg = quoted.documentMessage;
                    mediaType = 'document';
                    ext = 'mp4';
                    isVideo = true;
                } else if (mime.startsWith('audio/')) {
                    mediaMsg = quoted.documentMessage;
                    mediaType = 'document';
                    ext = 'mp3';
                }
            }

            if (!mediaMsg) {
                return reply(
                    `⚠️ *ʀᴇᴘʟʏ ᴛᴏ ᴀ ᴠɪᴅᴇᴏ, ᴀᴜᴅɪᴏ, ᴏʀ ᴠᴏɪᴄᴇ ɴᴏᴛᴇ!*\n` +
                    `_ᴇx: ʀᴇᴘʟʏ ᴛᴏ ᴀ ʀᴇᴇʟ/ꜱᴏɴɢ ᴡɪᴛʜ \`${p}find\`_`
                );
            }

            log('FIND-START', `Processing ${mediaType} for Shazam...`);
            await sock.sendMessage(from, { react: { text: '🎧', key: msg.key } });

            let tempRaw = null;
            let tempMp3 = null;

            try {
                tempRaw = await downloadToTemp(mediaMsg, mediaType, ext);
                let uploadPath = tempRaw;

                try {
                    tempMp3 = await convertToMp3Temp(tempRaw);
                    uploadPath = tempMp3;
                } catch (convErr) {
                    if (isVideo) throw new Error('FFmpeg MP3 conversion failed: ' + convErr.message);
                    log('FIND-CONV-WARN', `Using direct audio (${convErr.message})`);
                }

                const uploaded = await uploadShazamMp3(uploadPath, `track_${Date.now()}.mp3`);
                const apiUrl = `${API_BASE}/api/shazam?url=${encodeURIComponent(uploaded.url)}`;
                const data = await fetchWithRetry(apiUrl, 'SHAZAM', 3, 45000);
                const r = data.result;

                if (!r?.title) {
                    throw new Error('Song could not be recognized.');
                }

                const genres = Array.isArray(r.genres) && r.genres.length ? r.genres.join(', ') : null;
                const infoLines = [
                    `*🎵 ᴛɪᴛʟᴇ:* ${r.title}`,
                    r.artist ? `*🎤 ᴀʀᴛɪꜱᴛ:* ${r.artist}` : null,
                    r.album ? `*💿 ᴀʟʙᴜᴍ:* ${r.album}` : null,
                    r.duration ? `*⏱️ ᴅᴜʀᴀᴛɪᴏɴ:* ${r.duration}` : null,
                    r.release_date ? `*📅 ʀᴇʟᴇᴀꜱᴇᴅ:* ${r.release_date}` : null,
                    r.label ? `*🏷️ ʟᴀʙᴇʟ:* ${r.label}` : null,
                    genres ? `*🎼 ɢᴇɴʀᴇ:* ${genres}` : null
                ].filter(Boolean).join('\n');

                const caption =
                    `*🎧 ɴᴏʀᴀ ꜱᴏɴɢ ꜰɪɴᴅᴇʀ*\n` +
                    `━━━━━━━━━━━━━━━━━━\n` +
                    `${infoLines}\n` +
                    `━━━━━━━━━━━━━━━━━━\n` +
                    `_💡 Tip: Type \`${p}lyrics ${r.title}\` for lyrics!_\n\n` +
                    (footerText || NORA_FOOTER);

                await sock.sendMessage(from, { text: caption }, { quoted: msg });
                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                log('FIND-ERR', err.message);
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ꜱᴏɴɢ ꜰɪɴᴅ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            } finally {
                await cleanup(tempRaw, tempMp3);
            }
        }
    }
];