const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');
const qrcode = require('qrcode');
const path = require('path');
const { connectDB } = require('./config/database');
const { handleMessage } = require('./bot/handlers');
const { startEngagementScheduler } = require('./bot/scheduler');

let schedulerStarted = false;

// --- Config ---
const PORT = process.env.PORT || 3001;
const AUTH_DIR = path.join(__dirname, 'auth_tic_tac_toe');
const games = {}; // Global games tracker: games[groupId][playerJid]

// --- State ---
let sock = null;
let currentQR = "";
let isConnected = false;

// --- Web Server Setup ---
const app = express();
app.get('/', (req, res) => {
    if (isConnected) {
        res.send(`<h1 style="color: green; text-align: center;">✅ Elite Tic Tac Toe Bot is LIVE!</h1>`);
    } else if (currentQR) {
        res.send(`<div style="text-align: center;"><img src="${currentQR}" /><p>Scan QR to Start Bot</p></div>`);
    } else {
        res.send(`<h1 style="text-align: center;">⏳ Initializing WhatsApp...</h1>`);
    }
});

let serverStarted = false;
function startWebServer() {
    if (!serverStarted) {
        app.listen(PORT, () => console.log(`🔗 Web Panel LIVE: http://localhost:${PORT}`));
        serverStarted = true;
    }
}

// --- Bot Init ---
async function startBot() {
    await connectDB(); // Ensure MongoDB Atlas is connected

    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const { version } = await fetchLatestBaileysVersion();

    sock = makeWASocket({
        auth: state,
        version,
        printQRInTerminal: false,
        logger: pino({ level: 'silent' }),
        browser: ["Elite Tic Tac Toe", "Desktop", "2.0.0"],
        markOnlineOnConnect: true // Show online
    });

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;
        
        if (qr) {
            currentQR = await qrcode.toDataURL(qr);
            startWebServer();
        }

        if (connection === 'open') {
            isConnected = true;
            currentQR = "";
            console.log("✅ WhatsApp Baileys Connected Successfully!");
            
            // Start the Dynamic Scheduler (Phase 8.2)
            if (!schedulerStarted) {
                startEngagementScheduler(sock);
                schedulerStarted = true;
            }
        }

        if (connection === 'close') {
            isConnected = false;
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            if (statusCode !== DisconnectReason.loggedOut) {
                console.log("⚠️ Connection closed. Reconnecting...");
                setTimeout(startBot, 5000);
            } else {
                console.log("❌ Logged out from WhatsApp. Please delete auth folder and restart.");
            }
        }
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async (m) => {
        const msg = m.messages[0];
        try {
            await handleMessage(sock, msg, games);
        } catch (error) {
            console.error("❌ Message Handle Error:", error);
        }
    });
}

startBot();
