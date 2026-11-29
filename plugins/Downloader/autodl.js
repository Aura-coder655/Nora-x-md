const axios = require('axios');
const { getSection, saveSection, onSync } = require('../../lib/dbSync');

const API_BASE = 'https://kiraxmd-api.onrender.com';
const NORA_FOOTER = '\n\n_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ x ᴍᴅ_';

// 💾 Unified DB (nora_database.json + MongoDB)
let dlCfg = getSection('autodl', { enabled: false, mode: 'all' });
if (typeof dlCfg.enabled !== 'boolean') dlCfg.enabled = false;
if (!['all', 'dms', 'groups'].includes(dlCfg.mode)) dlCfg.mode = 'all';

onSync('autodl', (fresh) => {
    if (fresh && typeof fresh === 'object') {
        dlCfg = {
            enabled: Boolean(fresh.enabled),
            mode: ['all', 'dms', 'groups'].includes(fresh.mode) ? fresh.mode : 'all'
        };
    }
});

function saveCfg() {
    saveSection('autodl', dlCfg);
}

function unwrapMsg(m) {
    if (!m) return null;
    if (m.ephemeralMessage) return unwrapMsg(m.ephemeralMessage.message);
    if (m.viewOnceMessage) return unwrapMsg(m.viewOnceMessage.message);
    if (m.viewOnceMessageV2) return unwrapMsg(m.viewOnceMessageV2.message);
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
        ''
    ).trim();
}

// 🔗 Platform Detectors + Existing Plugin Aliases + API Fallback
const PLATFORMS = [
    {
        name: 'Instagram',
        regex: /https?:\/\/(?:www\.)?(?:instagram\.com\/(?:reel|reels|p|tv|stories)\/\S+|instagr\.am\/\S+)/i,
        cmdAliases: ['ig', 'insta', 'instagram', 'igdl'],
        apiPath: '/api/igdl?url='
    },
    {
        name: 'TikTok',
        regex: /https?:\/\/(?:(?:www|vm|vt|m)\.)?tiktok\.com\/\S+/i,
        cmdAliases: ['tt', 'tiktok', 'ttdl'],
        apiPath: '/api/tiktok?url='
    },
    {
        name: 'Facebook',
        regex: /https?:\/\/(?:(?:www|m|web)\.)?(?:facebook\.com\/\S+|fb\.watch\/\S+|fb\.gg\/\S+)/i,
        cmdAliases: ['fb', 'fbdl', 'facebook'],
        apiPath: '/api/fbdl?url='
    },
    {
        name: 'YouTube',
        regex: /https?:\/\/(?:(?:www|m)\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)\S+|youtu\.be\/\S+)/i,
        cmdAliases: ['ytmp4', 'ytv', 'yt', 'video'],
        apiPath: '/api/ytmp4?url='
    },
    {
        name: 'X / Twitter',
        regex: /https?:\/\/(?:(?:www|mobile)\.)?(?:twitter\.com|x\.com)\/\S+\/status\/\d+\S*/i,
        cmdAliases: ['x', 'twitter', 'twdl', 'xdl'],
        apiPath: '/api/twitter?url='
    },
    {
        name: 'Threads',
        regex: /https?:\/\/(?:www\.)?(?:threads\.net|threads\.com)\/\S+/i,
        cmdAliases: ['threads', 'thdl'],
        apiPath: '/api/threads?url='
    },
    {
        name: 'Snapchat',
        regex: /https?:\/\/(?:www\.)?(?:snapchat\.com\/(?:spotlight|t|add)\/\S+|t\.snapchat\.com\/\S+)/i,
        cmdAliases: ['snap', 'snapchat', 'snapdl'],
        apiPath: '/api/snapchat?url=',
        future: true // Change to false once Snap API/plugin is live
    }
];

// Prevent duplicate triggers on same chat+url within 15s
const recentHits = new Map();

function isDuplicate(from, url) {
    const key = `${from}:${url}`;
    const now = Date.now();
    if (recentHits.has(key) && now - recentHits.get(key) < 15000) return true;
    recentHits.set(key, now);
    if (recentHits.size > 200) {
        const first = recentHits.keys().next().value;
        recentHits.delete(first);
    }
    return false;
}

async function fallbackApiDownload(sock, msg, from, platform, url) {
    const { data } = await axios.get(`${API_BASE}${platform.apiPath}${encodeURIComponent(url)}`, { timeout: 30000 });
    const res = data?.result || data?.data || data;
    const mediaUrl =
        res?.url ||
        res?.video ||
        res?.hd ||
        res?.sd ||
        res?.download_url ||
        (Array.isArray(res) ? (res[0]?.url || res[0]?.video) : null);

    if (!mediaUrl || typeof mediaUrl !== 'string') throw new Error('No media URL returned');

    const isImage = /\.(jpg|jpeg|png|webp)(\?|$)/i.test(mediaUrl);
    if (isImage) {
        await sock.sendMessage(from, { image: { url: mediaUrl }, caption: `*📥 ${platform.name}*${NORA_FOOTER}` }, { quoted: msg });
    } else {
        await sock.sendMessage(from, { video: { url: mediaUrl }, mimetype: 'video/mp4', caption: `*📥 ${platform.name}*${NORA_FOOTER}` }, { quoted: msg });
    }
}

