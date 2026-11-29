require('dotenv').config();
const { getSection, saveSection, onSync } = require('./lib/dbSync');

// 🚀 DEFAULT PREFIX IS DOT (.)
const defaultSettings = {
    botName: process.env.BOT_NAME || 'Nora x md',
    prefix: ['.'],
    ownerName: 'madhav',
    menuImage: 'https://files.catbox.moe/wvupj3.png',
    antiLink: false,
    antiSpam: false
};

const settings = Object.assign({}, defaultSettings, getSection('settings', defaultSettings));
let users = getSection('users', []);
if (!Array.isArray(users)) users = [];

onSync('settings', (fresh) => {
    if (fresh && typeof fresh === 'object') Object.assign(settings, fresh);
});

onSync('users', (fresh) => {
    if (Array.isArray(fresh)) users = fresh;
});

module.exports = {
    sessionId: process.env.SESSION_ID || '',
    ownerNumber: (process.env.OWNER_NUMBER || '910000000000').replace(/[^0-9]/g, ''),
    sessionPrefix: process.env.SESSION_ID_PREFIX || 'Nora~',
    settings,

    saveSettings: (newSettings) => {
        Object.assign(settings, newSettings);
        saveSection('settings', settings);
    },
    saveUser: (userNumber) => {
        try {
            if (!users.includes(userNumber)) {
                users.push(userNumber);
                saveSection('users', users);
            }
        } catch {}
    },
    getTotalUsers: () => {
        return Array.isArray(users) ? users.length : 0;
    }
};