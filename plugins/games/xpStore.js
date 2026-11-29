const { getSection, saveSection, onSync } = require('../../lib/dbSync');

function cleanDigits(jid = '') {
    return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

let xpDB = getSection('games', { users: {} });
if (!xpDB.users) xpDB.users = {};

onSync('games', (fresh) => {
    if (fresh && typeof fresh === 'object') {
        xpDB = { users: fresh.users || {} };
    }
});

function saveXP() {
    saveSection('games', xpDB);
}

function getRankTitle(level) {
    if (level >= 20) return '👑 Arena Master';
    if (level >= 10) return '🥇 Pro';
    if (level >= 5) return '🥈 Challenger';
    return '🥉 Rookie';
}

function calcLevel(xp = 0) {
    const safeXp = Math.max(0, Number(xp) || 0);
    const level = Math.floor(safeXp / 100) + 1;
    const currentLevelXp = safeXp % 100;
    const neededForNext = 100 - currentLevelXp;
    return { level, currentLevelXp, neededForNext, rank: getRankTitle(level) };
}

function addXP(jid, amount, reason = 'Game', outcome = 'neutral') {
    const num = cleanDigits(jid);
    if (!num) return null;

    if (!xpDB.users[num]) {
        xpDB.users[num] = { xp: 0, wins: 0, played: 0, streak: 0, lastReason: reason };
    }

    const u = xpDB.users[num];
    const prevLevel = calcLevel(u.xp).level;
    let bonus = 0;

    if (outcome === 'win') {
        u.wins = (u.wins || 0) + 1;
        u.streak = (u.streak || 0) + 1;
        if (u.streak >= 3) bonus = 20;
    } else if (outcome === 'loss') {
        u.streak = 0;
    }

    const totalAdded = Math.max(0, Number(amount) || 0) + bonus;
    u.xp += totalAdded;
    u.played = (u.played || 0) + 1;
    u.lastReason = reason;

    const newInfo = calcLevel(u.xp);
    saveXP();

    return {
        num,
        added: totalAdded,
        streakBonus: bonus,
        streak: u.streak || 0,
        totalXp: u.xp,
        level: newInfo.level,
        rank: newInfo.rank,
        leveledUp: newInfo.level > prevLevel,
        neededForNext: newInfo.neededForNext
    };
}

function getUserXP(jid) {
    const num = cleanDigits(jid);
    const u = xpDB.users[num] || { xp: 0, wins: 0, played: 0, streak: 0 };
    const lvl = calcLevel(u.xp);
    return { num, xp: u.xp, wins: u.wins || 0, played: u.played || 0, streak: u.streak || 0, ...lvl };
}

function formatPlayerTag(jid) {
    const info = getUserXP(jid);
    return `@${info.num} (Lvl ${info.level})`;
}

function formatXPBadge(res) {
    if (!res) return '';
    let line = `\n✨ *+${res.added} XP* (Total: *${res.totalXp} XP* • Lvl *${res.level}*)`;
    if (res.streakBonus > 0) {
        line += ` 🔥 *+${res.streakBonus} Streak Bonus (${res.streak}x)!*`;
    }
    if (res.leveledUp) {
        line += `\n🎊 *LEVEL UP!* Reached *Level ${res.level}* (${res.rank})!`;
    }
    return line;
}

function getLeaderboard(limit = 10) {
    return Object.entries(xpDB.users || {})
        .map(([num, u]) => ({ num, xp: u.xp || 0, wins: u.wins || 0, ...calcLevel(u.xp || 0) }))
        .sort((a, b) => b.xp - a.xp)
        .slice(0, limit);
}

module.exports = { addXP, getUserXP, formatPlayerTag, formatXPBadge, getLeaderboard, cleanDigits };