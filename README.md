# 🎮 WhatsApp Tic Tac Toe AI Bot

[![Node.js Version](https://img.shields.io/badge/node.js-%3E%3D16.0.0-green)](https://nodejs.org/)
[![Database](https://img.shields.io/badge/database-MongoDB-blue)](https://www.mongodb.com/)
[![License](https://img.shields.io/badge/license-MIT-purple)](https://opensource.org/licenses/MIT)

A premium, feature-rich **WhatsApp Tic Tac Toe AI Bot** built with **Node.js** and **Baileys (WhiskeySockets)**. This bot uses the **Minimax Algorithm** to provide an unbeatable gameplay experience, integrated with **MongoDB Atlas** for persistent user data and stats tracking.

---

## 🚀 Key Features

- **🧠 Unbeatable AI**: Implements the Minimax algorithm for smart, strategic moves.
- **📊 Stats Tracking**: Automatically saves wins, losses, and draws to MongoDB.
- **🎨 Premium UI/UX**: clean and professional message formatting for an elite experience.
- **🔗 Stable Connection**: Powered by Baileys for a fast and reliable WhatsApp connection.
- **🛠️ Easy Setup**: Configured with `.env` for secure and fast deployment.
- **📱 QR Code Pairing**: Scan and play instantly via a local web server.

---

## 🛠️ Tech Stack

- **Runtime**: [Node.js](https://nodejs.org/)
- **WhatsApp Library**: [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys)
- **Database**: [MongoDB Atlas](https://www.mongodb.com/atlas/database)
- **Framework**: [Express.js](https://expressjs.com/) (for QR code hosting)
- **State Management**: [Mongoose](https://mongoosejs.com/)

---

## ⚙️ Installation & Setup

1. **Clone the Repository**:
   ```bash
   git clone https://github.com/your-username/whatsapp-tictactoe-ai.git
   cd whatsapp-tictactoe-ai
   ```

2. **Install Dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   Create a `.env` file in the root directory and add your credentials:
   ```env
   MONGODB_URI=your_mongodb_connection_string
   PORT=3001
   STARTUP_JID=your_phone_number@s.whatsapp.net
   ```

4. **Start the Bot**:
   ```bash
   npm start
   ```

5. **Scan QR Code**:
   Open `http://localhost:3001` in your browser and scan the QR code with your WhatsApp.

---

## 🎮 How to Play

- Type `/start` to begin a new game.
- The bot will send a 3x3 grid with numbers (1-9).
- Send the number corresponding to the position you want to mark.
- The bot will respond with its move instantly.
- Type `!end` to cancel the current session.

---

## 🛡️ Security Note

This project uses a dedicated `.env` file to manage sensitive information like database URIs. **Never commit your `.env` or session folders (`auth_*`) to any public repository.**

---

## 🤝 Contributing

Contributions are welcome! Feel free to open an issue or submit a pull request if you have ideas for new features or improvements.

## 📄 License

This project is licensed under the [MIT License](LICENSE).

---

**Developed with ❤️ by [Kunal Kumar Pandit](https://github.com/your-username)**
