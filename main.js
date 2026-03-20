const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { safeSend, debounce } = require('./ipc-utils');

// ─── Global Crash Handlers (error-handling-patterns skill) ───
process.on('uncaughtException', (err) => {
    console.error('[MAIN] Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
    console.error('[MAIN] Unhandled Rejection:', reason);
});

// ─── Performance: command-line flags for low-end hardware ────
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

// ─── Configuration ───────────────────────────────────────────
const CONFIG_PATH = path.join(app.getPath('userData'), 'overlay-config.json');

const DEFAULT_CONFIG = {
    overlayVisible: true,
    gifs: {
        cora: { visible: true, size: 150, opacity: 1.0, anchor: 'bottom-right', offsetX: 20, offsetY: 20, hue: 0, blur: 0 },
        'sad-anime': { visible: true, size: 150, opacity: 1.0, anchor: 'bottom-right', offsetX: 20, offsetY: 190, hue: 0, blur: 0 },
    },
    clock: {
        enabled: false, size: 20, anchor: 'top-right', offsetX: 20, offsetY: 20,
        font: "'Press Start 2P', cursive", color: "#ffffff",
        format24: false, showSeconds: true
    },
    pet: {
        enabled: false,
        speed: 1.2,
        scale: 1.0,
        theme: 'default',
        restTime: 4,
        species: 'blob',
        primaryColor: '#5b4cc4',
        secondaryColor: '#fd79a8',
        audioReactive: false,
        audioSensitivity: 50,
        audioSmoothing: 80
    },
    particles: { enabled: false, count: 50, speed: 1.0, color: '#00f3ff' },
    drawing: { color: '#00f3ff', size: 5 }
};

function loadConfig() {
    try {
        if (fs.existsSync(CONFIG_PATH)) {
            const saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
            // Deep merge: ensure all default keys exist even if saved config is from an older version
            const merged = { ...DEFAULT_CONFIG, ...saved };
            // Merge nested objects (shallow merge for each section)
            for (const key of Object.keys(DEFAULT_CONFIG)) {
                if (DEFAULT_CONFIG[key] && typeof DEFAULT_CONFIG[key] === 'object' && !Array.isArray(DEFAULT_CONFIG[key])) {
                    merged[key] = { ...DEFAULT_CONFIG[key], ...(saved[key] || {}) };
                }
            }
            return merged;
        }
    } catch (e) {
        console.error('Failed to load config:', e);
    }
    return { ...DEFAULT_CONFIG };
}

function saveConfig(cfg) {
    try {
        fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
    } catch (e) {
        console.error('Failed to save config:', e);
    }
}
const debouncedSave = debounce((cfg) => saveConfig(cfg), 500);

// ─── State ───────────────────────────────────────────────────
let overlayWindow = null;
let settingsWindow = null;
let tray = null;
let config = loadConfig();

// ─── Overlay Window ──────────────────────────────────────────
function createOverlayWindow() {
    const primaryDisplay = screen.getPrimaryDisplay();
    // Use display.bounds (not workAreaSize) to cover the ENTIRE screen including taskbar
    const { x, y, width, height } = primaryDisplay.bounds;

    overlayWindow = new BrowserWindow({
        x: x,
        y: y,
        width: width,
        height: height,
        transparent: true,
        frame: false,
        // Windows-specific: remove the invisible thick frame border that causes visible edges
        thickFrame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        focusable: false,
        // Allow window to match full screen size without OS clamping
        enableLargerThanScreen: true,
        show: false, // Show after bounds are set
        // Performance: disable throttling for background/hidden
        backgroundThrottling: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false,
            webviewTag: true,
        },
    });

    // Force exact bounds to cover entire display (including taskbar, no gaps)
    overlayWindow.setBounds({ x: x, y: y, width: width, height: height });

    // Maximum z-order — above everything including taskbar and Task View
    overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);

    // Prevent the window from disappearing in Task View (Win+Tab) or when switching virtual desktops
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

    // Click-through: all mouse events pass to windows below
    overlayWindow.setIgnoreMouseEvents(true);

    // No menu bar
    overlayWindow.setMenu(null);

    // Show after everything is configured
    overlayWindow.show();

    overlayWindow.loadFile('overlay.html');

    // Send config once loaded
    overlayWindow.webContents.on('did-finish-load', () => {
        safeSend(overlayWindow, 'update-overlay', config);

        if (config.particles) safeSend(overlayWindow, 'update-particles', config.particles);
        if (config.drawing) safeSend(overlayWindow, 'update-drawing', config.drawing);
        startCursorTracking();

        // Welcome toast on startup
        setTimeout(() => {
            safeSend(overlayWindow, 'show-toast', {
                icon: '🎮', title: 'Overlay Active',
                message: 'Your screen overlay is running! Ctrl+Shift+S for settings.',
                type: 'success', duration: 5000
            });
        }, 1500);
    });

    overlayWindow.on('closed', () => {
        stopCursorTracking();
        overlayWindow = null;
    });
}

