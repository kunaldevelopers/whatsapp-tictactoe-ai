require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const P = require('pino');
const express = require('express');
const qrcode = require('qrcode');

// --- CONFIGURATION ---
const AUTH_DIR = path.join(__dirname, 'auth_cricket_bot');
const STARTUP_JID = process.env.STARTUP_JID;
const PORT = process.env.PORT || 3001;

// Game state tracking: JID -> state
const games = {};

let sock = null;
let currentQR = "";
let isConnected = false;

// --- Express Server for QR Code ---
const app = express();
app.get('/', (req, res) => {
    if (isConnected) {
        res.send(`<h1 style="color: green; text-align: center;">✅ Premium Tic Tac Toe Bot is LIVE!</h1>`);
    } else if (currentQR) {
        res.send(`<div style="text-align: center;"><img src="${currentQR}" /><p>Scan QR to start</p></div>`);
    } else {
        res.send(`<h1 style="text-align: center;">⏳ Initializing...</h1>`);
    }
});

let serverStarted = false;
function startWebServer() {
    if (!serverStarted) {
        app.listen(PORT, () => console.log(`🔗 SCAN QR HERE: http://localhost:${PORT}`));
        serverStarted = true;
    }
}

// --- Tic Tac Toe Logic (Minimax) ---

const WIN_COMBOS = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]
];

function checkWinner(board) {
    for (const [a, b, c] of WIN_COMBOS) {
        if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
    }
    if (board.every(cell => cell !== null)) return 'Draw';
    return null;
}

// Minimax scoring
const scores = { 'O': 10, 'X': -10, 'Draw': 0 };

function minimax(board, depth, isMaximizing) {
    let result = checkWinner(board);
    if (result !== null) return scores[result];

    if (isMaximizing) {
        let bestScore = -Infinity;
        for (let i = 0; i < 9; i++) {
            if (board[i] === null) {
                board[i] = 'O';
                let score = minimax(board, depth + 1, false);
                board[i] = null;
                bestScore = Math.max(score, bestScore);
            }
        }
        return bestScore;
    } else {
        let bestScore = Infinity;
        for (let i = 0; i < 9; i++) {
            if (board[i] === null) {
                board[i] = 'X';
                let score = minimax(board, depth + 1, true);
                board[i] = null;
                bestScore = Math.min(score, bestScore);
            }
        }
        return bestScore;
    }
}

function getBestMove(board) {
    let bestScore = -Infinity;
    let move = -1;
    for (let i = 0; i < 9; i++) {
        if (board[i] === null) {
            board[i] = 'O';
            let score = minimax(board, 0, false);
            board[i] = null;
            if (score > bestScore) {
                bestScore = score;
                move = i;
            }
        }
    }
    return move;
}

function formatBoardPremium(board) {
    let display = "🏆 *TIC TAC TOE ELITE* 🏆\n";
    display += "━━━━━━━━━━━━━\n\n";

    const numEmojis = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"];

    for (let i = 0; i < 9; i++) {
        let val = "";
        if (board[i] === 'X') val = "❌";
        else if (board[i] === 'O') val = "⭕";
        else val = numEmojis[i];

        display += `   ${val}   `;
        if ((i + 1) % 3 !== 0) display += "|";
        if ((i + 1) % 3 === 0 && i < 8) {
            display += "\n  ───+───+───\n";
        }
    }

    display += "\n\n━━━━━━━━━━━━━\n";
    display += "👤 *Human:* ❌  |  🤖 *Bot:* ⭕\n\n";
    display += "👉 *Your Turn! Send a number (1-9)*";
    return display;
}

// --- WhatsApp Initialization ---
async function initBot() {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const { version } = await fetchLatestBaileysVersion();

    sock = makeWASocket({
        auth: state, version,
        printQRInTerminal: false,
        logger: P({ level: "silent" }),
        browser: ["TicTacToe Bot", "Desktop", "1.0.0"]
    });

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) { currentQR = await qrcode.toDataURL(qr); startWebServer(); }
        if (connection === "close") {
            isConnected = false;
            if ((lastDisconnect?.error)?.output?.statusCode !== DisconnectReason.loggedOut) setTimeout(initBot, 5000);
        } else if (connection === "open") {
            isConnected = true; currentQR = "";
            console.log("✅ Tic Tac Toe Bot Connected!");
            await sock.sendMessage(STARTUP_JID, { text: "🎮 *Tic Tac Toe AI Bot Started*\nType */start* to play!" }).catch(e => console.error(e.message));
        }
    });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("messages.upsert", async (m) => {
        const msg = m.messages[0];
        if (!msg.message || msg.key.fromMe) return;
        const jid = msg.key.remoteJid;
        const text = (msg.message.conversation || msg.message.extendedTextMessage?.text || "").toLowerCase().trim();

        // 1. Command: /start
        if (text === "/start") {
            games[jid] = { board: Array(9).fill(null), isGameOver: false };
            let boardStr = formatBoardPremium(games[jid].board);
            await sock.sendMessage(jid, { text: `Game Started!\nUser: *X*\nBot: *O*\n\n${boardStr}` });
            return;
        }

        // 2. Command: !end
        if (text === "!end") {
            delete games[jid];
            await sock.sendMessage(jid, { text: "Game ended. Type */start* to play again." });
            return;
        }

        // 3. Move (just number 1-9)
        if (/^[1-9]$/.test(text)) {
            if (!games[jid] || games[jid].isGameOver) return;

            const move = parseInt(text) - 1;
            if (games[jid].board[move] !== null) {
                await sock.sendMessage(jid, { text: "⚠️ *Position already taken!* Please pick an empty one." });
                return;
            }

            // User Turn
            games[jid].board[move] = 'X';
            let winner = checkWinner(games[jid].board);

            if (!winner) {
                // Bot Turn (Minimax)
                const botMove = getBestMove(games[jid].board);
                if (botMove !== -1) {
                    games[jid].board[botMove] = 'O';
                    winner = checkWinner(games[jid].board);
                }
            }

            const boardStr = formatBoardPremium(games[jid].board);
            if (winner) {
                games[jid].isGameOver = true;
                const result = winner === 'Draw' ? "🤝 *It's a Draw!*" : (winner === 'X' ? "🏆 *Congratulations! You Won!*" : "🤖 *Bot Won! Try again.*");
                await sock.sendMessage(jid, { text: `${boardStr}\n\n🏆 *MATCH OVER* 🏆\n*Result:* ${result}\n\nType */start* to play again!` });
            } else {
                await sock.sendMessage(jid, { text: `${boardStr}` });
            }
        }
    });
}

initBot().catch(console.error);
