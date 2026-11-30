const { spawn } = require('child_process');
const path = require('path');

const ENTRY = path.join(__dirname, 'index.js');

function startBot() {
    const child = spawn(process.execPath, [ENTRY], {
        stdio: 'inherit',
        env: process.env
    });

    child.on('exit', (code, signal) => {
        // Exit code 42 = clean restart requested by .update nora / .restart
        if (code === 42) {
            console.log('\n[NORA-LAUNCHER] 🔄 Update applied! Respawning Nora x MD...\n');
            return setTimeout(startBot, 1000);
        }

        // Unexpected crash -> auto-restart after 3s (keeps Render/Railway container alive)
        if (code !== 0) {
            console.log(`\n[NORA-LAUNCHER] ⚠️ Bot exited (${code || signal}). Restarting in 3s...\n`);
            return setTimeout(startBot, 3000);
        }

        console.log('[NORA-LAUNCHER] 🛑 Bot stopped cleanly.');
    });
}

startBot();