// ─── Settings Window ─────────────────────────────────────────
function createSettingsWindow() {
    if (settingsWindow) {
        settingsWindow.focus();
        return;
    }

    settingsWindow = new BrowserWindow({
        width: 680,
        height: 700,
        minWidth: 580,
        minHeight: 500,
        resizable: true,
        autoHideMenuBar: true,
        title: 'Screen Overlay — Settings',
        icon: path.join(__dirname, 'assets', 'tray-icon.png'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });

    settingsWindow.loadFile('settings.html');
    settingsWindow.setMenu(null);

    settingsWindow.on('closed', () => {
        settingsWindow = null;
    });
}

// ─── System Tray ─────────────────────────────────────────────
function createTray() {
    // Create a simple 16x16 tray icon programmatically
    const iconSize = 16;
    const icon = nativeImage.createFromBuffer(
        createTrayIconBuffer(iconSize),
        { width: iconSize, height: iconSize }
    );

    tray = new Tray(icon);
    tray.setToolTip('Screen Overlay');

    const contextMenu = Menu.buildFromTemplate([
        {
            label: config.overlayVisible ? '✓ Overlay Visible' : '✗ Overlay Hidden',
            click: () => {
                config.overlayVisible = !config.overlayVisible;
                saveConfig(config);
                if (overlayWindow) {
                    if (config.overlayVisible) {
                        overlayWindow.show();
                    } else {
                        overlayWindow.hide();
                    }
                }
                createTray(); // Rebuild menu to update label
            },
        },
        { type: 'separator' },
        {
            label: 'Settings',
            click: () => createSettingsWindow(),
        },
        { type: 'separator' },
        {
            label: 'Quit',
            click: () => {
                app.quit();
            },
        },
    ]);

    tray.setContextMenu(contextMenu);

    tray.on('double-click', () => {
        createSettingsWindow();
    });
}

// Create a simple colored square icon buffer (RGBA)
function createTrayIconBuffer(size) {
    const buffer = Buffer.alloc(size * size * 4);
    for (let i = 0; i < size * size; i++) {
        const x = i % size;
        const y = Math.floor(i / size);
        // Create a rounded-ish cyan square with transparency
        const inBorder = x === 0 || x === size - 1 || y === 0 || y === size - 1;
        const isCorner = (x < 2 && y < 2) || (x > size - 3 && y < 2) || (x < 2 && y > size - 3) || (x > size - 3 && y > size - 3);

        if (isCorner) {
            buffer[i * 4] = 0;       // R
            buffer[i * 4 + 1] = 0;   // G
            buffer[i * 4 + 2] = 0;   // B
            buffer[i * 4 + 3] = 0;   // A (transparent)
        } else if (inBorder) {
            buffer[i * 4] = 0;
            buffer[i * 4 + 1] = 200;
            buffer[i * 4 + 2] = 255;
            buffer[i * 4 + 3] = 255;
        } else {
            buffer[i * 4] = 0;
            buffer[i * 4 + 1] = 150;
            buffer[i * 4 + 2] = 220;
            buffer[i * 4 + 3] = 200;
        }
    }
    return buffer;
}

// ─── IPC Handlers ────────────────────────────────────────────
ipcMain.handle('get-config', () => {
    return config;
});

ipcMain.handle('save-config', (event, newConfig) => {
    config = newConfig;
    saveConfig(config);
    safeSend(overlayWindow, 'update-overlay', config);
    return true;
});

ipcMain.on('toggle-overlay', (event, visible) => {
    config.overlayVisible = visible;
    saveConfig(config);
    if (overlayWindow) {
        if (visible) {
            overlayWindow.show();
        } else {
            overlayWindow.hide();
        }
    }
    createTray(); // Update tray label
});

ipcMain.on('update-gif-visibility', (event, { gifId, visible }) => {
    if (config.gifs[gifId]) {
        config.gifs[gifId].visible = visible;
        saveConfig(config);
        safeSend(overlayWindow, 'update-overlay', config);
    }
});

ipcMain.on('update-gif-size', (event, { gifId, size }) => {
    if (config.gifs[gifId]) {
        config.gifs[gifId].size = size;
        debouncedSave(config);
        safeSend(overlayWindow, 'update-overlay', config);
    }
});

ipcMain.on('update-gif-opacity', (event, { gifId, opacity }) => {
    if (config.gifs[gifId]) {
        config.gifs[gifId].opacity = opacity;
        debouncedSave(config);
        safeSend(overlayWindow, 'update-overlay', config);
    }
});

ipcMain.on('update-gif-hue', (event, { gifId, hue }) => {
    if (config.gifs[gifId]) {
        config.gifs[gifId].hue = hue;
        debouncedSave(config);
        safeSend(overlayWindow, 'update-overlay', config);
    }
});

ipcMain.on('update-gif-blur', (event, { gifId, blur }) => {
    if (config.gifs[gifId]) {
        config.gifs[gifId].blur = blur;
        debouncedSave(config);
        safeSend(overlayWindow, 'update-overlay', config);
    }
});

ipcMain.on('update-gif-position', (event, { gifId, anchor, offsetX, offsetY }) => {
    if (config.gifs[gifId]) {
        if (anchor !== undefined) config.gifs[gifId].anchor = anchor;
        if (offsetX !== undefined) config.gifs[gifId].offsetX = offsetX;
        if (offsetY !== undefined) config.gifs[gifId].offsetY = offsetY;
        debouncedSave(config);
        safeSend(overlayWindow, 'update-overlay', config);
    }
});

ipcMain.on('delete-gif', (event, gifId) => {
    if (config.gifs[gifId]) {
        delete config.gifs[gifId];
        saveConfig(config);
        if (overlayWindow) {
            overlayWindow.webContents.send('update-overlay', config);
        }
    }
});



// ─── Clock IPC ───────────────────────────────────────────────
ipcMain.on('update-clock', (event, clock) => {
    config.clock = clock;
    debouncedSave(config);
    safeSend(overlayWindow, 'update-clock', clock);
});

// ─── Desktop Pet IPC ─────────────────────────────────────────
ipcMain.on('update-pet', (event, pet) => {
    config.pet = pet;
    debouncedSave(config);
    safeSend(overlayWindow, 'update-pet', pet);
});

// ─── Particles IPC ───────────────────────────────────────────
ipcMain.on('update-particles', (event, particles) => {
    config.particles = particles;
    debouncedSave(config);
    safeSend(overlayWindow, 'update-particles', particles);
});

// ─── Toast IPC ───────────────────────────────────────────────
ipcMain.on('show-toast', (event, data) => {
    safeSend(overlayWindow, 'show-toast', data);
});

const testToasts = [
    { icon: '🎮', title: 'Welcome!', message: 'Screen Overlay is running. Enjoy!', type: 'success' },
    { icon: '🌙', title: 'Night Mode', message: 'Your eyes will thank you later.', type: 'info' },
    { icon: '⚡', title: 'Pro Tip', message: 'Press Ctrl+Shift+O to toggle anytime.', type: 'warning' },
];
let testToastIdx = 0;

ipcMain.on('test-toast', () => {
    safeSend(overlayWindow, 'show-toast', testToasts[testToastIdx % testToasts.length]);
    testToastIdx++;
});

// ─── Drawing IPC ─────────────────────────────────────────────
ipcMain.on('clear-drawing', () => {
    safeSend(overlayWindow, 'clear-drawing');
});

ipcMain.on('update-drawing', (event, drawingConfig) => {
    config.drawing = drawingConfig;
    debouncedSave(config);
    safeSend(overlayWindow, 'update-drawing', drawingConfig);
});




// ─── GIF Import ──────────────────────────────────────────────
ipcMain.handle('import-gif', async (event, filePath) => {
    try {
        const assetsDir = path.join(__dirname, 'assets');
        if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir);

        const ext = path.extname(filePath);
        const baseName = path.basename(filePath, ext).replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
        const gifId = baseName + '-' + Date.now().toString(36);
        const destFile = gifId + ext;
        const destPath = path.join(assetsDir, destFile);

        fs.copyFileSync(filePath, destPath);

        // Add to config
        config.gifs[gifId] = {
            file: 'assets/' + destFile,
            visible: true,
            size: 150,
            opacity: 1,
            anchor: 'bottom-right',
            offsetX: 20 + Object.keys(config.gifs).length * 30,
            offsetY: 20,
        };
        saveConfig(config);

        // Update overlay
        if (overlayWindow) {
            overlayWindow.webContents.send('update-overlay', config);
            overlayWindow.webContents.send('show-toast', {
                icon: '✅', title: 'Element Added',
                message: `${baseName} is now on your overlay!`,
                type: 'success',
            });
        }

        return { success: true, gifId, gif: config.gifs[gifId] };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

// ─── Cursor Tracking ─────────────────────────────────────────
let cursorInterval = null;
let lastCursorX = -1;
let lastCursorY = -1;

function startCursorTracking() {
    stopCursorTracking();
    cursorInterval = setInterval(() => {
        if (!overlayWindow || overlayWindow.isDestroyed()) {
            stopCursorTracking();
            return;
        }
        const point = screen.getCursorScreenPoint();
        // Only send if cursor actually moved (saves IPC bandwidth)
        if (point.x !== lastCursorX || point.y !== lastCursorY) {
            lastCursorX = point.x;
            lastCursorY = point.y;
            overlayWindow.webContents.send('cursor-move', { x: point.x, y: point.y });
        }
    }, 33); // ~30fps — good balance of responsiveness vs CPU usage for low-end PCs
}

function stopCursorTracking() {
    if (cursorInterval) {
        clearInterval(cursorInterval);
        cursorInterval = null;
    }
}

// ─── App Lifecycle ───────────────────────────────────────────
app.whenReady().then(() => {
    const { session } = require('electron');
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        if (permission === 'media') {
            callback(true);
        } else {
            callback(true);
        }
    });

    createOverlayWindow();
    createTray();
    registerHotkeys();
});

// ─── Global Hotkeys ──────────────────────────────────────────
function registerHotkeys() {
    // Ctrl+Shift+O — Toggle overlay visibility
    globalShortcut.register('CommandOrControl+Shift+O', () => {
        config.overlayVisible = !config.overlayVisible;
        saveConfig(config);
        if (overlayWindow) {
            if (config.overlayVisible) {
                overlayWindow.show();
            } else {
                overlayWindow.hide();
            }
        }
        createTray();
    });

    // Ctrl+Shift+S — Open settings
    globalShortcut.register('CommandOrControl+Shift+S', () => {
        createSettingsWindow();
    });


    // Ctrl+Shift+A — Toggle Drawing Mode
    globalShortcut.register('CommandOrControl+Shift+A', () => {
        if (!overlayWindow || overlayWindow.isDestroyed()) return;

        if (!global.drawingMode) global.drawingMode = false;
        global.drawingMode = !global.drawingMode;

        if (global.drawingMode) {
            overlayWindow.setIgnoreMouseEvents(false);
        } else {
            overlayWindow.setIgnoreMouseEvents(true);
        }

        safeSend(overlayWindow, 'toggle-drawing-mode', global.drawingMode);
        safeSend(overlayWindow, 'show-toast', {
            icon: global.drawingMode ? '🖊️' : '🖱️',
            title: 'Drawing Mode',
            message: global.drawingMode ? 'Screen frozen. You can now draw!' : 'Drawing mode disabled. Normal clicks restored.',
            type: global.drawingMode ? 'success' : 'info'
        });
    });
}

app.on('will-quit', () => {
    globalShortcut.unregisterAll();
});

app.on('window-all-closed', (e) => {
    // Don't quit — overlay lives in the tray
    e.preventDefault();
});

// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        createSettingsWindow();
    });
}
