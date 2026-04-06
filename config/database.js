require('dotenv').config();
const mongoose = require('mongoose');
const dns = require('dns');

// Fix for Node.js querySrv ECONNREFUSED (Bypass ISP dns blocks by forcing Google DNS)
try {
    dns.setServers(['8.8.8.8', '8.8.4.4']);
} catch(e) {}

const MONGODB_URI = process.env.MONGODB_URI;

const connectDB = async () => {
    try {
        await mongoose.connect(MONGODB_URI, { 
            serverSelectionTimeoutMS: 5000,
            family: 4 // Force IPv4
        });
        console.log("✅ MongoDB Atlas Connected Successfully.");
    } catch (err) {
        console.error("❌ MongoDB Connection Error: ", err);
        console.log("\n==================================");
        console.log("⚠️ MONGODB CONNECTION TIPS:");
        console.log("1. IP Whitelist: Go to MongoDB Atlas -> Network Access -> Ensure '0.0.0.0/0' is added.");
        console.log("2. DNS Block (querySrv ECONNREFUSED): Your ISP/WiFi might be blocking SRV records. Try changing your PC's DNS to 8.8.8.8 or use a different internet connection/VPN.");
        console.log("==================================\n");
        process.exit(1);
    }
};

const UserSchema = new mongoose.Schema({
    playerJid: { type: String, required: true, unique: true },
    selectedTheme: { type: String, default: 'classic' },
    selectedLevel: { type: String, default: 'pro' },
    gameCount: { type: Number, default: 0 }
}, { timestamps: true });

const ScoreSchema = new mongoose.Schema({
    playerJid: { type: String, required: true, unique: true },
    wins: { type: Number, default: 0 },
    losses: { type: Number, default: 0 },
    draws: { type: Number, default: 0 },
    totalGames: { type: Number, default: 0 }
}, { timestamps: true });

const User = mongoose.model('User', UserSchema);
const Score = mongoose.model('Score', ScoreSchema);

module.exports = {
    connectDB,
    User,
    Score
};
