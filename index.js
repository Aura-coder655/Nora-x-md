const http = require('http');
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    jidNormalizedUser
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs-extra');
const path = require('path');
const mongoose = require('mongoose');
const config = require('./config');
const messageHandler = require('./handlers');
const { pullAllStores } = require('./lib/dbSync');

const CHANNEL_INVITE_CODE = '0029Vb9YZFR4IBh98euQMO1E';
let hasSentWelcome = false;

// 🌐 Render Port Binding
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('NORA X MD is Running!\n');
}).listen(PORT, '0.0.0.0', () => {
    console.log(`🌐 HTTP Server listening on port ${PORT}`);
});

const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://achuttan629_db_user:Achu2009@cluster0.w2kou92.mongodb.net/NoraBot?retryWrites=true&w=majority';

async function restoreSession() {
    const sessionDir = path.join(__dirname, 'session_auth_info');
    if (!fs.existsSync(sessionDir)) fs.mkdirSync(sessionDir, { recursive: true });

    const credsPath = path.join(sessionDir, 'creds.json');
    if (!fs.existsSync(credsPath) && config.sessionId) {
        try {
            console.log(`⏳ Fetching Session data for [${config.sessionId}] from Database...`);
            await mongoose.connect(MONGO_URI);

            const SessionModel = mongoose.models.Session || mongoose.model('Session', new mongoose.Schema({
                sessionId: String,
                sessionData: Object
            }));

            const session = await SessionModel.findOne({ sessionId: config.sessionId });

            if (session && session.sessionData) {
                fs.writeFileSync(credsPath, JSON.stringify(session.sessionData));
                console.log('✅ Session restored successfully from Database!');
            } else {
                console.log('❌ Session ID not found in Database. Please generate a new Pairing Code.');
            }
            await mongoose.disconnect();
        } catch (err) {
            console.error('❌ Database Error:', err.message);
        }
    }
}

function initGroup2(sock) {
    for (const p of ['./plugins/Group/group2', './plugins/group/group2']) {
        try {
            const g2 = require(p);
            if (typeof g2?.init === 'function') {
                g2.init(sock);
                return;
            }
        } catch {}
    }
}

async function autoJoinChannel(sock) {
    try {
        if (typeof sock.newsletterMetadata === 'function' && typeof sock.newsletterFollow === 'function') {
            const meta = await sock.newsletterMetadata('invite', CHANNEL_INVITE_CODE);
            if (meta?.id) {
                await sock.newsletterFollow(meta.id);
            }
        }
    } catch {}
}

async function startBot() {
    await restoreSession();
    await pullAllStores();

    const { state, saveCreds } = await useMultiFileAuthState('session_auth_info');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'fatal' })),
        },
        browser: ['Ubuntu', 'Chrome', '20.0.04'],
        syncFullHistory: false,
        generateHighQualityLinkPreview: false,
        markOnlineOnConnect: true
    });

    // 🛡️ Attach group2 (antilink, antipromote, antidemote, antidelete)
    initGroup2(sock);

    if (!sock.authState.creds.registered) {
        setTimeout(async () => {
            if (config.ownerNumber && config.ownerNumber !== '910000000000') {
                try {
                    const code = await sock.requestPairingCode(config.ownerNumber);
                    console.log(`\n====================================`);
                    console.log(`[ 🔥 PAIRING CODE ] : ${code?.match(/.{1,4}/g)?.join('-')}`);
                    console.log(`====================================\n`);
                } catch {}
            }
        }, 3000);
    }

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;

        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;

            if (statusCode === DisconnectReason.loggedOut || statusCode === 500) {
                console.log('\n❌ You logged out. Please change the session id.');
                console.log('⚠️ Please change your session id if you face any error in bot.\n');

                try {
                    fs.rmSync(path.join(__dirname, 'session_auth_info'), { recursive: true, force: true });
                    console.log('🗑️ Bad session deleted. Restart panel to pair again.');
                    process.exit(0);
                } catch {}
            } else {
                console.log('🔄 Reconnecting...');
                startBot();
            }
        } else if (connection === 'open') {
            const botName = config.settings?.botName || 'NORA X MD';

            console.log(`\n====================================`);
            console.log(`🚀 Welcome to ${botName}`);
            console.log(`✅ You successfully connected!`);
            console.log(`====================================\n`);

            // 📢 Auto-join WhatsApp Channel
            await autoJoinChannel(sock);

            // 💬 Send Connected Message to PM (once per boot)
            if (!hasSentWelcome) {
                hasSentWelcome = true;
                try {
                    const targetJid = sock.user?.id
                        ? jidNormalizedUser(sock.user.id)
                        : (config.ownerNumber ? `${String(config.ownerNumber).replace(/\D/g, '')}@s.whatsapp.net` : null);

                    if (targetJid) {
                        const prefix = config.settings?.prefix || '.';
                        const welcomeText =
                            `╭━━〔 *ɴᴏʀᴀ x ᴍᴅ ᴄᴏɴɴᴇᴄᴛᴇᴅ* 〕━━╮\n` +
                            `┃\n` +
                            `┃  ✨ *ꜱᴛᴀᴛᴜꜱ:* ᴏɴʟɪɴᴇ & ʀᴇᴀᴅʏ\n` +
                            `┃  ⚡ *ᴘʀᴇꜰɪx:* ${prefix}\n` +
                            `┃\n` +
                            `┃  _ʜᴀᴠᴇ ᴀ ɴɪᴄᴇ ᴇxᴘᴇʀɪᴇɴᴄᴇ!_\n` +
                            `┃  _ᴛʏᴘᴇ ${prefix}ᴍᴇɴᴜ ᴛᴏ ɢᴇᴛ ꜱᴛᴀʀᴛᴇᴅ._\n` +
                            `┃\n` +
                            `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                            `_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ x ᴍᴅ_`;

                        await sock.sendMessage(targetJid, { text: welcomeText });
                    }
                } catch {}
            }
        }
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async (chatUpdate) => {
        try {
            await messageHandler(sock, chatUpdate);
        } catch (err) {
            console.error('❌ Handler Error:', err.message);
        }
    });
}

startBot();