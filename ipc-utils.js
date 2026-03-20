/**
 * IPC Utilities — Safe helpers for Electron IPC communication.
 * Extracted from main.js to reduce duplication (code-refactoring-refactor-clean skill).
 * 
 * Pattern: Graceful Degradation (error-handling-patterns skill)
 * - safeSend() checks if window exists & isn't destroyed before sending
 * - safeHandle() wraps ipcMain handlers in try-catch
 */

/**
 * Safely send a message to a BrowserWindow's webContents.
 * Checks that the window exists and hasn't been destroyed before sending.
 * @param {Electron.BrowserWindow|null} win - The target window
 * @param {string} channel - IPC channel name
 * @param {...any} args - Arguments to send
 * @returns {boolean} true if the message was sent, false otherwise
 */
function safeSend(win, channel, ...args) {
    if (win && !win.isDestroyed() && win.webContents) {
        try {
            win.webContents.send(channel, ...args);
            return true;
        } catch (err) {
            console.error(`[IPC] Failed to send "${channel}":`, err.message);
            return false;
        }
    }
    return false;
}

/**
 * Create a debounced version of a function.
 * Used for saveConfig to avoid excessive disk writes on slider drags.
 * @param {Function} fn - Function to debounce
 * @param {number} delay - Delay in ms (default 500)
 * @returns {Function} Debounced function
 */
function debounce(fn, delay = 500) {
    let timer = null;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

module.exports = { safeSend, debounce };
