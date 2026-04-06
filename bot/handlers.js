const { User, Score } = require('../config/database');
const { checkWinner, botPlay, formatBoardPremium, THEMES } = require('../game/engine');
const { lastPromoKeys } = require('./scheduler');
const fs = require('fs');
const path = require('path');

const LOG_FILE = path.join(__dirname, '../log.txt');

const delay = ms => new Promise(res => setTimeout(res, ms));

function logToFile(data) {
    const timestamp = new Date().toLocaleString();
    const logEntry = `[${timestamp}] ${data}\n`;
    console.log(logEntry.trim());
    fs.appendFileSync(LOG_FILE, logEntry);
}

// Helper: Ensure user exists in DB
async function getOrInitUser(playerJid) {
    let user = await User.findOne({ playerJid });
    if (!user) {
        user = new User({ playerJid });
        await user.save();
    }
    return user;
}

// Helper: Safely track Score
async function updateScore(playerJid, result) {
    let score = await Score.findOne({ playerJid });
    if (!score) score = new Score({ playerJid });
    
    score.totalGames += 1;
    if (result === 'X') score.wins += 1;
    else if (result === 'O') score.losses += 1;
    else if (result === 'Draw') score.draws += 1;

    await score.save();
}

async function handleMessage(sock, msg, games) {
    if (!msg.message || msg.key.fromMe) return;

    const jid = msg.key.remoteJid; // This is the chat (GroupId or UserJid)
    const playerJid = msg.key.participant || msg.key.remoteJid; // Real user ID

    let text = (msg.message.conversation || msg.message.extendedTextMessage?.text || "").trim().toLowerCase();

    // Log the incoming message
    logToFile(`📩 INCOMING: [${jid}] [${playerJid}] [ID: ${msg.key.id}] -> Text: "${text}"`);

    // Auto Restart / Promo Response Check (Phase 7 & 10)
    const activeGame = (games[jid] && games[jid][playerJid]) ? games[jid][playerJid] : null;
    const lowerText = text.toLowerCase().trim();
    const isYes = ["ok", "okk", "okkk", "okkkk", "ook", "ha", "haa", "haan", "han", "y", "yes", "h", "ji", "yup"].includes(lowerText);
    
    // If user says "ok" and there is NO active "playing" game, start one!
    if (isYes && (!activeGame || activeGame.status === "game_over")) {
        // --- Condense Old Game-Over Board (Phase 9) ---
        if (activeGame && activeGame.status === "game_over" && activeGame.lastBoardKey && activeGame.lastResultText) {
            logToFile(`🧹 CLEANUP: Condensing old game-over board for [${playerJid}]`);
            await sock.sendMessage(jid, { text: activeGame.lastResultText, edit: activeGame.lastBoardKey }).catch(() => {});
        }
        text = "/play"; // Map to play command
    }

    if (text === "/play" || text === "/start") {
        logToFile(`🎮 COMMAND: [${playerJid}] requested ${text} in [${jid}]`);
        const user = await getOrInitUser(playerJid);

        // --- Cleanup Last Promo (Phase 9.2) ---
        if (lastPromoKeys[jid]) {
            logToFile(`🧹 CLEANUP: Deleting promo in [${jid}] after activity.`);
            sock.sendMessage(jid, { delete: lastPromoKeys[jid] }).catch(() => {});
            delete lastPromoKeys[jid]; // Remove from tracker
        }
        
        // --- Handle Active Game Termination (Cleanup) ---
        if (activeGame && activeGame.status === "playing" && activeGame.lastBoardKey) {
            logToFile(`🚫 TERMINATING: Old game in [${jid}] for [${playerJid}] to start new one.`);
            const termText = `🚫 *GAME TERMINATED* 🚫\n_This match was cancelled because a new game was started._`;
            await sock.sendMessage(jid, { text: termText, edit: activeGame.lastBoardKey }).catch(() => {});
        }
        
        // --- Secret Dynamic Probability (33% Elite, 67% Pro) ---
        user.gameCount += 1;
        await user.save();

        let effectiveLevel = user.selectedLevel;
        if (user.selectedLevel === 'pro') {
            const isEliteTurn = Math.random() < 0.33; // ~33% chance
            effectiveLevel = isEliteTurn ? 'elite' : 'pro';
            logToFile(`🤫 SECRET: Game #${user.gameCount} -> Probability Roll: [${effectiveLevel}] for [${playerJid}]`);
        }

        if (!games[jid]) games[jid] = {};
        
        games[jid][playerJid] = {
            board: Array(9).fill(null),
            level: effectiveLevel,
            theme: user.selectedTheme,
            status: "playing",
            lastBoardKey: null
        };

        const boardStr = formatBoardPremium(games[jid][playerJid].board, user.selectedTheme);
        const footerInfo = `👉 Your Turn!`;
        
        const sentMsg = await sock.sendMessage(jid, { text: `${boardStr}\n${footerInfo}` });
        games[jid][playerJid].lastBoardKey = sentMsg.key;
        return;
    }

    if (text === "/restart") {
        if (activeGame && activeGame.status === "playing") {
             const user = await getOrInitUser(playerJid);
             
             // Increment count and apply random probability
             user.gameCount += 1;
             await user.save();

             let effectiveLevel = user.selectedLevel;
             if (user.selectedLevel === 'pro') {
                 const isEliteTurn = Math.random() < 0.33;
                 effectiveLevel = isEliteTurn ? 'elite' : 'pro';
                 logToFile(`🤫 SECRET RESTART: Game #${user.gameCount} -> Probability Roll: [${effectiveLevel}] for [${playerJid}]`);
             }
             
             activeGame.board = Array(9).fill(null);
             activeGame.level = effectiveLevel;
             activeGame.status = "playing";
             const boardStr = formatBoardPremium(activeGame.board, user.selectedTheme);
             const footerInfo = `👉 Your Turn! Restarted.`;
             await sock.sendMessage(jid, { text: `${boardStr}\n${footerInfo}`, edit: activeGame.lastBoardKey });
        } else {
             await sock.sendMessage(jid, { text: "No active game to restart. Use /play to start." });
        }
        return;
    }

    if (text.startsWith("/theme")) {
        const parts = text.split(" ");
        const themeOption = parts[1];
        if (themeOption && THEMES[themeOption]) {
            const user = await getOrInitUser(playerJid);
            user.selectedTheme = themeOption;
            await user.save();
            await sock.sendMessage(jid, { text: `✅ Theme updated to *${themeOption}*` });
            
            // If game is active, update the display
            if (activeGame && activeGame.status === "playing") {
                activeGame.theme = themeOption;
                const boardStr = formatBoardPremium(activeGame.board, activeGame.theme);
                await sock.sendMessage(jid, { text: `${boardStr}\n👉 Your Turn!`, edit: activeGame.lastBoardKey });
            }
        } else {
            await sock.sendMessage(jid, { text: "⚠️ Invalid theme. Available: classic, neon, forest, ocean." });
        }
        return;
    }

    if (text.startsWith("/level")) {
        const parts = text.split(" ");
        const levelOption = parts[1];
        if (["noob", "pro", "elite"].includes(levelOption)) {
            const user = await getOrInitUser(playerJid);
            user.selectedLevel = levelOption;
            await user.save();
            await sock.sendMessage(jid, { text: `✅ Difficulty set to *${levelOption}*` });
            
            if (activeGame && activeGame.status === "playing") {
                activeGame.level = levelOption;
            }
        } else {
            await sock.sendMessage(jid, { text: "⚠️ Invalid level. Available: noob, pro, elite." });
        }
        return;
    }

    if (text === "/score") {
        const score = await Score.findOne({ playerJid });
        if (!score) {
            await sock.sendMessage(jid, { text: "📊 No matches played yet." });
        } else {
            await sock.sendMessage(jid, { text: `📊 *Global Score*\n👤 Wins: ${score.wins}\n🤖 Losses: ${score.losses}\n🤝 Draws: ${score.draws}\n🎮 Total: ${score.totalGames}` });
        }
        return;
    }

    if (text === "/leaderboard") {
        logToFile(`🏆 COMMAND: [${playerJid}] requested /leaderboard`);
        const topScores = await Score.find().sort({ wins: -1 }).limit(10);
        
        if (topScores.length === 0) {
            await sock.sendMessage(jid, { text: "🏆 *Leaderboard is currently empty!*" });
            return;
        }

        let lbText = `🏆 *ELITE LEADERBOARD (Top 10)* 🏆\n\n`;
        const mentions = [];

        topScores.forEach((s, i) => {
            const medal = i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : "👤"));
            const userMention = `@${s.playerJid.split("@")[0]}`;
            
            // Calculate Win Rate
            const total = s.wins + s.losses + s.draws;
            const winRate = total > 0 ? Math.round((s.wins / total) * 100) : 0;
            
            lbText += `${medal} ${userMention} | ${s.wins}W | ${winRate}% WR\n`;
            mentions.push(s.playerJid);
        });
        
        lbText += `\n_Stats based on Wins, Losses & Draws performance._`;
        
        await sock.sendMessage(jid, { text: lbText, mentions });
        return;
    }

    if (text === "/help") {
        const helpText = `🏆 *TIC TAC TOE ELITE - HELP MENU* 🏆\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n\n` +
        `🎮 *GAMEPLAY*\n` +
        `• */play* or */start* : Launch a new game\n` +
        `• *1-9* : Just send a number to play your move (faster!)\n` +
        `• */move <1-9>* : Standard move command\n` +
        `• */restart* : Reset your current match\n\n` +
        `🎨 *CUSTOMIZE*\n` +
        `• */theme <name>* : Change board icons\n` +
        `  _Themes: classic, neon, forest, ocean_\n` +
        `• */level <name>* : Change bot difficulty\n` +
        `  _Levels: noob, pro, elite (unbeatable)_\n\n` +
        `📈 *STATS*\n` +
        `• */score* : View your personal record\n` +
        `• */leaderboard* : View top 10 global players\n\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 *TIP:* After a game ends, just reply with *'ok'* or *'haan'* to play again instantly!`;
        
        await sock.sendMessage(jid, { text: helpText });
        return;
    }

    // Move Command Handling (Support both "/move 5" and just "5")
    const isPlainNumber = /^[1-9]$/.test(text);
    const isMoveCommand = text.startsWith("/move ");

    if (isMoveCommand || (isPlainNumber && activeGame && activeGame.status === "playing")) {
        if (!activeGame || activeGame.status !== "playing") {
             if (isMoveCommand) logToFile(`⚠️ IGNORED: [${playerJid}] attempted move but no active game in [${jid}]`);
             return;
        }

        // Auto delete move command/number
        sock.sendMessage(jid, { delete: msg.key }).catch(() => {});

        let moveStr = "";
        if (isMoveCommand) moveStr = text.split(" ")[1];
        else moveStr = text;

        if (!/^[1-9]$/.test(moveStr)) {
             logToFile(`⚠️ INVALID MOVE: [${playerJid}] sent "${moveStr}"`);
             return;
        }

        const move = parseInt(moveStr) - 1;
        logToFile(`🕹️ MOVE: [${playerJid}] chose position ${move + 1} in [${jid}]`);

        if (activeGame.board[move] !== null) {
            // Already occupied
            const boardStr = formatBoardPremium(activeGame.board, activeGame.theme);
            await sock.sendMessage(jid, { text: `${boardStr}\n⚠️ Position occupied. Pick another.`, edit: activeGame.lastBoardKey });
            return;
        }

        // Human turn
        activeGame.board[move] = 'X';
        let actionLog = `👤 You played at ${move + 1}`;
        let winner = checkWinner(activeGame.board);

        if (!winner) {
            // Update to show AI generating move
            let boardStr = formatBoardPremium(activeGame.board, activeGame.theme);
            await sock.sendMessage(jid, { text: `${boardStr}\n🤖 AI Thinking...\n${actionLog}`, edit: activeGame.lastBoardKey });
            
            // Simulating composing status and anti-spam delay
            await sock.sendPresenceUpdate('composing', jid);
            await delay(1200);
            await sock.sendPresenceUpdate('available', jid);

            const botMove = botPlay(activeGame.board, activeGame.level);
            if (botMove !== -1) {
                activeGame.board[botMove] = 'O';
                logToFile(`🤖 BOT MOVE: Bot played position ${botMove + 1} in [${jid}] for [${playerJid}]`);
                winner = checkWinner(activeGame.board);
                actionLog += `\n🤖 Bot played at ${botMove + 1}`;
            }
        }

        // Final view
        let boardStr = formatBoardPremium(activeGame.board, activeGame.theme);
        
        if (winner) {
            activeGame.status = "game_over";
            logToFile(`🏁 RESULT: Winner is [${winner}] in [${jid}] for [${playerJid}]`);
            await updateScore(playerJid, winner);
            
            const resultText = winner === 'Draw' ? "🤝 *It's a Draw!*" : (winner === 'X' ? "🏆 *Congratulations! You Won!*" : "🤖 *Bot Won! Try again.*");
            
            // Store for Phase 9 Cleanup
            activeGame.lastResultText = `🏁 *GAME OVER*\n${resultText}`;
            
            await sock.sendMessage(jid, { text: `${boardStr}\n🏁 *GAME OVER*\n${resultText}\n\n${actionLog}`, edit: activeGame.lastBoardKey });
            
            // Phase 7 Custom Replay Prompt
            await delay(1000); // small delay before prompt
            await sock.sendMessage(jid, { text: `Do you want to play again? Reply ok / haan` });
        } else {
            await sock.sendMessage(jid, { text: `${boardStr}\n👉 Your Turn!\n${actionLog}`, edit: activeGame.lastBoardKey });
        }
    }
}

module.exports = {
    handleMessage
};
