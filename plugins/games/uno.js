const { addXP, formatPlayerTag, formatXPBadge, cleanDigits } = require('./xpStore');

const NORA_FOOTER = '\n\n_ᴘᴏᴡᴇʀᴇᴅ ʙʏ ɴᴏʀᴀ ᴀʀᴇɴᴀ_';
const TIMEOUT_MS = 45 * 1000; // 45s per turn for card selection

const unoByMsgId = new Map();

const COLORS = ['red', 'blue', 'green', 'yellow'];
const COLOR_EMOJI = {
    red: '🔴',
    blue: '🔵',
    green: '🟢',
    yellow: '🟡',
    wild: '🌈'
};

const UNO_FULL_GUIDE =
    `╭━━〔 *🃏 ɴᴏʀᴀ ᴜɴᴏ — ꜰᴜʟʟ ɢᴜɪᴅᴇ* 〕━━╮\n\n` +
    `*🚀 1. ʜᴏᴡ ᴛᴏ ꜱᴛᴀʀᴛ*\n` +
    `• *ᴠꜱ ᴀɪ:* \`.uno\` → Reply *start*\n` +
    `• *ᴘᴠᴘ (2–4 ᴘʟᴀʏᴇʀꜱ):* \`.uno @user1 @user2\`\n` +
    `  👉 Tagged players reply *join* (or *start* once ≥2 joined) or *reject*.\n\n` +
    `*📩 2. ʏᴏᴜʀ ᴄᴀʀᴅꜱ (ᴘʀɪᴠᴀᴛᴇ ᴅᴍ)*\n` +
    `• In groups, your hand is sent secretly to your *Private DM*!\n` +
    `• Reply *hand* on the table anytime to resend your current cards.\n\n` +
    `*🎮 3. ʜᴏᴡ ᴛᴏ ᴘʟᴀʏ (ʀᴇᴘʟʏ ᴛᴏ ᴛᴀʙʟᴇ ᴄᴀʀᴅ)*\n` +
    `• Match the table card's *Color* or *Value* (or play a *Wild*).\n` +
    `• Reply with the *Card Number* from your hand (e.g., \`1\`, \`3\`) OR card name (e.g., \`red 5\`, \`blue skip\`).\n` +
    `• For Wild cards, add your chosen color: e.g., \`2 blue\` or \`wild red\` or \`+4 green\`.\n` +
    `• *draw* — Draw 1 card from deck (auto-plays if playable, else passes turn).\n` +
    `• *stop* — End the match.\n\n` +
    `*⚡ 4. ᴀᴄᴛɪᴏɴ ᴄᴀʀᴅꜱ*\n` +
    `• *Skip 🚫* — Skips the next player's turn.\n` +
    `• *Reverse 🔄* — Reverses play direction (acts like Skip in 2-player).\n` +
    `• *+2 ➕* — Next player draws 2 cards & loses their turn.\n` +
    `• *Wild 🌈* — Pick any color (Red/Blue/Green/Yellow).\n` +
    `• *Wild +4 🔥* — Pick any color + next player draws 4 cards & loses turn!\n\n` +
    `*🏆 5. ᴡɪɴɴɪɴɢ & xᴘ*\n` +
    `• First player to empty all cards wins *+100 XP*!\n` +
    `• Other players earn *+40 XP* • 45s turn timeout.\n` +
    `╰━━━━━━━━━━━━━━━━━━━━━━╯` +
    NORA_FOOTER;

function unwrapMsg(m) {
    if (!m) return null;
    if (m.ephemeralMessage) return unwrapMsg(m.ephemeralMessage.message);
    if (m.viewOnceMessage) return unwrapMsg(m.viewOnceMessage.message);
    if (m.viewOnceMessageV2) return unwrapMsg(m.viewOnceMessageV2.message);
    return m;
}

function getMsgText(msg) {
    const m = unwrapMsg(msg?.message);
    return (m?.conversation || m?.extendedTextMessage?.text || '').trim();
}

function getStanzaId(msg) {
    const m = unwrapMsg(msg?.message);
    return m?.extendedTextMessage?.contextInfo?.stanzaId || '';
}

