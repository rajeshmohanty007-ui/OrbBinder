import balance from "./balance.json";

export const ENDLESS_SAVE_KEY = "ob_endless_save";
export const ENDLESS_PENDING_KEY = "ob_endless_pending";
export const ENDLESS_SAVE_VERSION = 1;

const VALID_ELEMENTS = new Set(Object.keys(balance.elementMatrix || {
    fire: 1,
    water: 1,
    wind: 1,
    earth: 1
}));

function isValidElementOrNull(val) {
    return val === null || val === undefined || (typeof val === "string" && VALID_ELEMENTS.has(val));
}

function normalizeLegacy(raw) {
    if (!raw || typeof raw !== "object") return null;
    const result = {};
    for (const el of VALID_ELEMENTS) {
        const val = raw[el];
        if (!Number.isInteger(val) || val < 0) return null;
        result[el] = val;
    }
    return result;
}

export function validateEndlessSave(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (raw.version !== ENDLESS_SAVE_VERSION) return null;
    if (!Number.isSafeInteger(raw.seed) || raw.seed <= 0) return null;
    if (typeof raw.ranked !== "boolean") return null;

    if (raw.ranked) {
        if (typeof raw.runId !== "string" || raw.runId.length === 0) return null;
        if (typeof raw.token !== "string" || raw.token.length === 0) return null;
    } else if (raw.runId !== null && raw.runId !== undefined && typeof raw.runId !== "string") {
        return null;
    }

    if (!Number.isInteger(raw.kills) || raw.kills < 0) return null;
    if (!Number.isInteger(raw.confirmedKills) || raw.confirmedKills < 0 || raw.confirmedKills > raw.kills) {
        return null;
    }

    const p = raw.player;
    if (!p || typeof p !== "object") return null;
    if (!Number.isFinite(p.maxHP) || p.maxHP <= 0) return null;
    if (!Number.isFinite(p.health) || p.health <= 0 || p.health > p.maxHP) return null;
    if (!Number.isFinite(p.maxShield) || p.maxShield < 0) return null;
    if (!Number.isFinite(p.shield) || p.shield < 0 || p.shield > p.maxShield) return null;
    if (typeof p.stanceUsed !== "boolean") return null;
    if (!Number.isInteger(p.stanceCounter) || p.stanceCounter < 0) return null;

    const legacy = normalizeLegacy(raw.legacy);
    if (!legacy) return null;

    if (!Number.isFinite(raw.coins) || raw.coins < 0) return null;
    if (!Number.isInteger(raw.turnInLevel) || raw.turnInLevel < 0) return null;
    if (!isValidElementOrNull(raw.dormantElement) || !isValidElementOrNull(raw.nextDormantElement)) {
        return null;
    }

    const lastKillSentAt = Number.isFinite(raw.lastKillSentAt) && raw.lastKillSentAt >= 0
        ? raw.lastKillSentAt
        : 0;

    return {
        version: ENDLESS_SAVE_VERSION,
        runId: raw.ranked ? raw.runId : null,
        token: raw.ranked ? raw.token : null,
        seed: raw.seed,
        ranked: raw.ranked,
        kills: raw.kills,
        confirmedKills: raw.confirmedKills,
        lastKillSentAt,
        player: {
            maxHP: p.maxHP,
            health: p.health,
            maxShield: p.maxShield,
            shield: p.shield,
            stanceUsed: p.stanceUsed,
            stanceCounter: p.stanceCounter
        },
        legacy,
        coins: raw.coins,
        turnInLevel: raw.turnInLevel,
        dormantElement: raw.dormantElement ?? null,
        nextDormantElement: raw.nextDormantElement ?? null
    };
}

export function loadEndlessSave() {
    try {
        if (typeof localStorage === "undefined") return null;
        const raw = localStorage.getItem(ENDLESS_SAVE_KEY);
        if (!raw) return null;
        return validateEndlessSave(JSON.parse(raw));
    } catch {
        return null;
    }
}

export function hasValidEndlessSave() {
    return Boolean(loadEndlessSave());
}

export function writeEndlessSave(saveData) {
    try {
        if (typeof localStorage === "undefined") return false;
        const validated = validateEndlessSave(saveData);
        if (!validated) return false;
        localStorage.setItem(ENDLESS_SAVE_KEY, JSON.stringify(validated));
        return true;
    } catch {
        return false;
    }
}

export function deleteEndlessSave() {
    try {
        if (typeof localStorage === "undefined") return;
        localStorage.removeItem(ENDLESS_SAVE_KEY);
    } catch {
        // Ignore storage errors
    }
}

