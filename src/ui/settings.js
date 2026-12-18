const SETTINGS_KEY = "ob_settings";

const DEFAULTS = {
    musicVolume: 0.7,
    sfxVolume: 0.8,
    screenShake: true,
    reduceFlashing: false
};

function readSettings() {
    try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (!raw) return { ...DEFAULTS };
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return { ...DEFAULTS };
        return { ...DEFAULTS, ...parsed };
    } catch {
        return { ...DEFAULTS };
    }
}

function writeSettings(obj) {
    try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(obj));
    } catch {
        // Ignore storage quota/private-mode errors
    }
}

export function getSetting(key) {
    const all = readSettings();
    return Object.prototype.hasOwnProperty.call(all, key) ? all[key] : DEFAULTS[key];
}

export function setSetting(key, value) {
    const all = readSettings();
    all[key] = value;
    writeSettings(all);
    return all[key];
}

export function getAllSettings() {
    return readSettings();
}