function getSenderIds(sock, msg, ctxSender = '') {
    const ids = new Set();
    const list = [
        ctxSender,
        msg?.key?.participantPn,
        msg?.key?.participant,
        msg?.key?.fromMe ? sock?.user?.id : '',
        msg?.key?.fromMe ? sock?.user?.lid : '',
        !msg?.key?.remoteJid?.endsWith('@g.us') ? msg?.key?.remoteJid : ''
    ];
    for (const c of list) {
        const d = cleanDigits(c);
        if (d) ids.add(d);
    }
    return [...ids];
}

function matchesAnyId(replierIds = [], targetIds = []) {
    return replierIds.some(id => targetIds.includes(id));
}

function createDeck() {
    const deck = [];
    for (const color of COLORS) {
        deck.push({ color, value: '0' });
        for (let i = 1; i <= 9; i++) {
            deck.push({ color, value: String(i) });
            deck.push({ color, value: String(i) });
        }
        for (const special of ['skip', 'reverse', '+2']) {
            deck.push({ color, value: special });
            deck.push({ color, value: special });
        }
    }
    for (let i = 0; i < 4; i++) {
        deck.push({ color: 'wild', value: 'wild' });
        deck.push({ color: 'wild', value: '+4' });
    }
    return shuffle(deck);
}

function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function drawCards(game, count = 1) {
    const drawn = [];
    for (let i = 0; i < count; i++) {
        if (game.deck.length === 0) {
            if (game.discard.length <= 1) break;
            const top = game.discard.pop();
            game.deck = shuffle(game.discard.map(c => (c.value === 'wild' || c.value === '+4') ? { color: 'wild', value: c.value } : c));
            game.discard = [top];
        }
        const card = game.deck.pop();
        if (card) drawn.push(card);
    }
    return drawn;
}

function formatCard(card) {
    if (!card) return '🃏 Unknown';
    const emoji = COLOR_EMOJI[card.color] || '🌈';
    const valMap = {
        skip: 'SKIP 🚫',
        reverse: 'REVERSE 🔄',
        '+2': '+2 ➕',
        wild: 'WILD 🌈',
        '+4': 'WILD +4 🔥'
    };
    const label = valMap[card.value] || card.value.toUpperCase();
    if (card.color === 'wild') return `${emoji} *${label}*`;
    return `${emoji} *${card.color.toUpperCase()} ${label}*`;
}

function canPlayCard(card, topCard, activeColor) {
    if (!card || !topCard) return false;
    if (card.color === 'wild') return true;
    if (card.color === activeColor) return true;
    if (card.value === topCard.value) return true;
    return false;
}

async function sendPrivateHand(sock, game, player, note = '') {
    if (player.isAI) return;
    const isGroup = game.from.endsWith('@g.us');
    const targetJid = isGroup ? `${cleanDigits(player.jid)}@s.whatsapp.net` : game.from;

    const lines = player.hand.map((c, idx) => {
        const playable = canPlayCard(c, game.topCard, game.activeColor) ? ' ✅' : '';
        return `*${idx + 1}.* ${formatCard(c)}${playable}`;
    });

    const msgText =
        `${note ? note + '\n\n' : ''}` +
        `*🃏 ʏᴏᴜʀ ᴜɴᴏ ʜᴀɴᴅ (${player.hand.length} cards)*\n` +
        `• *ᴛᴀʙʟᴇ ᴛᴏᴘ:* ${formatCard(game.topCard)} _(Active Color: ${COLOR_EMOJI[game.activeColor]} ${game.activeColor.toUpperCase()})_\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `${lines.join('\n')}\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `_✅ = Playable now_\n` +
        `_Reply to the table card with card number (e.g. \`1\`), \`2 blue\` for wild, or \`draw\`._`;

    try {
        await sock.sendMessage(targetJid, { text: msgText });
    } catch {
        // Fallback in group if DM blocked
        await sock.sendMessage(game.from, {
            text: `⚠️ @${cleanDigits(player.jid)}, open DM with bot to receive private cards!`,
            mentions: [player.jid]
        }).catch(() => {});
    }
}

function getNextIndex(game, step = 1) {
    const len = game.players.length;
    return ((game.turnIdx + (step * game.direction)) % len + len) % len;
}

