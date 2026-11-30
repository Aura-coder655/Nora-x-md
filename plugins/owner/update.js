const fs = require('fs-extra');
const os = require('os');
const path = require('path');
const axios = require('axios');
const { exec } = require('child_process');
const { promisify } = require('util');

const execAsync = promisify(exec);

// ⚙️ Official Nora x MD Repository
const GITHUB_REPO = 'Madhavgkmd/Nora-x-md';
const BRANCH = 'main';
const NORA_FOOTER = '\n\n_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ x ᴍᴅ_';

const VERSION_FILE = path.join(process.cwd(), '.nora_version.json');

// 🔒 Files & folders that will NEVER be overwritten during update
const PROTECTED = new Set([
    '.env',
    '.git',
    '.nora_version.json',
    'node_modules',
    'nora_database.json',
    'session_auth_info',
    'session',
    'auth_info_baileys'
]);

function readLocalVersion() {
    try {
        if (fs.existsSync(VERSION_FILE)) {
            return fs.readJsonSync(VERSION_FILE);
        }
    } catch {}
    return { sha: null, updatedAt: null };
}

function saveLocalVersion(sha, message) {
    fs.writeJsonSync(
        VERSION_FILE,
        { sha, message, updatedAt: new Date().toISOString() },
        { spaces: 2 }
    );
}

function decodeXml(str = '') {
    return str
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();
}

// Primary: GitHub Atom Feed (No 60/hr API rate limit!) -> Fallback: GitHub REST API
async function fetchGitHubCommits() {
    // 1. Atom Feed (Bypass api.github.com 403 rate limit)
    try {
        const { data: xml } = await axios.get(
            `https://github.com/${GITHUB_REPO}/commits/${BRANCH}.atom`,
            {
                headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Nora-X-MD-Updater)' },
                timeout: 20000
            }
        );

        const entries = [...String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)];
        const commits = [];

        for (const match of entries.slice(0, 15)) {
            const block = match[1];
            const shaMatch = block.match(/Commit\/([a-f0-9]{40})/i);
            const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
            const dateMatch = block.match(/<updated>([\s\S]*?)<\/updated>/i);

            if (shaMatch) {
                const sha = shaMatch[1];
                commits.push({
                    sha,
                    shortSha: sha.slice(0, 7),
                    message: decodeXml(titleMatch?.[1] || 'Update').split('\n')[0],
                    date: dateMatch?.[1] || ''
                });
            }
        }

        if (commits.length) return commits;
    } catch {}

    // 2. Fallback: GitHub REST API
    const { data } = await axios.get(
        `https://api.github.com/repos/${GITHUB_REPO}/commits?sha=${BRANCH}&per_page=15`,
        {
            headers: {
                'User-Agent': 'Nora-X-MD-Updater',
                Accept: 'application/vnd.github+json'
            },
            timeout: 20000
        }
    );

    if (!Array.isArray(data) || !data.length) {
        throw new Error('Could not fetch commits from GitHub.');
    }

    return data.map(c => ({
        sha: c.sha,
        shortSha: String(c.sha || '').slice(0, 7),
        message: String(c.commit?.message || 'Update').split('\n')[0].trim(),
        date: c.commit?.committer?.date || ''
    }));
}

async function copySafe(srcDir, destDir) {
    const entries = await fs.readdir(srcDir, { withFileTypes: true });
    for (const entry of entries) {
        if (PROTECTED.has(entry.name)) continue;
        const srcPath = path.join(srcDir, entry.name);
        const destPath = path.join(destDir, entry.name);

        if (entry.isDirectory()) {
            await fs.ensureDir(destPath);
            await copySafe(srcPath, destPath);
        } else {
            await fs.copy(srcPath, destPath, { overwrite: true });
        }
    }
}

