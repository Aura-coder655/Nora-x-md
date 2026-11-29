const axios = require('axios');

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

module.exports = [
    // ==========================================
    // 📸 1. INSTAGRAM DOWNLOADER (With 3 Retries)
    // ==========================================
    {
        command: 'ig',
        aliases: ['insta', 'instagram', 'igdl', 'reel', 'reels'],
        category: 'downloader',
        async execute(sock, msg, args, { reply, footerText }) {
            const from = msg.key.remoteJid;
            let query = args.join(' ').trim();

            if (!query) {
                const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
                if (quotedMsg) {
                    query = quotedMsg.conversation || quotedMsg.extendedTextMessage?.text || '';
                    const match = query.match(/https?:\/\/(www\.)?instagram\.com\/[^\s]+/);
                    if (match) query = match[0];
                }
            }

            if (!query || !query.includes('instagram.com')) return reply('⚠️ *Provide a valid Instagram Reel or Post URL!*');

            await sock.sendMessage(from, { react: { text: '🔍', key: msg.key } });

            try {
                const apiURL = `https://kiraxmd-api.onrender.com/api/insta?url=${encodeURIComponent(query)}`;
                let data;

                for (let i = 1; i <= 3; i++) {
                    try {
                        const response = await axios.get(apiURL, { timeout: 30000 });
                        data = response.data;
                        break;
                    } catch (err) {
                        if (i === 3) throw new Error('API failed after 3 retries. Link might be invalid.');
                        await sleep(1000);
                    }
                }

                if (!data || !data.status || !data.result || data.result.length === 0) {
                    throw new Error('Could not find any media. Make sure the account is public.');
                }

                const mediaList = data.result;
                const totalMedia = mediaList.length;
                const instaCaption = `*◈ ɴᴏʀᴀ ɪɴsᴛᴀ ᴅᴏᴡɴʟᴏᴀᴅᴇʀ*\n*⚡ ʜᴅ ᴅᴏᴡɴʟᴏᴀᴅ ✓*`;

                for (let i = 0; i < totalMedia; i++) {
                    let res;

                    for (let attempt = 1; attempt <= 3; attempt++) {
                        try {
                            res = await axios.get(mediaList[i], {
                                responseType: 'arraybuffer',
                                timeout: 120000,
                                maxContentLength: 500 * 1024 * 1024,
                                headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.instagram.com/' }
                            });
                            break;
                        } catch (err) {
                            if (attempt === 3) throw err;
                            await sleep(1500);
                        }
                    }

                    try {
                        if (res && res.status === 200 && res.data) {
                            const mediaBuffer = Buffer.from(res.data);
                            const sizeInMB = mediaBuffer.length / (1024 * 1024);
                            const contentType = res.headers['content-type'] || '';

                            if (contentType.includes('video')) {
                                if (sizeInMB > 50) {
                                    await sock.sendMessage(from, {
                                        document: mediaBuffer,
                                        mimetype: 'video/mp4',
                                        fileName: `IG_Video_${i + 1}.mp4`,
                                        caption: `📄 *sᴇɴᴛ ᴀs ᴅᴏᴄᴜᴍᴇɴᴛ (${sizeInMB.toFixed(1)}ᴍʙ)*\n\n` + instaCaption + (footerText || '')
                                    }, { quoted: msg });
                                } else {
                                    await sock.sendMessage(from, { video: mediaBuffer, caption: instaCaption + (footerText || '') }, { quoted: msg });
                                }
                            } else {
                                await sock.sendMessage(from, { image: mediaBuffer, caption: instaCaption + (footerText || '') }, { quoted: msg });
                            }
                        }
                    } catch {}
                }
                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (e) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                await sock.sendMessage(from, { text: `❌ *ꜰᴀɪʟᴇᴅ:* ${e.message}` + (footerText || '') }, { quoted: msg });
            }
        }
    },

    // ==========================================
    // 📘 2. FACEBOOK DOWNLOADER (3 Retries, No Logs/Status)
    // ==========================================
    {
        command: 'fb',
        aliases: ['facebook', 'fbdl', 'fbvideo'],
        category: 'downloader',
        async execute(sock, msg, args, { reply, footerText }) {
            const from = msg.key.remoteJid;
            let query = args.join(' ').trim();

            if (!query) {
                const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
                if (quotedMsg) {
                    query = quotedMsg.conversation || quotedMsg.extendedTextMessage?.text || '';
                    const match = query.match(/https?:\/\/(www\.)?(facebook\.com|fb\.watch|fb\.gg)\/[^\s]+/);
                    if (match) query = match[0];
                }
            }

            if (!query || (!query.includes('fb') && !query.includes('facebook'))) {
                return reply('⚠️ *Provide a valid Facebook Video URL!*');
            }

            try {
                const apiURL = `https://kiraxmd-api.onrender.com/api/fb?url=${encodeURIComponent(query)}`;
                let data;

                for (let i = 1; i <= 3; i++) {
                    try {
                        const response = await axios.get(apiURL, { timeout: 30000 });
                        if (response.data?.status && response.data?.result) {
                            data = response.data;
                            break;
                        }
                        throw new Error('Invalid API response');
                    } catch (err) {
                        if (i === 3) throw new Error('Could not fetch the Facebook video. Ensure the post is public.');
                        await sleep(1000);
                    }
                }

                const downloadUrl = data.result.hd || data.result.video || data.result.sd;
                if (!downloadUrl) throw new Error('Video download link not found.');

                let res;
                for (let attempt = 1; attempt <= 3; attempt++) {
                    try {
                        res = await axios.get(downloadUrl, {
                            responseType: 'arraybuffer',
                            timeout: 180000,
                            headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.facebook.com/' }
                        });
                        if (res.status === 200 && res.data) break;
                        throw new Error('Empty media response');
                    } catch (err) {
                        if (attempt === 3) throw err;
                        await sleep(1500);
                    }
                }

                const fbCaption = `*◈ ɴᴏʀᴀ ꜰʙ ᴅᴏᴡɴʟᴏᴀᴅᴇʀ*\n*⚡ ʜᴅ ᴅᴏᴡɴʟᴏᴀᴅ ✓*`;
                const mediaBuffer = Buffer.from(res.data);
                const sizeInMB = mediaBuffer.length / (1024 * 1024);

                if (sizeInMB > 50) {
                    await sock.sendMessage(from, {
                        document: mediaBuffer,
                        mimetype: 'video/mp4',
                        fileName: 'FB_Video.mp4',
                        caption: `📄 *sᴇɴᴛ ᴀs ᴅᴏᴄᴜᴍᴇɴᴛ (${sizeInMB.toFixed(1)}ᴍʙ)*\n\n` + fbCaption + (footerText || '')
                    }, { quoted: msg });
                } else {
                    await sock.sendMessage(from, {
                        video: mediaBuffer,
                        caption: fbCaption + (footerText || '')
                    }, { quoted: msg });
                }
            } catch (e) {
                await sock.sendMessage(from, { text: `❌ *ꜰᴀɪʟᴇᴅ:* ${e.message}` + (footerText || '') }, { quoted: msg });
            }
        }
    },

    // ==========================================
    // 📌 3. PINTEREST DOWNLOADER & SEARCH
    // ==========================================
    {
        command: 'pinterest',
        aliases: ['pin', 'pindl', 'pinsearch'],
        category: 'downloader',
        async execute(sock, msg, args, { reply, footerText, prefix }) {
            const from = msg.key.remoteJid;
            let query = args.join(' ').trim();

            if (!query) {
                const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
                if (quotedMsg) {
                    query = (quotedMsg.conversation || quotedMsg.extendedTextMessage?.text || '').trim();
                }
            }

            if (!query) {
                return reply(
                    `⚠️ *Provide a Pinterest URL or Search Query!*\n` +
                    `_Ex: ${prefix || '.'}pin https://pin.it/..._\n` +
                    `_Ex: ${prefix || '.'}pin eren_`
                );
            }

            await sock.sendMessage(from, { react: { text: '🔍', key: msg.key } });

            try {
                const urlMatch = query.match(/https?:\/\/(www\.)?(pinterest\.com|pin\.it)\/[^\s]+/i);

                // 1️⃣ Link ആണെങ്കിൽ Direct Pinterest Download
                if (urlMatch) {
                    const pinUrl = urlMatch[0];
                    const apiURL = `https://kiraxmd-api.onrender.com/api/pinterest?url=${encodeURIComponent(pinUrl)}`;
                    const { data } = await axios.get(apiURL, { timeout: 30000 });

                    const downloadUrl = data?.url || data?.result?.url || data?.result?.video || data?.result?.image;
                    if (!downloadUrl) throw new Error('Could not fetch the Pinterest media.');

                    const pinCaption = `*◈ ɴᴏʀᴀ ᴘɪɴᴛᴇʀᴇsᴛ ᴍᴇᴅɪᴀ*\n*⚡ ʜᴅ ᴅᴏᴡɴʟᴏᴀᴅ ✓*`;

                    const res = await axios.get(downloadUrl, {
                        responseType: 'arraybuffer',
                        timeout: 120000,
                        headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.pinterest.com/' }
                    });

                    if (res.status === 200 && res.data) {
                        const mediaBuffer = Buffer.from(res.data);
                        const sizeInMB = mediaBuffer.length / (1024 * 1024);
                        const contentType = res.headers['content-type'] || '';

                        if (contentType.includes('video') || downloadUrl.includes('.mp4')) {
                            if (sizeInMB > 50) {
                                await sock.sendMessage(from, {
                                    document: mediaBuffer,
                                    mimetype: 'video/mp4',
                                    fileName: 'Pinterest_Video.mp4',
                                    caption: `📄 *sᴇɴᴛ ᴀs ᴅᴏᴄᴜᴍᴇɴᴛ (${sizeInMB.toFixed(1)}ᴍʙ)*\n\n` + pinCaption + (footerText || '')
                                }, { quoted: msg });
                            } else {
                                await sock.sendMessage(from, { video: mediaBuffer, caption: pinCaption + (footerText || '') }, { quoted: msg });
                            }
                        } else {
                            await sock.sendMessage(from, { image: mediaBuffer, caption: pinCaption + (footerText || '') }, { quoted: msg });
                        }
                        await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
                    }
                    return;
                }

                // 2️⃣ Name / Query ആണെങ്കിൽ /api/pinsearch
                const { data } = await axios.get(
                    `https://kiraxmd-api.onrender.com/api/pinsearch?q=${encodeURIComponent(query)}`,
                    { timeout: 30000 }
                );

                const list = Array.isArray(data?.result) ? data.result.filter(x => x.image_url) : [];
                if (!data?.status || !list.length) {
                    throw new Error('No Pinterest images found for that query.');
                }

                const picked = list.sort(() => 0.5 - Math.random()).slice(0, 5); // Pick 5 random images
                for (let i = 0; i < picked.length; i++) {
                    await sock.sendMessage(from, {
                        image: { url: picked[i].image_url },
                        caption: `*◈ ɴᴏʀᴀ ᴘɪɴᴛᴇʀᴇsᴛ sᴇᴀʀᴄʜ*\n*🔍 ${query}* (${i + 1}/${picked.length})` + (footerText || '')
                    }, { quoted: msg });
                }

                await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
            } catch (e) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                await sock.sendMessage(from, { text: `❌ *ꜰᴀɪʟᴇᴅ:* ${e.message}` + (footerText || '') }, { quoted: msg });
            }
        }
    }
];