function formatTableCard(game, headerNote = '') {
    const cur = game.players[game.turnIdx];
    const dirArrow = game.direction === 1 ? '⬇️ Clockwise' : '⬆️ Counter-Clockwise';

    const roster = game.players.map((p, i) => {
        const tag = p.isAI ? '🤖 *NORA AI*' : formatPlayerTag(p.jid);
        const pointer = i === game.turnIdx ? '👉 ' : '• ';
        const unoBadge = p.hand.length === 1 ? ' 🔥 *UNO!*' : '';
        return `${pointer}${tag} — *${p.hand.length}* cards${unoBadge}`;
    }).join('\n');

    const curTag = cur.isAI ? '🤖 *NORA AI*' : formatPlayerTag(cur.jid);

    return (
        `${headerNote ? headerNote + '\n\n' : ''}` +
        `*🃏 ɴᴏʀᴀ ᴜɴᴏ ᴛᴀʙʟᴇ*\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🎴 *ᴛᴏᴘ ᴄᴀʀᴅ:* ${formatCard(game.topCard)}\n` +
        `🎨 *ᴀᴄᴛɪᴠᴇ ᴄᴏʟᴏʀ:* ${COLOR_EMOJI[game.activeColor]} *${game.activeColor.toUpperCase()}*\n` +
        `🔁 *ᴏʀᴅᴇʀ:* ${dirArrow}\n\n` +
        `*👥 ᴘʟᴀʏᴇʀꜱ:*\n${roster}\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🎯 *ᴛᴜʀɴ:* ${curTag}\n\n` +
        `*Reply with:* card number (\`1\`), \`2 red\` (for wild), \`draw\`, \`hand\`, \`guide\`, or \`stop\`` +
        NORA_FOOTER
    );
}