module.exports = [
    {
        command: 'autodl',
        aliases: ['adl', 'autodownload'],
        category: 'download',

        // 🤖 Auto-detect links in messages
        async before(sock, msg, extra = {}) {
            if (!dlCfg.enabled || msg.key.fromMe) return false;

            const from = msg.key.remoteJid;
            if (!from || from === 'status@broadcast') return false;

            const isGroup = from.endsWith('@g.us');
            if (dlCfg.mode === 'dms' && isGroup) return false;
            if (dlCfg.mode === 'groups' && !isGroup) return false;

            const text = extractText(msg);
            if (!text || !text.includes('http')) return false;

            let matchedPlatform = null;
            let matchedUrl = null;

            for (const p of PLATFORMS) {
                const m = text.match(p.regex);
                if (m) {
                    matchedPlatform = p;
                    matchedUrl = m[0];
                    break;
                }
            }

            if (!matchedPlatform || !matchedUrl) return false;
            if (isDuplicate(from, matchedUrl)) return false;

            // 1️⃣ Try delegating to an existing installed downloader plugin first
            const cmds = extra.commands;
            if (cmds && typeof cmds.get === 'function') {
                for (const alias of matchedPlatform.cmdAliases) {
                    const plugin = cmds.get(alias);
                    if (plugin && typeof plugin.execute === 'function') {
                        await plugin.execute(sock, msg, [matchedUrl], {
                            ...extra,
                            prefix: extra.prefix || '.'
                        });
                        return true;
                    }
                }
            }

            // Skip silently if marked future and no plugin exists yet
            if (matchedPlatform.future) return false;

            // 2️⃣ Direct API Fallback
            try {
                await sock.sendMessage(from, { react: { text: '📥', key: msg.key } });
                await fallbackApiDownload(sock, msg, from, matchedPlatform, matchedUrl);
                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
                return true;
            } catch {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } }).catch(() => {});
                return false;
            }
        },

        // ⚙️ Control Command: .autodl on / off / dms / groups
        async execute(sock, msg, args, { reply, isOwner, prefix }) {
            if (!isOwner) return reply('⚠️ *ᴏɴʟʏ ᴏᴡɴᴇʀ / ꜱᴜᴅᴏ ᴄᴀɴ ᴄᴏɴꜰɪɢᴜʀᴇ ᴀᴜᴛᴏ-ᴅʟ!*');

            const tokens = args.map(a => a.toLowerCase());
            const p = prefix || '.';

            if (!tokens.length || tokens[0] === 'status') {
                const modeLabel = dlCfg.mode === 'all' ? 'DMs & GROUPS' : dlCfg.mode.toUpperCase();
                return reply(
                    `*📥 ᴀᴜᴛᴏ-ᴅᴏᴡɴʟᴏᴀᴅᴇʀ ꜱᴛᴀᴛᴜꜱ*\n` +
                    `• *ꜱᴛᴀᴛᴇ:* ${dlCfg.enabled ? 'ON ✅' : 'OFF ❌'}\n` +
                    `• *ꜱᴄᴏᴘᴇ:* ${modeLabel}\n` +
                    `• *ᴘʟᴀᴛꜰᴏʀᴍꜱ:* TT, FB, Insta, YT, X/Twitter, Threads _(Snap ready)_\n\n` +
                    `_Usage:_\n` +
                    `• \`${p}autodl on\` — Enable everywhere\n` +
                    `• \`${p}autodl on dms\` — DMs only\n` +
                    `• \`${p}autodl on groups\` — Groups only\n` +
                    `• \`${p}autodl off\` — Disable`
                );
            }

            if (tokens.includes('off')) {
                dlCfg.enabled = false;
                saveCfg();
                return reply('❌ *ᴀᴜᴛᴏ-ᴅᴏᴡɴʟᴏᴀᴅᴇʀ ᴅɪꜱᴀʙʟᴇᴅ!*');
            }

            if (tokens.includes('dms') || tokens.includes('dm')) {
                dlCfg.enabled = true;
                dlCfg.mode = 'dms';
                saveCfg();
                return reply('✅ *ᴀᴜᴛᴏ-ᴅᴏᴡɴʟᴏᴀᴅᴇʀ:* ON (**DMs ONLY**)');
            }

            if (tokens.includes('groups') || tokens.includes('group')) {
                dlCfg.enabled = true;
                dlCfg.mode = 'groups';
                saveCfg();
                return reply('✅ *ᴀᴜᴛᴏ-ᴅᴏᴡɴʟᴏᴀᴅᴇʀ:* ON (**GROUPS ONLY**)');
            }

            if (tokens.includes('on') || tokens.includes('all')) {
                dlCfg.enabled = true;
                dlCfg.mode = 'all';
                saveCfg();
                return reply('✅ *ᴀᴜᴛᴏ-ᴅᴏᴡɴʟᴏᴀᴅᴇʀ:* ON (**DMs & GROUPS**)');
            }

            return reply(`⚠️ *Invalid option!* Use \`${p}autodl on\`, \`${p}autodl on dms\`, \`${p}autodl on groups\`, or \`${p}autodl off\`.`);
        }
    }
];