export function updateEndlessSaveSync(runId, { confirmedKills, ranked, lastKillSentAt }) {
    try {
        const current = loadEndlessSave();
        if (!current) return false;
        if (runId && current.runId !== runId) return false;

        const nextConfirmed = Number.isInteger(confirmedKills)
            ? Math.max(current.confirmedKills, Math.min(current.kills, confirmedKills))
            : current.confirmedKills;
        const nextRanked = typeof ranked === "boolean" ? ranked : current.ranked;
        const nextSentAt = Number.isFinite(lastKillSentAt) ? lastKillSentAt : current.lastKillSentAt;

        const updated = {
            ...current,
            confirmedKills: nextConfirmed,
            ranked: nextRanked,
            runId: nextRanked ? current.runId : null,
            token: nextRanked ? current.token : null,
            lastKillSentAt: nextSentAt
        };
        return writeEndlessSave(updated);
    } catch {
        return false;
    }
}

export function validateEndlessPending(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (raw.version !== ENDLESS_SAVE_VERSION) return null;
    if (raw.ranked !== true) return null;
    if (typeof raw.runId !== "string" || raw.runId.length === 0) return null;
    if (typeof raw.token !== "string" || raw.token.length === 0) return null;
    if (!Number.isInteger(raw.kills) || raw.kills <= 0) return null;
    if (!Number.isInteger(raw.confirmedKills) || raw.confirmedKills < 0 || raw.confirmedKills > raw.kills) {
        return null;
    }
    return {
        version: ENDLESS_SAVE_VERSION,
        runId: raw.runId,
        token: raw.token,
        seed: Number.isSafeInteger(raw.seed) && raw.seed > 0 ? raw.seed : 1,
        ranked: true,
        kills: raw.kills,
        confirmedKills: raw.confirmedKills,
        lastKillSentAt: Number.isFinite(raw.lastKillSentAt) && raw.lastKillSentAt >= 0 ? raw.lastKillSentAt : 0
    };
}

export function loadEndlessPending() {
    try {
        if (typeof localStorage === "undefined") return null;
        const raw = localStorage.getItem(ENDLESS_PENDING_KEY);
        if (!raw) return null;
        return validateEndlessPending(JSON.parse(raw));
    } catch {
        return null;
    }
}

export function writeEndlessPending(pendingData) {
    try {
        if (typeof localStorage === "undefined") return false;
        const validated = validateEndlessPending(pendingData);
        if (!validated) return false;
        localStorage.setItem(ENDLESS_PENDING_KEY, JSON.stringify(validated));
        return true;
    } catch {
        return false;
    }
}

export function clearEndlessPending() {
    try {
        if (typeof localStorage === "undefined") return;
        localStorage.removeItem(ENDLESS_PENDING_KEY);
    } catch {
        // Ignore storage errors
    }
}

export function createInitialEndlessSave({ runId = null, token = null, seed, ranked = false, lastKillSentAt = 0 }) {
    const legacy = {};
    for (const el of VALID_ELEMENTS) {
        legacy[el] = 0;
    }
    return {
        version: ENDLESS_SAVE_VERSION,
        runId: ranked ? runId : null,
        token: ranked ? token : null,
        seed,
        ranked: Boolean(ranked),
        kills: 0,
        confirmedKills: 0,
        lastKillSentAt,
        player: {
            maxHP: balance.playerMaxHealth,
            health: balance.playerMaxHealth,
            maxShield: balance.playerMaxShield,
            shield: balance.playerMaxShield,
            stanceUsed: false,
            stanceCounter: 0
        },
        legacy,
        coins: balance.startingCoins,
        turnInLevel: 0,
        dormantElement: null,
        nextDormantElement: null
    };
}

export function buildEndlessSaveFromState({ baseSave, gameState, kills, confirmedKills, ranked, lastKillSentAt, coins }) {
    const legacy = {};
    for (const el of VALID_ELEMENTS) {
        legacy[el] = Math.max(0, Math.floor(Number(gameState?.legacy?.[el] ?? 0)));
    }
    const maxHP = gameState?.player?.maxHP ?? balance.playerMaxHealth;
    const maxShield = gameState?.player?.maxShield ?? balance.playerMaxShield;
    return {
        version: ENDLESS_SAVE_VERSION,
        runId: ranked ? baseSave.runId : null,
        token: ranked ? baseSave.token : null,
        seed: baseSave.seed,
        ranked: Boolean(ranked),
        kills,
        confirmedKills: Math.min(kills, Math.max(0, confirmedKills)),
        lastKillSentAt: Number.isFinite(lastKillSentAt) ? lastKillSentAt : (baseSave.lastKillSentAt ?? 0),
        player: {
            maxHP,
            health: Math.max(1, Math.min(maxHP, gameState?.player?.health ?? maxHP)),
            maxShield,
            shield: Math.max(0, Math.min(maxShield, gameState?.player?.shield ?? 0)),
            stanceUsed: Boolean(gameState?.player?.stanceUsed),
            stanceCounter: Math.max(0, Math.floor(Number(gameState?.player?.stanceCounter ?? 0)))
        },
        legacy,
        coins: Math.max(0, Math.floor(Number(coins ?? 0))),
        turnInLevel: Math.max(0, Math.floor(Number(gameState?.turnInLevel ?? 0))),
        dormantElement: gameState?.dormantElement ?? null,
        nextDormantElement: gameState?.nextDormantElement ?? null
    };
}