function parseCardSelection(input, hand) {
    const raw = input.toLowerCase().trim();
    const parts = raw.split(/\s+/);

    // Pick chosen wild color if specified anywhere in message
    let chosenColor = COLORS.find(c => parts.includes(c)) || null;

    // 1. Numeric index (e.g., "1" or "2 blue")
    const numMatch = parts[0]?.match(/^#?(\d+)$/);
    if (numMatch) {
        const idx = parseInt(numMatch[1], 10) - 1;
        if (idx >= 0 && idx < hand.length) {
            return { idx, chosenColor };
        }
        return { error: `⚠️ Invalid card number! You have *1* to *${hand.length}*.` };
    }

    // 2. Name match (e.g., "red 5", "blue skip", "wild green", "+4 yellow")
    const cleanStr = parts.filter(p => p !== 'play').join(' ');
    for (let i = 0; i < hand.length; i++) {
        const c = hand[i];
        if (c.color === 'wild') {
            if ((c.value === '+4' && (cleanStr.includes('+4') || cleanStr.includes('4'))) ||
                (c.value === 'wild' && cleanStr.includes('wild') && !cleanStr.includes('+4'))) {
                return { idx: i, chosenColor };
            }
        } else {
            const hasColor = cleanStr.includes(c.color);
            const hasVal = cleanStr.includes(c.value) || (c.value === 'reverse' && cleanStr.includes('rev'));
            if (hasColor && hasVal) return { idx: i, chosenColor };
        }
    }

    return null;
}

async function applyCardPlay(sock, game, playerIdx, cardIdx, chosenColor) {
    const player = game.players[playerIdx];
    const card = player.hand.splice(cardIdx, 1)[0];
    game.topCard = card;
    game.discard.push(card);

    if (card.color === 'wild') {
        game.activeColor = COLORS.includes(chosenColor)
            ? chosenColor
            : COLORS[Math.floor(Math.random() * COLORS.length)];
    } else {
        game.activeColor = card.color;
    }

    const pTag = player.isAI ? '🤖 *NORA AI*' : formatPlayerTag(player.jid);
    let log = `🎴 ${pTag} played ${formatCard(card)}${card.color === 'wild' ? ` → Color: ${COLOR_EMOJI[game.activeColor]} *${game.activeColor.toUpperCase()}*` : ''}!`;
    if (player.hand.length === 1) log += `\n🔥 *${player.isAI ? 'NORA AI' : '@' + cleanDigits(player.jid)} called UNO! (1 card left)*`;

    // Check Win
    if (player.hand.length === 0) {
        return { won: true, winner: player, log };
    }

    let step = 1;
    if (card.value === 'reverse') {
        if (game.players.length === 2) {
            step = 2;
            log += `\n🔄 *Reverse!* Acts as Skip in 2-player!`;
        } else {
            game.direction *= -1;
            log += `\n🔄 *Direction Reversed!*`;
        }
    } else if (card.value === 'skip') {
        const skipped = game.players[getNextIndex(game, 1)];
        const sTag = skipped.isAI ? '🤖 *NORA AI*' : formatPlayerTag(skipped.jid);
        log += `\n🚫 ${sTag}'s turn was *skipped*!`;
        step = 2;
    } else if (card.value === '+2') {
        const victim = game.players[getNextIndex(game, 1)];
        const drawn = drawCards(game, 2);
        victim.hand.push(...drawn);
        const vTag = victim.isAI ? '🤖 *NORA AI*' : formatPlayerTag(victim.jid);
        log += `\n➕ ${vTag} drew *2 cards* & was skipped!`;
        if (!victim.isAI) await sendPrivateHand(sock, game, victim, `➕ *You drew 2 cards from +2!*`);
        step = 2;
    } else if (card.value === '+4') {
        const victim = game.players[getNextIndex(game, 1)];
        const drawn = drawCards(game, 4);
        victim.hand.push(...drawn);
        const vTag = victim.isAI ? '🤖 *NORA AI*' : formatPlayerTag(victim.jid);
        log += `\n🔥 ${vTag} drew *4 cards* & was skipped!`;
        if (!victim.isAI) await sendPrivateHand(sock, game, victim, `🔥 *You drew 4 cards from Wild +4!*`);
        step = 2;
    }

    game.turnIdx = getNextIndex(game, step);
    return { won: false, log };
}

async function runAITurnsIfNeeded(sock, game, logLines) {
    let safety = 0;
    while (game.players[game.turnIdx]?.isAI && safety < 10) {
        safety++;
        const ai = game.players[game.turnIdx];
        const playableIdx = ai.hand.findIndex(c => canPlayCard(c, game.topCard, game.activeColor));

        if (playableIdx !== -1) {
            // AI picks its most abundant color for wilds
            const colorCounts = { red: 0, blue: 0, green: 0, yellow: 0 };
            for (const c of ai.hand) if (colorCounts[c.color] !== undefined) colorCounts[c.color]++;
            const bestColor = Object.entries(colorCounts).sort((a, b) => b[1] - a[1])[0][0];

            const res = await applyCardPlay(sock, game, game.turnIdx, playableIdx, bestColor);
            logLines.push(res.log);
            if (res.won) return res;
        } else {
            const [drawn] = drawCards(game, 1);
            if (drawn) {
                ai.hand.push(drawn);
                if (canPlayCard(drawn, game.topCard, game.activeColor)) {
                    const res = await applyCardPlay(sock, game, game.turnIdx, ai.hand.length - 1, 'red');
                    logLines.push(`🤖 *NORA AI* drew a playable card & played it!\n${res.log}`);
                    if (res.won) return res;
                    continue;
                }
            }
            logLines.push(`🤖 *NORA AI* had no match, drew 1 card & passed.`);
            game.turnIdx = getNextIndex(game, 1);
        }
    }
    return { won: false };
}

async function finishGame(sock, game, winner, quotedMsg, logText) {
    const mentions = game.players.filter(p => !p.isAI).map(p => p.jid);
    const wTag = winner.isAI ? '🤖 *NORA AI*' : formatPlayerTag(winner.jid);
    let xpSummary = '';

    for (const p of game.players) {
        if (p.isAI) continue;
        if (p === winner) {
            xpSummary += `\n🏆 ${formatPlayerTag(p.jid)}${formatXPBadge(addXP(p.jid, 100, 'UNO Win', 'win'))}`;
        } else {
            xpSummary += `\n💫 ${formatPlayerTag(p.jid)}${formatXPBadge(addXP(p.jid, 40, 'UNO Loss', 'loss'))}`;
        }
    }

    await sock.sendMessage(game.from, {
        text: `${logText}\n\n🎉 *ᴜɴᴏ ᴄʜᴀᴍᴘɪᴏɴ:* ${wTag}!${xpSummary}${NORA_FOOTER}`,
        mentions
    }, { quoted: quotedMsg });
}

module.exports = [
    {
        command: 'uno',
        aliases: ['unogame', 'cards'],
        category: 'games',

        async before(sock, msg, extra = {}) {
            const stanzaId = getStanzaId(msg);
            if (!stanzaId || !unoByMsgId.has(stanzaId)) return false;

            const game = unoByMsgId.get(stanzaId);
            const from = msg.key.remoteJid;
            if (game.from !== from) return false;

            const text = getMsgText(msg);
            if (!text) return false;

            const replierIds = getSenderIds(sock, msg, extra?.sender);
            const playerIdx = game.players.findIndex(p => !p.isAI && matchesAnyId(replierIds, p.ids));
            if (playerIdx === -1) return false;

            const player = game.players[playerIdx];
            player.ids = [...new Set([...player.ids, ...replierIds])];
            const lower = text.toLowerCase();

            if (['guide', 'help', 'rules'].includes(lower)) {
                game.expiresAt = Date.now() + TIMEOUT_MS;
                await sock.sendMessage(from, { text: UNO_FULL_GUIDE }, { quoted: msg });
                return true;
            }

            if (['stop', 'end', 'quit'].includes(lower)) {
                unoByMsgId.delete(stanzaId);
                await sock.sendMessage(from, { text: `🛑 *ᴜɴᴏ ᴍᴀᴛᴄʜ ꜱᴛᴏᴘᴘᴇᴅ!*${NORA_FOOTER}` }, { quoted: msg });
                return true;
            }

            if (Date.now() > game.expiresAt) {
                unoByMsgId.delete(stanzaId);
                await sock.sendMessage(from, { text: `⏰ *ᴜɴᴏ ᴛɪᴍᴇᴏᴜᴛ!* (45s passed)${NORA_FOOTER}` }, { quoted: msg });
                return true;
            }

            // LOBBY PHASE
            if (game.status === 'lobby') {
                if (game.isAI) {
                    if (playerIdx !== 0 || lower !== 'start') return false;
                } else {
                    if (['reject', 'decline', 'no'].includes(lower) && playerIdx !== 0) {
                        unoByMsgId.delete(stanzaId);
                        await sock.sendMessage(from, { text: `❌ *${formatPlayerTag(player.jid)} declined the UNO challenge!*${NORA_FOOTER}`, mentions: [player.jid] }, { quoted: msg });
                        return true;
                    }
                    if (lower === 'join' || lower === 'accept') {
                        player.joined = true;
                    } else if (lower === 'start') {
                        player.joined = true;
                    } else {
                        return false;
                    }

                    const joinedCount = game.players.filter(p => p.joined).length;
                    if (joinedCount < game.players.length && lower !== 'start') {
                        game.expiresAt = Date.now() + TIMEOUT_MS;
                        await sock.sendMessage(from, {
                            text: `✅ ${formatPlayerTag(player.jid)} joined! (${joinedCount}/${game.players.length} ready — reply *join* or *start*)`,
                            mentions: [player.jid]
                        }, { quoted: msg });
                        return true;
                    }
                    game.players = game.players.filter(p => p.joined);
                    if (game.players.length < 2) {
                        await sock.sendMessage(from, { text: '⚠️ *Need at least 2 joined players to start PvP UNO!*' }, { quoted: msg });
                        return true;
                    }
                }

                // Deal 7 cards each + flip first non-wild card
                unoByMsgId.delete(stanzaId);
                game.deck = createDeck();
                for (const p of game.players) {
                    p.hand = drawCards(game, 7);
                }

                let firstCard = drawCards(game, 1)[0];
                while (firstCard && firstCard.color === 'wild') {
                    game.deck.unshift(firstCard);
                    firstCard = drawCards(game, 1)[0];
                }
                game.topCard = firstCard;
                game.activeColor = firstCard.color;
                game.discard = [firstCard];
                game.status = 'active';
                game.turnIdx = 0;
                game.expiresAt = Date.now() + TIMEOUT_MS;

                for (const p of game.players) {
                    if (!p.isAI) await sendPrivateHand(sock, game, p, `🎴 *UNO Started! Here are your 7 starting cards:*`);
                }

                const mentions = game.players.filter(p => !p.isAI).map(p => p.jid);
                const sent = await sock.sendMessage(from, {
                    text: formatTableCard(game, `🔥 *ᴜɴᴏ ᴍᴀᴛᴄʜ ꜱᴛᴀʀᴛᴇᴅ!* (Check your DM for your cards!)`),
                    mentions
                }, { quoted: msg });
                game.msgId = sent?.key?.id;
                if (game.msgId) unoByMsgId.set(game.msgId, game);
                return true;
            }

            // ACTIVE PHASE
            if (lower === 'hand' || lower === 'cards') {
                game.expiresAt = Date.now() + TIMEOUT_MS;
                await sendPrivateHand(sock, game, player, `🔄 *Refreshed Hand:*`);
                await sock.sendMessage(from, { react: { text: '📩', key: msg.key } }).catch(() => {});
                return true;
            }

            if (game.turnIdx !== playerIdx) return false;

            const mentions = game.players.filter(p => !p.isAI).map(p => p.jid);
            const logLines = [];

            // DRAW ACTION
            if (lower === 'draw' || lower === 'pass') {
                const [drawn] = drawCards(game, 1);
                if (!drawn) {
                    game.turnIdx = getNextIndex(game, 1);
                    logLines.push(`🃏 ${formatPlayerTag(player.jid)} passed (deck empty).`);
                } else {
                    player.hand.push(drawn);
                    if (canPlayCard(drawn, game.topCard, game.activeColor)) {
                        const res = await applyCardPlay(sock, game, playerIdx, player.hand.length - 1, 'red');
                        logLines.push(`🃏 ${formatPlayerTag(player.jid)} drew ${formatCard(drawn)} & auto-played it!\n${res.log}`);
                        if (res.won) {
                            unoByMsgId.delete(stanzaId);
                            await finishGame(sock, game, res.winner, msg, logLines.join('\n'));
                            return true;
                        }
                    } else {
                        logLines.push(`🃏 ${formatPlayerTag(player.jid)} drew 1 card & passed.`);
                        game.turnIdx = getNextIndex(game, 1);
                    }
                    await sendPrivateHand(sock, game, player, `🃏 *You drew:* ${formatCard(drawn)}`);
                }
            } else {
                const parsed = parseCardSelection(text, player.hand);
                if (!parsed) return false;
                if (parsed.error) {
                    await sock.sendMessage(from, { text: parsed.error }, { quoted: msg });
                    return true;
                }

                const chosenCard = player.hand[parsed.idx];
                if (!canPlayCard(chosenCard, game.topCard, game.activeColor)) {
                    await sock.sendMessage(from, {
                        text: `⚠️ ${formatCard(chosenCard)} does *not* match ${formatCard(game.topCard)} (Color: *${game.activeColor.toUpperCase()}*)! Pick another card or reply \`draw\`.`
                    }, { quoted: msg });
                    return true;
                }

                if (chosenCard.color === 'wild' && !parsed.chosenColor) {
                    await sock.sendMessage(from, {
                        text: `🌈 *Specify a color for your Wild card!*\n_Example: \`${parsed.idx + 1} red\`, \`${parsed.idx + 1} blue\`, \`${parsed.idx + 1} green\`, or \`${parsed.idx + 1} yellow\`_`
                    }, { quoted: msg });
                    return true;
                }

                const res = await applyCardPlay(sock, game, playerIdx, parsed.idx, parsed.chosenColor);
                logLines.push(res.log);
                if (res.won) {
                    unoByMsgId.delete(stanzaId);
                    await finishGame(sock, game, res.winner, msg, logLines.join('\n'));
                    return true;
                }
                await sendPrivateHand(sock, game, player);
            }

            // AI Turn(s)
            const aiRes = await runAITurnsIfNeeded(sock, game, logLines);
            if (aiRes.won) {
                unoByMsgId.delete(stanzaId);
                await finishGame(sock, game, aiRes.winner, msg, logLines.join('\n'));
                return true;
            }

            // Also send updated hand to next human player if their cards changed or it's their turn
            const nextHuman = game.players[game.turnIdx];
            if (nextHuman && !nextHuman.isAI && nextHuman !== player) {
                await sendPrivateHand(sock, game, nextHuman, `🎯 *It's your turn in UNO!*`);
            }

            unoByMsgId.delete(stanzaId);
            game.expiresAt = Date.now() + TIMEOUT_MS;
            const sent = await sock.sendMessage(from, {
                text: formatTableCard(game, logLines.join('\n')),
                mentions
            }, { quoted: msg });
            game.msgId = sent?.key?.id;
            if (game.msgId) unoByMsgId.set(game.msgId, game);
            return true;
        },

        async execute(sock, msg, args, { reply, sender }) {
            const from = msg.key.remoteJid;
            const p1Ids = getSenderIds(sock, msg, sender);

            if (['guide', 'help', 'rules'].includes(args[0]?.toLowerCase())) {
                return sock.sendMessage(from, { text: UNO_FULL_GUIDE }, { quoted: msg });
            }

            if (['stop', 'end'].includes(args[0]?.toLowerCase())) {
                let removed = 0;
                for (const [k, v] of unoByMsgId.entries()) {
                    if (v.from === from && v.players.some(p => !p.isAI && matchesAnyId(p1Ids, p.ids))) {
                        unoByMsgId.delete(k);
                        removed++;
                    }
                }
                return reply(removed ? '🛑 *ᴜɴᴏ ᴍᴀᴛᴄʜ ꜱᴛᴏᴘᴘᴇᴅ!*' : '⚠️ *No active UNO match found for you here.*');
            }

            const ctx = unwrapMsg(msg.message)?.extendedTextMessage?.contextInfo;
            const rawMentioned = ctx?.mentionedJid || [];
            const uniqueOpponents = [];
            const seenDigits = new Set(p1Ids);

            for (const mJid of rawMentioned) {
                const d = cleanDigits(mJid);
                if (d && !seenDigits.has(d)) {
                    seenDigits.add(d);
                    uniqueOpponents.push(mJid);
                }
            }

            const isPvP = uniqueOpponents.length > 0;
            const players = [
                { jid: sender, ids: p1Ids, hand: [], isAI: false, joined: true }
            ];

            if (isPvP) {
                for (const opp of uniqueOpponents.slice(0, 3)) {
                    players.push({ jid: opp, ids: [cleanDigits(opp)], hand: [], isAI: false, joined: false });
                }
            } else {
                players.push({ jid: 'ai', ids: [], hand: [], isAI: true, joined: true });
            }

            const mentions = players.filter(p => !p.isAI).map(p => p.jid);
            const rosterLines = players.map((p, i) =>
                `${i + 1}. ${p.isAI ? '🤖 *NORA AI (Lvl 15)*' : formatPlayerTag(p.jid)} ${p.joined ? '✅' : '⏳'}`
            ).join('\n');

            const lobbyText =
                `*🃏 ɴᴏʀᴀ ᴜɴᴏ ʟᴏʙʙʏ (${isPvP ? 'ᴘᴠᴘ' : 'ᴀɪ ᴍᴏᴅᴇ'})*\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `${rosterLines}\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `*📖 ʜᴏᴡ ᴛᴏ ᴘʟᴀʏ:*\n` +
                `• Cards are dealt privately to each player's *DM*.\n` +
                `• Win: *+100 XP* | Loss: *+40 XP* • Reply *guide* for full rules.\n\n` +
                (isPvP
                    ? `👉 *Tagged players reply \`join\` (or \`start\` once ready) or \`reject\`!*`
                    : `👉 *Reply \`start\` to begin or \`stop\` to cancel!*`) +
                NORA_FOOTER;

            const sent = await sock.sendMessage(from, { text: lobbyText, mentions }, { quoted: msg });
            const game = {
                from,
                status: 'lobby',
                isAI: !isPvP,
                players,
                deck: [],
                discard: [],
                topCard: null,
                activeColor: 'red',
                direction: 1,
                turnIdx: 0,
                msgId: sent?.key?.id,
                expiresAt: Date.now() + TIMEOUT_MS
            };
            if (game.msgId) unoByMsgId.set(game.msgId, game);
        }
    }
];