module.exports = [
    {
        command: 'update',
        aliases: ['upgrade', 'sync'],
        category: 'owner',
        async execute(sock, msg, args, { reply, isOwner, prefix }) {
            if (!isOwner) return reply('⚠️ *ᴏɴʟʏ ᴏᴡɴᴇʀ / ꜱᴜᴅᴏ ᴄᴀɴ ᴜᴘᴅᴀᴛᴇ ɴᴏʀᴀ!*');

            const from = msg.key.remoteJid;
            const p = prefix || '.';
            const sub = (args[0] || '').toLowerCase();
            const isUpdateNow = ['nora', 'now', 'start', 'force'].includes(sub);

            await sock.sendMessage(from, { react: { text: '🔄', key: msg.key } });

            try {
                const commits = await fetchGitHubCommits();
                const latest = commits[0];
                const local = readLocalVersion();

                let pendingCommits = [];
                if (!local.sha) {
                    pendingCommits = [latest];
                } else if (local.sha !== latest.sha) {
                    for (const c of commits) {
                        if (c.sha === local.sha) break;
                        pendingCommits.push(c);
                    }
                    if (!pendingCommits.length) pendingCommits = [latest];
                }

                // ==========================================
                // 1️⃣ .update -> CHECK STATUS & CHANGELOG
                // ==========================================
                if (!isUpdateNow) {
                    if (!pendingCommits.length) {
                        await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
                        return reply(
                            `*✅ ɴᴏʀᴀ ɪꜱ ᴜᴘ ᴛᴏ ᴅᴀᴛᴇ!*\n` +
                            `━━━━━━━━━━━━━━━━━━\n` +
                            `• *ᴠᴇʀꜱɪᴏɴ:* \`${latest.shortSha}\`\n` +
                            `• *ʟᴀᴛᴇꜱᴛ:* ${latest.message}\n` +
                            `━━━━━━━━━━━━━━━━━━\n` +
                            `_No new updates available right now._` +
                            NORA_FOOTER
                        );
                    }

                    const changeLines = pendingCommits
                        .slice(0, 8)
                        .map(c => `• \`${c.shortSha}\` — ${c.message}`)
                        .join('\n');
                    const extraNote = pendingCommits.length > 8
                        ? `\n_...and ${pendingCommits.length - 8} more updates_`
                        : '';

                    await sock.sendMessage(from, { react: { text: '🆕', key: msg.key } });
                    return reply(
                        `*🆕 ɴᴇᴡ ᴜᴘᴅᴀᴛᴇ ᴀᴠᴀɪʟᴀʙʟᴇ!*\n` +
                        `━━━━━━━━━━━━━━━━━━\n` +
                        `*📋 ᴡʜᴀᴛ'ꜱ ɴᴇᴡ:*\n` +
                        `${changeLines}${extraNote}\n` +
                        `━━━━━━━━━━━━━━━━━━\n` +
                        `👉 *Type \`${p}update nora\` to update automatically!*` +
                        NORA_FOOTER
                    );
                }

                // ==========================================
                // 2️⃣ .update nora -> DOWNLOAD, SYNC & RESTART
                // ==========================================
                if (!pendingCommits.length && sub !== 'force') {
                    await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
                    return reply(
                        `*✅ ɴᴏʀᴀ ɪꜱ ᴀʟʀᴇᴀᴅʏ ᴜᴘ ᴛᴏ ᴅᴀᴛᴇ!*\n` +
                        `• *ᴠᴇʀꜱɪᴏɴ:* \`${latest.shortSha}\` — ${latest.message}\n` +
                        `_Use \`${p}update force\` if you still want to re-sync._` +
                        NORA_FOOTER
                    );
                }

                await reply(
                    `*⏳ ᴜᴘᴅᴀᴛɪɴɢ ɴᴏʀᴀ x ᴍᴅ...*\n` +
                    `• *ᴇꜱᴛɪᴍᴀᴛᴇᴅ ᴛɪᴍᴇ:* ~1 min\n` +
                    `• *ɴᴇᴡ ᴠᴇʀꜱɪᴏɴ:* \`${latest.shortSha}\` — ${latest.message}\n\n` +
                    `_Please wait, syncing latest files safely..._`
                );

                const stamp = `nora_upd_${Date.now()}`;
                const tarPath = path.join(os.tmpdir(), `${stamp}.tar.gz`);
                const extractDir = path.join(os.tmpdir(), stamp);

                try {
                    const tarUrl = `https://codeload.github.com/${GITHUB_REPO}/tar.gz/refs/heads/${BRANCH}`;
                    const response = await axios.get(tarUrl, {
                        responseType: 'arraybuffer',
                        timeout: 60000,
                        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Nora-X-MD-Updater)' }
                    });

                    await fs.writeFile(tarPath, Buffer.from(response.data));
                    await fs.ensureDir(extractDir);

                    await execAsync(`tar -xzf "${tarPath}" -C "${extractDir}"`, { timeout: 60000 });

                    const extractedFolders = await fs.readdir(extractDir);
                    if (!extractedFolders.length) throw new Error('Extracted archive is empty.');
                    const repoRoot = path.join(extractDir, extractedFolders[0]);

                    const oldPkgPath = path.join(process.cwd(), 'package.json');
                    const newPkgPath = path.join(repoRoot, 'package.json');
                    let needsNpmInstall = false;
                    if (await fs.pathExists(oldPkgPath) && await fs.pathExists(newPkgPath)) {
                        const oldPkg = await fs.readFile(oldPkgPath, 'utf8');
                        const newPkg = await fs.readFile(newPkgPath, 'utf8');
                        needsNpmInstall = oldPkg.trim() !== newPkg.trim();
                    }

                    await copySafe(repoRoot, process.cwd());

                    if (needsNpmInstall) {
                        await reply('📦 *Installing updated packages...* _(almost done)_');
                        await execAsync('npm install --no-audit --no-fund', {
                            cwd: process.cwd(),
                            timeout: 180000
                        });
                    }

                    saveLocalVersion(latest.sha, latest.message);

                    await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });
                    await reply(
                        `*✅ ɴᴏʀᴀ ᴜᴘᴅᴀᴛᴇᴅ ꜱᴜᴄᴄᴇꜱꜱꜰᴜʟʟʏ!*\n` +
                        `━━━━━━━━━━━━━━━━━━\n` +
                        `• *ᴠᴇʀꜱɪᴏɴ:* \`${latest.shortSha}\`\n` +
                        `• *ᴄʜᴀɴɢᴇꜱ:* ${latest.message}\n` +
                        `━━━━━━━━━━━━━━━━━━\n` +
                        `🔄 *Restarting Nora now...* Back online in a few seconds!` +
                        NORA_FOOTER
                    );

                    setTimeout(() => process.exit(0), 2000);
                } finally {
                    await fs.remove(tarPath).catch(() => {});
                    await fs.remove(extractDir).catch(() => {});
                }
            } catch (err) {
                await sock.sendMessage(from, { react: { text: '❌', key: msg.key } });
                return reply(`❌ *ᴜᴘᴅᴀᴛᴇ ꜰᴀɪʟᴇᴅ:* ${err.message}`);
            }
        }
    }
];