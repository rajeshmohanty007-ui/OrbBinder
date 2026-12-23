export const ENDLESS_CONSTANTS = Object.freeze({
    CYCLE_TIERS: Object.freeze([
        "fodder", "fodder", "fodder", "soldier", "soldier",
        "elite", "soldier", "soldier", "elite", "boss"
    ]),
    BLOCK_TIERS: Object.freeze([
        // Kills 1-10: F F F S S E S S E B
        Object.freeze(["fodder", "fodder", "fodder", "soldier", "soldier", "elite", "soldier", "soldier", "elite", "boss"]),
        // Kills 11-20: F S E S E S E S E B
        Object.freeze(["fodder", "soldier", "elite", "soldier", "elite", "soldier", "elite", "soldier", "elite", "boss"]),
        // Kills 21-30: S E E S B E S E E B
        Object.freeze(["soldier", "elite", "elite", "soldier", "boss", "elite", "soldier", "elite", "elite", "boss"]),
        // Kills 31+: E E B E E B E E E B (repeats)
        Object.freeze(["elite", "elite", "boss", "elite", "elite", "boss", "elite", "elite", "elite", "boss"])
    ]),
    CYCLE_LENGTH: 10,
    BASE_STATS: Object.freeze({
        fodder: Object.freeze({ health: 81, shield: 41, attack: 30, reward: 4 }),
        soldier: Object.freeze({ health: 128, shield: 70, attack: 37, reward: 6 }),
        elite: Object.freeze({ health: 197, shield: 116, attack: 50, reward: 9 }),
        boss: Object.freeze({ health: 313, shield: 197, attack: 57, reward: 14 })
    }),
    BASE_ABSORPTION: 0.548,
    STAT_BASE_SCALE: 0.85,
    CYCLE_GROWTH: 1.10,
    ELEMENTS: Object.freeze(["fire", "wind", "earth", "water"]),
    VARIANTS: Object.freeze(["grunt", "tank", "striker", "resistant", "leech"]),
    BOSS_VARIANTS: Object.freeze(["grunt", "tank", "resistant", "leech"]),
    BOSS_HEAVY_MULT: 1.6,
    MOVE_POOLS: Object.freeze({
        fodder: Object.freeze([Object.freeze(["strike"])]),
        soldier: Object.freeze([
            Object.freeze(["strike", "barrage"]),
            Object.freeze(["strike", "hex"])
        ]),
        elite: Object.freeze([
            Object.freeze(["strike", "hex", "barrage", "guard"]),
            Object.freeze(["strike", "hex", "pierce", "guard"])
        ]),
        boss: Object.freeze([
            Object.freeze(["barrage", "charge", "heavy", "pierce", "hex", "guard"])
        ])
    }),
    TIER_NAMES: Object.freeze({
        fodder: "Fodder",
        soldier: "Soldier",
        elite: "Elite",
        boss: "Boss"
    }),
    RECOVERY_PCT: 0.15,
    BOSS_RECOVERY_PCT: 0.5,
    BOSS_RECOVERY_PCT_LATE: 0.35
});

function hashSeedAndIndex(seed, index) {
    const s = Number(seed) || 1;
    const lo = s >>> 0;
    const hi = Math.floor(s / 0x100000000) >>> 0;
    const idx = (index + 1) >>> 0;
    let h = (lo ^ Math.imul(hi ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(idx, 0xc2b2ae35)) >>> 0;
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
}

function createSeededRng(seed, index) {
    let state = hashSeedAndIndex(seed, index) || 1;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function getCycleNumber(fightIndex = 0) {
    const i = Math.max(0, Math.floor(Number(fightIndex) || 0));
    return Math.floor(i / ENDLESS_CONSTANTS.CYCLE_LENGTH) + 1;
}

export function getTierForFight(fightIndex = 0) {
    const i = Math.max(0, Math.floor(Number(fightIndex) || 0));
    const blockIndex = Math.floor(i / ENDLESS_CONSTANTS.CYCLE_LENGTH);
    const block = ENDLESS_CONSTANTS.BLOCK_TIERS[Math.min(blockIndex, ENDLESS_CONSTANTS.BLOCK_TIERS.length - 1)];
    return block[i % ENDLESS_CONSTANTS.CYCLE_LENGTH];
}

export function getEndlessRecoveryPct(tier, fightIndex = 0) {
    if (tier !== "boss") return ENDLESS_CONSTANTS.RECOVERY_PCT;
    const i = Math.max(0, Math.floor(Number(fightIndex) || 0));
    const blockIndex = Math.floor(i / ENDLESS_CONSTANTS.CYCLE_LENGTH);
    return blockIndex < 2
        ? ENDLESS_CONSTANTS.BOSS_RECOVERY_PCT
        : ENDLESS_CONSTANTS.BOSS_RECOVERY_PCT_LATE;
}

export function getSeedElementOffset(seed) {
    return hashSeedAndIndex(seed, -1) % ENDLESS_CONSTANTS.ELEMENTS.length;
}

export function generateEndlessEnemy(seed, fightIndex) {
    const i = Math.max(0, Math.floor(Number(fightIndex) || 0));
    const cycleIndex = Math.floor(i / ENDLESS_CONSTANTS.CYCLE_LENGTH);
    const tier = getTierForFight(i);
    const base = ENDLESS_CONSTANTS.BASE_STATS[tier];
    const scale = ENDLESS_CONSTANTS.STAT_BASE_SCALE * Math.pow(ENDLESS_CONSTANTS.CYCLE_GROWTH, cycleIndex);

    const rng = createSeededRng(seed, i);
    const offset = getSeedElementOffset(seed);
    const element = ENDLESS_CONSTANTS.ELEMENTS[(offset + i) % ENDLESS_CONSTANTS.ELEMENTS.length];
    const variantPool = tier === "boss"
        ? ENDLESS_CONSTANTS.BOSS_VARIANTS
        : ENDLESS_CONSTANTS.VARIANTS;
    const variant = variantPool[Math.floor(rng() * variantPool.length)];
    const moveOptions = ENDLESS_CONSTANTS.MOVE_POOLS[tier];
    const moves = [...moveOptions[Math.floor(rng() * moveOptions.length)]];

    const enemy = {
        name: ENDLESS_CONSTANTS.TIER_NAMES[tier],
        tier,
        variant,
        health: Math.round(base.health * scale),
        shield: Math.round(base.shield * scale),
        element,
        attack: Math.round(base.attack * scale),
        absorption: ENDLESS_CONSTANTS.BASE_ABSORPTION,
        reward: base.reward,
        moves
    };
    if (tier === "boss") {
        enemy.heavyMult = ENDLESS_CONSTANTS.BOSS_HEAVY_MULT;
    }
    return enemy;
}

export function generateLocalSeed() {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
        const words = new Uint32Array(2);
        crypto.getRandomValues(words);
        const high16 = words[0] & 0xffff;
        const seed = high16 * 0x100000000 + words[1];
        return seed === 0 ? 1 : seed;
    }
    return Math.floor(Math.random() * 0xffffffffffff) + 1;
}
