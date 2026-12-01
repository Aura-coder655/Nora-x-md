const readline = require('readline');
const path = require('path');

// Load your actual yt plugin
const ytPlugins = require(path.join(__dirname, 'plugins', 'downloader', 'yt.js'));

const cmdMap = new Map();
for (const p of ytPlugins) {
    cmdMap.set(p.command.toLowerCase(), p);
    for (const a of p.aliases || []) cmdMap.set(a.toLowerCase(), p);
}

const listeners = [];
let lastMenuMsgId = null;
let msgCounter = 1;

// Mock Baileys socket to capture all bot replies & reactions in terminal
const mockSock = {
    ev: {
        on(event, fn) {
            if (event === 'messages.upsert') listeners.push(fn);
        }
    },
    async sendMessage(jid, content, opts) {
        const id = `MOCK_MSG_${msgCounter++}`;

        if (content.react) {
            console.log(`\n[REACT] ${content.react.text}`);
            return { key: { id } };
        }

        if (content.image) {
            lastMenuMsgId = id;
            console.log('\n================ [BOT IMAGE MENU] ================');
            console.log(`Thumbnail : ${content.image.url}`);
            console.log('--------------------------------------------------');
            console.log(content.caption);
            console.log('==================================================\n');
        } else if (content.video) {
            console.log('\n================ [BOT VIDEO SENT] ================');
            console.log(`Video URL : ${content.video.url}`);
            console.log(`Caption   :\n${content.caption}`);
            console.log('==================================================\n');
        } else if (content.document) {
            console.log('\n=============== [BOT DOCUMENT SENT] ==============');
            console.log(`File Name : ${content.document.fileName}`);
            console.log(`Doc URL   : ${content.document.url}`);
            console.log(`Caption   :\n${content.caption}`);
            console.log('==================================================\n');
        } else if (content.audio) {
            console.log('\n================ [BOT AUDIO SENT] ================');
            console.log(`File Name : ${content.fileName}`);
            console.log(`Audio URL : ${content.audio.url}`);
            console.log('==================================================\n');
        } else if (content.text) {
            if (content.text.includes('ᴀᴠᴀɪʟᴀʙʟᴇ Qᴜᴀʟɪᴛɪᴇꜱ')) lastMenuMsgId = id;
            console.log('\n================ [BOT TEXT REPLY] ================');
            console.log(content.text);
            console.log('==================================================\n');
        }

        return { key: { id, remoteJid: jid } };
    }
};

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'YT-TEST> '
});

console.log('==================================================');
console.log('  NORA YT PLUGIN TERMINAL TESTER');
console.log('  Commands:');
console.log('    .yt <youtube link or song name>');
console.log('    .play <song name or link>');
console.log('    .yts <search query>');
console.log('    1-9  (reply number to select from last menu)');
console.log('    exit (quit)');
console.log('==================================================\n');

rl.prompt();

rl.on('line', async (line) => {
    const input = line.trim();
    if (!input) return rl.prompt();
    if (input.toLowerCase() === 'exit') process.exit(0);

    const from = '919876543210@s.whatsapp.net';

    // Simulate replying with a number to the last YT quality menu
    if (/^\d+$/.test(input)) {
        if (!lastMenuMsgId) {
            console.log('⚠️ Run .yt <link> first to generate a menu!\n');
            return rl.prompt();
        }
        const fakeReplyMsg = {
            key: { id: `USER_${Date.now()}`, remoteJid: from, fromMe: true },
            message: {
                extendedTextMessage: {
                    text: input,
                    contextInfo: { stanzaId: lastMenuMsgId }
                }
            }
        };
        for (const fn of listeners) {
            await fn({ messages: [fakeReplyMsg] });
        }
        return rl.prompt();
    }

    // Parse .yt / .play / .yts commands
    const clean = input.startsWith('.') ? input.slice(1) : input;
    const [rawCmd, ...args] = clean.split(/\s+/);
    const plugin = cmdMap.get((rawCmd || '').toLowerCase());

    if (!plugin) {
        console.log('⚠️ Unknown command. Try: .yt <url>, .play <song>, .yts <query>, or a number (1-9)\n');
        return rl.prompt();
    }

    const fakeMsg = {
        key: { id: `USER_${Date.now()}`, remoteJid: from, fromMe: true },
        message: { conversation: input }
    };

    const reply = async (text) => mockSock.sendMessage(from, { text }, { quoted: fakeMsg });

    try {
        await plugin.execute(mockSock, fakeMsg, args, { reply, prefix: '.' });
    } catch (err) {
        console.error('❌ Execution Error:', err);
    }

    rl.prompt();
});