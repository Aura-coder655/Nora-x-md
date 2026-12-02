const API_BASE = (process.env.KIRAXMD_API || 'https://kiraxmd-api.onrender.com').replace(/\/+$/, '');
const DEFAULT_FOOTER = '_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ x ᴍᴅ_';

const YOUTUBE_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtu.be',
    'www.youtu.be'
]);

function cleanName(name) {
    return String(name || 'YouTube_Media')
        .replace(/[\\/:*?"<>|\r\n]+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100) || 'YouTube_Media';
}

function extractYoutubeUrl(text = '') {
    const match = String(text).match(/\bhttps?:\/\/\S+/i)?.[0];
    if (!match) return null;
    try {
        const u = new URL(match.replace(/[)\]\.,!?>]*$/, ''));
        const host = u.hostname.toLowerCase();
        if (!YOUTUBE_HOSTS.has(host)) return null;
        const [first, second] = u.pathname.split('/').filter(Boolean);
        let id = null;
        if (host.endsWith('youtu.be')) id = first;
        else if (first === 'watch') id = u.searchParams.get('v');
        else if (['shorts', 'live', 'embed', 'v'].includes(first)) id = second;
        return /^[\w-]{11}$/.test(id || '') ? `https://www.youtube.com/watch?v=${id}` : null;
    } catch {
        return null;
    }
}

function unwrapMessage(message) {
    let m = message;
    while (m) {
        if (m.deviceSentMessage?.message) m = m.deviceSentMessage.message;
        else if (m.ephemeralMessage?.message) m = m.ephemeralMessage.message;
        else if (m.viewOnceMessage?.message) m = m.viewOnceMessage.message;
        else if (m.viewOnceMessageV2?.message) m = m.viewOnceMessageV2.message;
        else break;
    }
    return m;
}

function getQuotedText(msg) {
    const q = unwrapMessage(msg.message)?.extendedTextMessage?.contextInfo?.quotedMessage;
    return (
        q?.conversation ||
        q?.extendedTextMessage?.text ||
        q?.imageMessage?.caption ||
        q?.videoMessage?.caption ||
        ''
    );
}

async function fetchJson(url, timeoutMs = 45000) {
    const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) throw new Error(`API HTTP ${res.status}`);
    return await res.json();
}

async function searchYts(query) {
    const data = await fetchJson(`${API_BASE}/api/yts?q=${encodeURIComponent(query)}`);
    if (!data?.status || !Array.isArray(data.result) || !data.result.length) {
        throw new Error('No YouTube results found.');
    }
    return data.result;
}

module.exports = [
    {
        command: 'yt',
        aliases: ['ytv', 'ytmp4', 'video'],
        category: 'downloader',
        async execute(sock, msg, args, { reply, prefix, footerText }) {
            const from = msg.key.remoteJid;
            const raw = args.join(' ').trim() || getQuotedText(msg);

            if (!raw) {
                return reply(`⚠️ *Provide a YouTube link or search query!*\n_Ex: ${prefix || '.'}yt https://youtu.be/..._`);
            }

            await sock.sendMessage(from, { react: { text: '⏳', key: msg.key } });

            try {
                let targetUrl = extractYoutubeUrl(raw);
                let searchTitle = null;

                if (!targetUrl) {
                    const results = await searchYts(raw);
                    targetUrl = results[0]?.url;
                    searchTitle = results[0]?.title;
                    if (!targetUrl) throw new Error('No matching video found.');
                }

                const data = await fetchJson(
                    `${API_BASE}/api/ytv2?url=${encodeURIComponent(targetUrl)}&quality=720`
                );
                const info = data?.result;
                const videoUrl = info?.download || info?.stream_url;

                if (!data?.status || !videoUrl) {
                    throw new Error(data?.error || data?.message || 'Could not fetch video link.');
                }

                await sock.sendMessage(from, { react: { text: '⬇️', key: msg.key } });

                const title = info.title || searchTitle || 'YouTube Video';
                const footer = (footerText || `\n\n${DEFAULT_FOOTER}`).trim();
                const caption = `*${title}*\n\n${footer}`;

                await sock.sendMessage(
                    from,
                    {
                        video: { url: videoUrl },
                        mimetype: 'video/mp4',
                        caption
                    },
                    { quoted: msg }
                );

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            }
        }
    },
    {
        command: 'play',
        aliases: ['yta', 'ytmp3', 'song', 'audio'],
        category: 'downloader',
        async execute(sock, msg, args, { reply, prefix }) {
            const from = msg.key.remoteJid;
            const query = args.join(' ').trim() || getQuotedText(msg);

            if (!query) {
                return reply(
                    `⚠️ *Provide a Song Name or YouTube Link!*\n` +
                    `_Ex: ${prefix || '.'}play kiliye kiliye_\n` +
                    `_Ex: ${prefix || '.'}play https://youtu.be/..._`
                );
            }

            await sock.sendMessage(from, { react: { text: '⏳', key: msg.key } });

            try {
                let targetUrl = extractYoutubeUrl(query);
                let searchTitle = null;

                if (!targetUrl) {
                    const results = await searchYts(query);
                    targetUrl = results[0]?.url;
                    searchTitle = results[0]?.title;
                    if (!targetUrl) throw new Error('No matching song found.');
                }

                const data = await fetchJson(
                    `${API_BASE}/api/yta?url=${encodeURIComponent(targetUrl)}`
                );
                const info = data?.result;
                const audioUrl = info?.audio_url || info?.download;

                if (!data?.status || !audioUrl) {
                    throw new Error(data?.error || data?.message || 'Could not fetch audio link.');
                }

                await sock.sendMessage(from, { react: { text: '⬇️', key: msg.key } });

                const title = cleanName(info.title || searchTitle || 'YouTube_Audio');

                await sock.sendMessage(
                    from,
                    {
                        audio: { url: audioUrl },
                        mimetype: 'audio/mpeg',
                        ptt: false,
                        fileName: `${title}.mp3`
                    },
                    { quoted: msg }
                );

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                reply(`❌ *ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            }
        }
    },
    {
        command: 'yts',
        aliases: ['ytsearch'],
        category: 'downloader',
        async execute(sock, msg, args, { reply, prefix }) {
            const query = args.join(' ').trim();
            if (!query) return reply(`⚠️ *Provide a search query!*\n_Ex: ${prefix || '.'}yts kiliye kiliye_`);

            await sock.sendMessage(msg.key.remoteJid, { react: { text: '🔎', key: msg.key } });
            try {
                const results = (await searchYts(query)).slice(0, 5);
                let out = `*◈ ʏᴏᴜᴛᴜʙᴇ ꜱᴇᴀʀᴄʜ*\n\n`;
                results.forEach((v, i) => {
                    out += `*${i + 1}. ${v.title}*\n⏱️ ${v.duration || 'N/A'} • 👤 ${v.channel || 'YouTube'}\n🔗 ${v.url}\n\n`;
                });
                await reply(out.trim());
            } catch (err) {
                reply(`❌ *Search failed:* ${err.message}`);
            }
        }
    }
];