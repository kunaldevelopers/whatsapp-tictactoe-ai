const fs = require('fs');
const path = require('path');

const MSG_FILE = path.join(__dirname, 'msg.json');
const IGNORED_GROUPS = [
    "120363424038070735@g.us",
    "120363426213426851@g.us",
    "120363418508928915@g.us",
    "120363421569061825@g.us",
    "120363422907502728@g.us"
];

// In-Memory Trackers
const lastPromoKeys = {}; // { jid: messageKey }
const lastMsgIndex = {}; // { jid: index }

const delay = ms => new Promise(res => setTimeout(res, ms));

function logToFile(data) {
    const timestamp = new Date().toLocaleString();
    const logEntry = `[${timestamp}] 📢 SCHEDULER: ${data}\n`;
    console.log(logEntry.trim());
    const logPath = path.join(__dirname, '../log.txt');
    try { fs.appendFileSync(logPath, logEntry); } catch(e) {}
}

/**
 * Load messages from msg.json with safety
 */
function loadMessages() {
    try {
        if (!fs.existsSync(MSG_FILE)) return [];
        const data = JSON.parse(fs.readFileSync(MSG_FILE, 'utf-8'));
        return data.messages || [];
    } catch (error) {
        logToFile(`❌ Error loading msg.json: ${error.message}`);
        return [];
    }
}

/**
 * Start the engagement loop for all groups
 */
async function startEngagementScheduler(sock) {
    logToFile("🚀 Initializing Group Engagement Scheduler...");
    
    // Initial fetch of all groups the bot is in
    try {
        const groups = await sock.groupFetchAllParticipating();
        const groupIds = Object.keys(groups);
        
        logToFile(`Found ${groupIds.length} groups to monitor.`);

        // --- Post-Startup Test Engagement (Phase 10) ---
        const TEST_GROUP = "120363406973771607@g.us";
        if (groupIds.includes(TEST_GROUP)) {
            logToFile(`🎯 Sending IMMEDIATE test promo to testing group: [${TEST_GROUP}]`);
            sendEngagementMessage(sock, TEST_GROUP).catch(e => {
                logToFile(`❌ Startup test promo failed: ${e.message}`);
            });
        }
        
        for (const jid of groupIds) {
            if (IGNORED_GROUPS.includes(jid)) continue;
            scheduleNextPromo(sock, jid);
        }
    } catch (error) {
        logToFile(`❌ Error fetching groups: ${error.message}`);
    }
}

/**
 * Recursive function to handle random intervals
 */
function scheduleNextPromo(sock, jid) {
    // Random interval between 60 to 120 minutes
    const minutes = Math.floor(Math.random() * (120 - 60 + 1)) + 60;
    const ms = minutes * 60 * 1000;
    
    logToFile(`Next promo for [${jid}] in ${minutes} minutes.`);
    
    setTimeout(async () => {
        try {
            await sendEngagementMessage(sock, jid);
        } catch (error) {
            logToFile(`❌ Error sending promo to [${jid}]: ${error.message}`);
        }
        // Always schedule the next one
        scheduleNextPromo(sock, jid);
    }, ms);
}

/**
 * Logic to send a challenge to a random user
 */
async function sendEngagementMessage(sock, jid) {
    const messages = loadMessages();
    if (messages.length === 0) {
        // Fallback message if JSON is broken
        messages.push({ text: "Aaja dum hai toh ek match ho jaye 😈\n\n(Reply \"ok\" to start match) | (AI Generated)", emoji: "🤬" });
    }

    // 1. Cleanup Old Promo
    if (lastPromoKeys[jid]) {
        try {
            await sock.sendMessage(jid, { delete: lastPromoKeys[jid] });
        } catch (e) {
            // Ignore delete failures (e.g. not admin, or message too old)
        }
    }

    // 2. Fetch Group Metadata & Pick Random Participant
    const metadata = await sock.groupMetadata(jid);
    const participants = metadata.participants
        .map(p => p.id)
        .filter(id => id !== sock.user.id); // Exclude bot

    if (participants.length === 0) return;
    const randomUser = participants[Math.floor(Math.random() * participants.length)];

    // 3. Pick Random Message (Avoid consecutive duplicate in same group)
    let idx = Math.floor(Math.random() * messages.length);
    if (lastMsgIndex[jid] === idx && messages.length > 1) {
        idx = (idx + 1) % messages.length;
    }
    lastMsgIndex[jid] = idx;
    const msgObj = messages[idx];

    // 4. Construct Final Text with Mention
    // Using @mention logic
    const mentionText = `@${randomUser.split('@')[0]}`;
    const finalText = `${mentionText} ${msgObj.text} ${msgObj.emoji || ""}`;

    // 5. Send Message
    const sent = await sock.sendMessage(jid, { 
        text: finalText, 
        mentions: [randomUser] 
    });
    
    // 6. Store key for next cleanup
    lastPromoKeys[jid] = sent.key;
    logToFile(`✅ Promo sent to [${jid}] -> Mentioned: [${randomUser}]`);
}

module.exports = {
    startEngagementScheduler,
    lastPromoKeys
};
