# ⚡ NORA X MD

<div align="center">

<img src="https://files.catbox.moe/6vit0z.png" width="100%" alt="NORA X MD Banner" />

### ɴᴏʀᴀ x ᴍᴅ
**NEXT-GENERATION MULTI-DEVICE WHATSAPP AUTOMATION**

*Fast. Modular. Powerful. Built for performance.*

[![Get Session](https://img.shields.io/badge/GET_SESSION_ID-00E5FF?style=for-the-badge&logo=whatsapp&logoColor=black)](https://nora-pairing-site.onrender.com/)
[![Fork](https://img.shields.io/badge/FORK_REPOSITORY-FF1744?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Madhavgkmd/Nora-x-md/fork)
[![Stars](https://img.shields.io/github/stars/Madhavgkmd/Nora-x-md?style=for-the-badge&logo=github&color=FFD700)](https://github.com/Madhavgkmd/Nora-x-md/stargazers)

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Baileys](https://img.shields.io/badge/Baileys-Multi--Device-00D4FF?style=flat-square)](https://github.com/WhiskeySockets/Baileys)
[![MongoDB](https://img.shields.io/badge/Database-MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)

**Developed with precision. Designed for automation.**

</div>

---

## ◈ NAVIGATION

- [01 — Introduction](#-01--introduction)
- [02 — Why NORA](#-02--why-nora-x-md)
- [03 — Getting Started](#-03--getting-started)
- [04 — Session Generation](#-04--session-id-generation)
- [05 — Command Center](#-05--command-center)
- [06 — Installation](#-06--installation)
- [07 — Deployment](#-07--deployment)
- [08 — Configuration](#-08--configuration)
- [09 — Security](#-09--security--privacy)
- [10 — Troubleshooting](#-10--troubleshooting)
- [11 — Contribution](#-11--contribution)
- [12 — Credits & Copyright](#-12--credits--copyright)

---

## ◈ 01 — INTRODUCTION

**NORA X MD** is a feature-rich, lightweight and modular WhatsApp automation project powered by Node.js and Baileys.

Designed with performance, flexibility and simplicity in mind, NORA combines an extensible plugin architecture with persistent authentication and interactive command handling.

Whether you're hosting on a VPS, Pterodactyl panel, Render or a local machine, NORA provides a flexible foundation for your WhatsApp automation experience.

> One system. Multiple possibilities. Unlimited customization.

---

## ◈ 02 — WHY NORA X MD?

Built to deliver a smooth and customizable experience.

| FEATURE | DESCRIPTION |
|:---|:---|
| ⚡ Dynamic Plugin Engine | Automatically loads supported command plugins. |
| 🔐 Multi-Device Support | Connect through WhatsApp's linked-device system. |
| ☁️ MongoDB Integration | Persistent session storage and synchronization. |
| 🧩 Modular Architecture | Add or update commands independently. |
| 🎯 Interactive Menus | Convenient reply-based command interactions. |
| 📦 Media Processing | Support for media and file operations. |
| 🧠 Resource Conscious | Designed with efficient resource usage in mind. |
| 🌐 Flexible Hosting | Supports compatible Node.js hosting environments. |

### TECHNOLOGY STACK

- **Runtime:** Node.js 20+
- **WhatsApp Engine:** Baileys
- **Database:** MongoDB
- **Language:** JavaScript
- **Media Processing:** FFmpeg
- **Architecture:** Modular Plugin System

---

## ◈ 03 — GETTING STARTED

New to NORA? Follow these three steps.

<div align="center">

| STEP | ACTION | RESULT |
|:---:|:---|:---|
| 01 | Generate Session ID | Obtain your authentication session |
| 02 | Fork Repository | Create your own repository copy |
| 03 | Deploy NORA | Start your WhatsApp bot |

</div>

### QUICK ACCESS

<div align="center">

[![Pairing Portal](https://img.shields.io/badge/OPEN_PAIRING_PORTAL-00E5FF?style=for-the-badge&logo=whatsapp&logoColor=black)](https://nora-pairing-site.onrender.com/)

[![GitHub Repository](https://img.shields.io/badge/OPEN_GITHUB_REPOSITORY-181717?style=for-the-badge&logo=github)](https://github.com/Madhavgkmd/Nora-x-md)

</div>

---

## ◈ 04 — SESSION ID GENERATION

A Session ID allows NORA to authenticate through your linked WhatsApp device.

### STEP-BY-STEP GUIDE

**01 — Open the Pairing Portal**

Visit the official NORA pairing website.

https://nora-pairing-site.onrender.com/

**02 — Enter Your WhatsApp Number**

Enter your complete phone number with country code.

Example: `919876543210`

**03 — Generate Pairing Code**

Wait for the pairing code to appear.

**04 — Link Your Device**

Open WhatsApp:

`Settings → Linked Devices → Link a Device → Link with Phone Number`

Enter the pairing code displayed on the portal.

**05 — Obtain Your Session ID**

After successful pairing, obtain your generated NORA Session ID.

**06 — Configure Your Hosting**

Add the session ID to the `SESSION_ID` environment variable.

> [!CAUTION]
> Your Session ID is a sensitive authentication credential. Never share it, publish it, upload it to GitHub or expose it in screenshots. Anyone possessing it may be able to access your linked WhatsApp session.

---

## ◈ 05 — COMMAND CENTER

Explore the available NORA command modules.

**Prefix:** `.`

### ◇ DOWNLOADERS

| COMMAND | ALIASES | DESCRIPTION |
|:---|:---|:---|
| `.yt <url>` | ytv, ytdl, ytmp4 | YouTube video and audio downloads |
| `.play <song/url>` | song, music, sp, yta | Search and download audio |
| `.ig <url>` | insta, reel, igdl | Instagram media downloader |
| `.fb <url>` | facebook, fbdl | Facebook video downloader |
| `.pinterest <url>` | pin, pindl | Pinterest media downloader |

### ◇ SMART TOOLS

| COMMAND | ALIASES | DESCRIPTION |
|:---|:---|:---|
| `.sticker` | s, st, stiker | Create stickers from supported media |
| `.vv` | viewonce, rvo, reveal | View-once media utility; respect the sender's privacy and consent |
| `.url` | tourl, upload | Generate direct media URLs |
| `.qr <text/reply>` | qrcode, qrscan | Generate or decode QR codes |
| `.ss <url>` | fullss, screenshot | Website screenshot utility |
| `.tinyurl <url>` | tiny, short | Shorten URLs |
| `.translate <lang> <text>` | tr, trt | Translate text and replies |
| `.getpp <number/@tag>` | pp, dp | Retrieve available profile pictures |

### ◇ AI & UTILITIES

| COMMAND | ALIASES | DESCRIPTION |
|:---|:---|:---|
| `.removebg` | rbg, rembg, nobg | Remove image backgrounds |
| `.upscale` | hd, remini, enhance | Enhance image resolution |
| `.weather <city> [days]` | wtr, forecast | Weather information and forecasts |

> **Note:** Command availability depends on the plugins installed and enabled in your NORA instance. Some commands may require external API services.

---

## ◈ 06 — INSTALLATION

### REQUIREMENTS

| DEPENDENCY | VERSION |
|:---|:---|
| Node.js | 20 or newer |
| Git | Latest |
| MongoDB | Atlas or self-hosted |
| FFmpeg | Latest |

### STEP 01 — CLONE REPOSITORY

```bash
git clone https://github.com/Madhavgkmd/Nora-x-md.git
```

### STEP 02 — ENTER PROJECT DIRECTORY

```bash
cd Nora-x-md
```

### STEP 03 — INSTALL DEPENDENCIES

```bash
npm install
```

### STEP 04 — CONFIGURE ENVIRONMENT

Set the required environment variables according to your project's configuration.

### STEP 05 — START NORA

Use the start command defined in your `package.json`.

For example, if your entry point is `index.js`:

```bash
node index.js
```

**Congratulations! NORA X MD is ready to initialize.**

---

## ◈ 07 — DEPLOYMENT

NORA is designed for compatible Node.js hosting environments.

| PLATFORM | USE CASE |
|:---|:---|
| Pterodactyl | Game/server hosting panels |
| VPS | Full server control |
| Render | Cloud application hosting |
| Windows PC | Local development and testing |

### USEFUL RESOURCES

- [Node.js Official Website](https://nodejs.org/)
- [MongoDB Atlas](https://www.mongodb.com/products/platform/atlas-database)
- [Render Documentation](https://render.com/docs)
- [GitHub Documentation](https://docs.github.com/)
- [Baileys Repository](https://github.com/WhiskeySockets/Baileys)

> Hosting availability, persistent storage and background execution depend on the selected provider and its plan.

---

## ◈ 08 — CONFIGURATION

NORA uses environment variables to configure authentication, database connectivity and runtime settings.

| VARIABLE | PURPOSE |
|:---|:---|
| `SESSION_ID` | WhatsApp authentication session |
| `MONGODB_URI` | MongoDB connection string |
| `PREFIX` | Command prefix |
| `OWNER_NUMBER` | Bot owner's WhatsApp number |
| `BOT_NAME` | Bot display name |

**Important:** The names above are documentation examples. Match them with the actual variables supported by your current source code.

Never commit credentials or private configuration files to a public repository.

---

## ◈ 09 — SECURITY & PRIVACY

Security matters.

- Never publish your WhatsApp Session ID.
- Keep MongoDB credentials private.
- Never commit `.env` files containing secrets.
- Do not expose private API keys.
- Use trusted hosting providers.
- Keep dependencies updated.
- Respect WhatsApp users' privacy and consent.

**NORA X MD is an independent community project and is not affiliated with or endorsed by WhatsApp or Meta.**

---

## ◈ 10 — TROUBLESHOOTING

| PROBLEM | POSSIBLE SOLUTION |
|:---|:---|
| Bot not connecting | Verify Session ID and network connectivity. |
| MongoDB connection failed | Check database URI and access permissions. |
| Plugin not loading | Check file extension, syntax and plugin structure. |
| FFmpeg error | Verify FFmpeg installation and executable path. |
| Command not responding | Check command prefix and plugin availability. |
| Bot disconnecting | Check hosting stability and authentication state. |

Still having trouble?

[Open a GitHub Issue](https://github.com/Madhavgkmd/Nora-x-md/issues)

---

## ◈ 11 — CONTRIBUTION

NORA is built around modularity and community-driven improvements.

Want to improve the project?

1. Fork this repository.
2. Create a new feature branch.
3. Make your changes.
4. Test your implementation.
5. Submit a Pull Request.

All meaningful improvements, bug fixes and optimizations are welcome.

Please keep contributions clean, documented and compatible with the project's existing architecture.

---

## ◈ 12 — CREDITS & COPYRIGHT

<div align="center">

### ⚡ NORA X MD

**CREATED & MAINTAINED BY MADHAV**

[![GitHub](https://img.shields.io/badge/GitHub-Madhavgkmd-181717?style=for-the-badge&logo=github)](https://github.com/Madhavgkmd)

*Built with creativity, dedication and code.*

---

**SPECIAL THANKS**

- Baileys — WhatsApp Web API library
- Node.js — JavaScript runtime
- MongoDB — Database platform
- Open-source developers and contributors

---

### © 2026 NORA X MD

Copyright © 2026 Madhav. All rights reserved, subject to the applicable open-source license.

Licensed under the **MIT License**.

See the [LICENSE](LICENSE) file for details.

**NORA X MD — BEYOND AUTOMATION.**

</div>

---

<div align="center">

[![Star Repository](https://img.shields.io/badge/⭐_STAR_THIS_REPOSITORY-FFD700?style=for-the-badge)](https://github.com/Madhavgkmd/Nora-x-md)

**If you like NORA, consider giving the repository a star!**

*Made with ⚡ by Madhav*

</div>