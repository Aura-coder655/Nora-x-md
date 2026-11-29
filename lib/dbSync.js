require('dotenv').config();
const mongoose = require('mongoose');
const fs = require('fs-extra');
const path = require('path');

const DB_FILE = path.join(__dirname, '../nora_database.json');
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://achuttan629_db_user:Achu2009@cluster0.w2kou92.mongodb.net/NoraBot?retryWrites=true&w=majority';
const RAW_NS = process.env.SESSION_ID || 'default';
const BOT_NS = String(RAW_NS).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'default';
const MONGO_KEY = `${BOT_NS}_nora_database`;

const StoreSchema = new mongoose.Schema({
    key: { type: String, unique: true, required: true },
    data: { type: mongoose.Schema.Types.Mixed, default: {} }
});

const BotStore = mongoose.models.BotStore || mongoose.model('BotStore', StoreSchema);

function loadMaster() {
    try {
        if (fs.existsSync(DB_FILE)) {
            const parsed = fs.readJSONSync(DB_FILE);
            if (parsed && typeof parsed === 'object') return parsed;
        }
    } catch {}
    const init = {};
    try { fs.writeJSONSync(DB_FILE, init, { spaces: 2 }); } catch {}
    return init;
}

let masterDB = loadMaster();
const syncListeners = new Map();

function onSync(section, cb) {
    syncListeners.set(section, cb);
}

function getSection(section, defaultVal = {}) {
    if (masterDB[section] === undefined || masterDB[section] === null) {
        masterDB[section] = JSON.parse(JSON.stringify(defaultVal));
        try { fs.writeJSONSync(DB_FILE, masterDB, { spaces: 2 }); } catch {}
    }
    return masterDB[section];
}

let pushTimer = null;
function scheduleMongoPush() {
    if (!MONGO_URI) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(async () => {
        try {
            if (mongoose.connection.readyState !== 1) {
                await mongoose.connect(MONGO_URI);
            }
            await BotStore.updateOne(
                { key: MONGO_KEY },
                { $set: { data: masterDB } },
                { upsert: true }
            );
        } catch {}
    }, 1500);
}

function saveSection(section, dataObj) {
    masterDB[section] = dataObj;
    try {
        fs.writeJSONSync(DB_FILE, masterDB, { spaces: 2 });
    } catch {}
    scheduleMongoPush();
}

async function pullAllStores() {
    if (!MONGO_URI) return;
    try {
        if (mongoose.connection.readyState !== 1) {
            await mongoose.connect(MONGO_URI);
        }
        const doc = await BotStore.findOne({ key: MONGO_KEY }).lean();
        if (doc && doc.data && typeof doc.data === 'object' && Object.keys(doc.data).length > 0) {
            masterDB = { ...masterDB, ...doc.data };
            fs.writeJSONSync(DB_FILE, masterDB, { spaces: 2 });
            for (const [section, cb] of syncListeners.entries()) {
                if (masterDB[section] !== undefined && typeof cb === 'function') {
                    cb(masterDB[section]);
                }
            }
            console.log('☁️ Restored nora_database.json from MongoDB');
        }
    } catch {}
}

module.exports = { getSection, saveSection, onSync, pullAllStores };