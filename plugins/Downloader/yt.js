const API_BASE = (process.env.KIRAXMD_API || 'https://kiraxmd-api.onrender.com').replace(/\/+$/, '');

const QUALITIES = [144, 240, 360, 480, 720, 1080, 1440, 2160];
const MENU_TTL_MS = 5 * 60 * 1000;
const VIDEO_DOC_THRESHOLD = 64 * 1024 * 1024;

const YOUTUBE_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtu.be',
    'www.youtu.be'
]);

const pendingYtMenus = new Map();

function ytLog(tag, msg) {
    const t = new Date().toLocaleTimeString('en-GB', { hour12: false });
    console.log(`[${t}] [YT-${tag}] : ${msg}`);
}

function cleanName(name) {
    return String(name || 'YouTube_Media')
        .replace(/[\\/:*?"<>|\r\n]+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100) || 'YouTube_Media';
}

function formatBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return 'N/A';
    if (n >= 1024 ** 3) return `${(n / (1024 ** 3)).toFixed(2)} GB`;
    if (n >= 1024 ** 2) return `${(n / (1024 ** 2)).toFixed(1)} MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
    return `${n} B`;
}

function formatQualityLabel(reqQ, apiQuality) {
    if (reqQ === 2160) return '4K (2160p)';
    if (reqQ === 1440) return '2K (1440p)';
    if (apiQuality && /\d|k/i.test(String(apiQuality))) return String(apiQuality);
    return `${reqQ}p`;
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
        if (m.ephemeralMessage?.message) m = m.ephemeralMessage.message;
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

async function fetchJson(url, timeoutMs = 45000, label = 'API') {
    const started = Date.now();
    const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(timeoutMs)
    });
    const ms = Date.now() - started;
    const rawText = await res.text();

    if (!res.ok) {
        ytLog(`${label}-HTTP-ERR`, `HTTP ${res.status} (${ms}ms) | body: ${rawText.slice(0, 200)}`);
        throw new Error(`API HTTP ${res.status}`);
    }

    try {
        const json = JSON.parse(rawText);
        ytLog(`${label}-OK`, `HTTP ${res.status} (${ms}ms) | status: ${json?.status} | quality: ${json?.result?.quality || 'n/a'} | dl: ${Boolean(json?.result?.download || json?.result?.audio_url)}`);
        return json;
    } catch (e) {
        ytLog(`${label}-JSON-ERR`, `Invalid JSON (${ms}ms) | body: ${rawText.slice(0, 200)}`);
        throw new Error(`Invalid JSON from API: ${e.message}`);
    }
}

async function searchYts(query, limit = 5) {
    ytLog('YTS', `Searching: "${query}" (limit: ${limit})`);
    const data = await fetchJson(
        `${API_BASE}/api/yts?q=${encodeURIComponent(query)}&limit=${limit}`,
        30000,
        'YTS'
    );
    if (!data?.status || !Array.isArray(data.result) || !data.result.length) {
        throw new Error('No YouTube results found.');
    }
    return data.result;
}

async function fetchAvailableQualities(url) {
    ytLog('QUALITIES-START', `Fetching ${QUALITIES.length} qualities in parallel for: ${url}`);
    const started = Date.now();

    const settled = await Promise.allSettled(
        QUALITIES.map(async (q) => {
            const endpoint = `${API_BASE}/api/ytv?url=${encodeURIComponent(url)}&quality=${q}`;
            try {
                const data = await fetchJson(endpoint, 45000, `Q${q}`);
                if (!data?.status || !data?.result?.download) {
                    ytLog(`Q${q}-SKIP`, `status=${data?.status} | msg=${data?.message || data?.error || 'no download url'}`);
                    return null;
                }
                return { reqQ: q, info: data.result };
            } catch (err) {
                ytLog(`Q${q}-FAIL`, `${err.name}: ${err.message}`);
                return null;
            }
        })
    );

    const options = [];
    const seenKeys = new Set();
    let meta = null;

    for (const res of settled) {
        if (res.status !== 'fulfilled' || !res.value) continue;
        const { reqQ, info } = res.value;

        if (!meta) {
            meta = info;
        } else if (meta.title === 'YouTube Video' && info.title && info.title !== 'YouTube Video') {
            meta = info;
        }

        const dedupeKey = `${String(info.quality || reqQ).toLowerCase()}_${info.filesize || ''}`;
        if (seenKeys.has(dedupeKey)) {
            ytLog('DEDUPE', `Skipped duplicate Q${reqQ} (${dedupeKey})`);
            continue;
        }
        seenKeys.add(dedupeKey);

        options.push({
            type: 'video',
            reqQ,
            label: formatQualityLabel(reqQ, info.quality),
            filesize: Number(info.filesize) || 0,
            sizeText: formatBytes(info.filesize),
            download: info.download || info.stream_url
        });
    }

    if (meta?.audio_url) {
        options.push({
            type: 'audio',
            label: 'Audio (MP3)',
            filesize: 0,
            sizeText: 'MP3',
            download: meta.audio_url
        });
    }

    ytLog('QUALITIES-DONE', `Found ${options.length} unique options in ${Date.now() - started}ms`);
    return { meta, options };
}

function bindYtReplyHandler(sock) {
    if (sock.__noraYtReplyBound) return;
    sock.__noraYtReplyBound = true;
    ytLog('HANDLER', 'Reply handler bound to socket.');

    sock.ev.on('messages.upsert', async ({ messages }) => {
        if (!Array.isArray(messages) || !pendingYtMenus.size) return;

        for (const m of messages) {
            try {
                if (!m?.message) continue;
                const unwrapped = unwrapMessage(m.message);
                const ext = unwrapped?.extendedTextMessage;
                const stanzaId = ext?.contextInfo?.stanzaId;
                if (!stanzaId) continue;

                const menu = pendingYtMenus.get(stanzaId);
                if (!menu || menu.from !== m.key.remoteJid) continue;

                const body = (ext?.text || '').trim();
                ytLog('REPLY', `Menu ${stanzaId} | Reply: "${body}" | From: ${m.key.remoteJid}`);
                if (!/^\d+$/.test(body)) continue;

                const idx = parseInt(body, 10) - 1;
                if (idx < 0 || idx >= menu.options.length) {
                    await sock.sendMessage(
                        menu.from,
                        { text: `⚠️ *Choose a valid number between 1 and ${menu.options.length}!*` },
                        { quoted: m }
                    );
                    continue;
                }

                const choice = menu.options[idx];
                const safeTitle = cleanName(menu.title);
                ytLog('DL-START', `Option #${idx + 1}: ${choice.label} (${choice.sizeText}) | URL: ${choice.download}`);

                await sock.sendMessage(menu.from, { react: { text: '⬇️', key: m.key } });

                if (choice.type === 'audio') {
                    await sock.sendMessage(
                        menu.from,
                        {
                            audio: { url: choice.download },
                            mimetype: 'audio/mpeg',
                            ptt: false,
                            fileName: `${safeTitle}.mp3`
                        },
                        { quoted: m }
                    );
                } else if (choice.filesize > VIDEO_DOC_THRESHOLD) {
                    await sock.sendMessage(
                        menu.from,
                        {
                            document: { url: choice.download },
                            mimetype: 'video/mp4',
                            fileName: `${safeTitle} [${choice.label}].mp4`,
                            caption: `*${menu.title}*\n🎞️ *Quality:* ${choice.label} (${choice.sizeText})\n\n_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ x ᴍᴅ_`
                        },
                        { quoted: m }
                    );
                } else {
                    await sock.sendMessage(
                        menu.from,
                        {
                            video: { url: choice.download },
                            mimetype: 'video/mp4',
                            caption: `*${menu.title}*\n🎞️ *Quality:* ${choice.label} (${choice.sizeText})\n\n_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ x ᴍᴅ_`
                        },
                        { quoted: m }
                    );
                }

                ytLog('DL-SUCCESS', `Sent ${choice.label} successfully!`);
                await sock.sendMessage(menu.from, { react: { text: '✅', key: m.key } });
            } catch (err) {
                ytLog('DL-ERR', `${err.message}`);
                try {
                    await sock.sendMessage(m.key.remoteJid, { react: { text: '❌', key: m.key } });
                    await sock.sendMessage(
                        m.key.remoteJid,
                        { text: `❌ *ᴅᴏᴡɴʟᴏᴀᴅ ꜰᴀɪʟᴇᴅ:* ${err.message}` },
                        { quoted: m }
                    );
                } catch {}
            }
        }
    });
}

module.exports = [
    {
        command: 'yt',
        aliases: ['ytv', 'ytmp4', 'video'],
        category: 'downloader',
        async execute(sock, msg, args, { reply, prefix }) {
            bindYtReplyHandler(sock);

            const from = msg.key.remoteJid;
            const raw = args.join(' ').trim() || getQuotedText(msg);
            ytLog('CMD', `Input: "${raw}" | API_BASE: ${API_BASE}`);

            if (!raw) {
                return reply(`⚠️ *Provide a YouTube link or search query!*\n_Ex: ${prefix || '.'}yt https://youtu.be/..._`);
            }

            await sock.sendMessage(from, { react: { text: '⏳', key: msg.key } });

            try {
                let url = extractYoutubeUrl(raw);
                let searchMeta = null;

                if (!url) {
                    const results = await searchYts(raw, 1);
                    searchMeta = results[0];
                    url = searchMeta?.url;
                    if (!url) throw new Error('No matching YouTube video found.');
                }

                ytLog('RESOLVED-URL', url);

                const { meta, options } = await fetchAvailableQualities(url);
                if (!options.length) {
                    throw new Error('No downloadable qualities found for this video.');
                }

                const title = (meta?.title && meta.title !== 'YouTube Video')
                    ? meta.title
                    : (searchMeta?.title || meta?.title || 'YouTube Video');
                const author = meta?.author || searchMeta?.channel || 'YouTube';
                const duration = meta?.duration || searchMeta?.duration || 'N/A';
                const thumbnail = meta?.thumbnail || searchMeta?.thumbnail;

                const listLines = options.map((opt, i) => {
                    const icon = opt.type === 'audio' ? '🎵' : '🎬';
                    const docTag = opt.filesize > VIDEO_DOC_THRESHOLD ? ' 📄' : '';
                    return `*${i + 1}.* ${icon} *${opt.label}* — \`${opt.sizeText}\`${docTag}`;
                }).join('\n');

                const menuText =
                    `╭━━〔 *ɴᴏʀᴀ ʏᴛ ᴅᴏᴡɴʟᴏᴀᴅᴇʀ* 〕━━╮\n` +
                    `┃\n` +
                    `┃ 📌 *ᴛɪᴛʟᴇ:* ${title}\n` +
                    `┃ 👤 *ᴄʜᴀɴɴᴇʟ:* ${author}\n` +
                    `┃ ⏱️ *ᴅᴜʀᴀᴛɪᴏɴ:* ${duration}\n` +
                    `┃\n` +
                    `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                    `*◈ ᴀᴠᴀɪʟᴀʙʟᴇ Qᴜᴀʟɪᴛɪᴇꜱ:*\n` +
                    `${listLines}\n\n` +
                    `👉 _Reply to this message with a number (1-${options.length}) to download!_\n` +
                    `_📄 = Sent as Document (>64MB) | Expires in 5 mins_`;

                let sent;
                if (thumbnail) {
                    try {
                        sent = await sock.sendMessage(
                            from,
                            { image: { url: thumbnail }, caption: menuText },
                            { quoted: msg }
                        );
                    } catch (imgErr) {
                        ytLog('THUMB-ERR', `Fallback to text menu: ${imgErr.message}`);
                        sent = await sock.sendMessage(from, { text: menuText }, { quoted: msg });
                    }
                } else {
                    sent = await sock.sendMessage(from, { text: menuText }, { quoted: msg });
                }

                if (sent?.key?.id) {
                    const menuId = sent.key.id;
                    const timer = setTimeout(() => pendingYtMenus.delete(menuId), MENU_TTL_MS);
                    if (typeof timer.unref === 'function') timer.unref();

                    pendingYtMenus.set(menuId, { from, title, options, timer });
                    ytLog('MENU-SAVED', `ID: ${menuId} | Options: ${options.length}`);

                    if (pendingYtMenus.size > 100) {
                        const oldestId = pendingYtMenus.keys().next().value;
                        const old = pendingYtMenus.get(oldestId);
                        if (old?.timer) clearTimeout(old.timer);
                        pendingYtMenus.delete(oldestId);
                    }
                }

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                ytLog('CMD-ERR', `${err.message}`);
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
                    `_Ex: ${prefix || '.'}play dhol baaje_\n` +
                    `_Ex: ${prefix || '.'}play https://youtu.be/..._`
                );
            }

            await sock.sendMessage(from, { react: { text: '⏳', key: msg.key } });

            try {
                let targetUrl = extractYoutubeUrl(query);

                if (!targetUrl) {
                    const results = await searchYts(query, 5);
                    targetUrl = results[0]?.url;
                    if (!targetUrl) throw new Error('No matching song found.');
                }

                const data = await fetchJson(
                    `${API_BASE}/api/yta?url=${encodeURIComponent(targetUrl)}`,
                    45000,
                    'YTA'
                );
                const info = data?.result;
                if (!data?.status || !info?.audio_url) {
                    throw new Error(data?.message || 'Could not fetch audio link.');
                }

                await sock.sendMessage(from, { react: { text: '⬇️', key: msg.key } });

                const title = cleanName(info.title || 'YouTube_Audio');

                await sock.sendMessage(
                    from,
                    {
                        audio: { url: info.audio_url },
                        mimetype: 'audio/mpeg',
                        ptt: false,
                        fileName: `${title}.mp3`
                    },
                    { quoted: msg }
                );

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                ytLog('PLAY-ERR', `${err.message}`);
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
            if (!query) return reply(`⚠️ *Provide a search query!*\n_Ex: ${prefix || '.'}yts dhol baaje_`);

            await sock.sendMessage(msg.key.remoteJid, { react: { text: '🔎', key: msg.key } });
            try {
                const results = await searchYts(query, 5);
                let out = `*◈ ʏᴏᴜᴛᴜʙᴇ ꜱᴇᴀʀᴄʜ*\n\n`;
                results.forEach((v, i) => {
                    out += `*${i + 1}. ${v.title}*\n⏱️ ${v.duration || 'N/A'} • 👤 ${v.channel || 'YouTube'}\n🔗 ${v.url}\n\n`;
                });
                await reply(out.trim());
            } catch (err) {
                ytLog('YTS-ERR', `${err.message}`);
                reply(`❌ *Search failed:* ${err.message}`);
            }
        }
    }
];