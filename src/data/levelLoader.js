import balance from "./balance.json";
import db from "./db.json";
import level1 from "./levels/level1.json";
import level2 from "./levels/level2.json";
import level3 from "./levels/level3.json";
import level4 from "./levels/level4.json";
import level5 from "./levels/level5.json";
import level6 from "./levels/level6.json";
import level7 from "./levels/level7.json";
import level8 from "./levels/level8.json";
import level9 from "./levels/level9.json";
import level10 from "./levels/level10.json";

const VALID_ELEMENTS = new Set(Object.keys(balance.elementMatrix));
const ALL_CORES = Object.keys(db.core);
const ALL_PARTICLES = Object.keys(db.particle);
const ALL_REACTIONS = Object.keys(balance.reactions || {});
const ALL_STATUSES = [
    "burn",
    "poison",
    "exposed",
    "mired",
    "scalded",
    "regen",
    "attack_up",
    "attack_down",
    "weaken",
    "ward"
];
const ALL_VARIANTS = Object.keys(balance.variants || { grunt: {} });

export const DEFAULT_LEVEL_RULES = Object.freeze({
    cores: null,
    particles: null,
    allowedReactions: Object.freeze(ALL_REACTIONS),
    allowedStatuses: Object.freeze(ALL_STATUSES),
    allowedVariants: Object.freeze(ALL_VARIANTS),
    allowHealing: true,
    allowRegen: true,
    allowCleanse: true,
    allowWard: true,
    allowEnemyStatuses: true,
    allowSpecialTurns: true,
    allowDormancy: true,
    allowLegacy: true,
    enrageStartTurn: balance.enrageStartTurn,
    showElementCycle: false,
    tutorialId: null
});

export const levels = {
    1: level1,
    2: level2,
    3: level3,
    4: level4,
    5: level5,
    6: level6,
    7: level7,
    8: level8,
    9: level9,
    10: level10
};

export function normalizeLevelRules(rawRules = null) {
    if (!rawRules || typeof rawRules !== "object") {
        return {
            ...DEFAULT_LEVEL_RULES,
            allowedReactions: [...ALL_REACTIONS],
            allowedStatuses: [...ALL_STATUSES],
            allowedVariants: [...ALL_VARIANTS]
        };
    }
    return {
        cores: Array.isArray(rawRules.cores) ? [...rawRules.cores] : null,
        particles: Array.isArray(rawRules.particles) ? [...rawRules.particles] : null,
        allowedReactions: Array.isArray(rawRules.allowedReactions)
            ? [...rawRules.allowedReactions]
            : [...ALL_REACTIONS],
        allowedStatuses: Array.isArray(rawRules.allowedStatuses)
            ? [...rawRules.allowedStatuses]
            : [...ALL_STATUSES],
        allowedVariants: Array.isArray(rawRules.allowedVariants)
            ? [...rawRules.allowedVariants]
            : [...ALL_VARIANTS],
        allowHealing: rawRules.allowHealing !== false,
        allowRegen: rawRules.allowRegen !== false,
        allowCleanse: rawRules.allowCleanse !== false,
        allowWard: rawRules.allowWard !== false,
        allowEnemyStatuses: rawRules.allowEnemyStatuses !== false,
        allowSpecialTurns: rawRules.allowSpecialTurns !== false,
        allowDormancy: rawRules.allowDormancy !== false,
        allowLegacy: rawRules.allowLegacy !== false,
        enrageStartTurn: rawRules.enrageStartTurn === null
            ? null
            : (Number.isFinite(Number(rawRules.enrageStartTurn))
                ? Number(rawRules.enrageStartTurn)
                : balance.enrageStartTurn),
        showElementCycle: Boolean(rawRules.showElementCycle),
        tutorialId: typeof rawRules.tutorialId === "string" ? rawRules.tutorialId : null
    };
}

export function getAllowedCores(rules) {
    const r = rules || DEFAULT_LEVEL_RULES;
    const base = Array.isArray(r.cores) ? r.cores : ALL_CORES;
    return base.filter(name => {
        const meta = db.core[name];
        if (!meta) return false;
        const effects = meta.effect || [];
        if (!r.allowHealing && effects.some(e => e.type === "heal")) return false;
        if (!r.allowRegen && effects.some(e => e.type === "regen")) return false;
        return true;
    });
}

export function getAllowedParticles(rules) {
    const r = rules || DEFAULT_LEVEL_RULES;
    const base = Array.isArray(r.particles) ? r.particles : ALL_PARTICLES;
    return base.filter(name => {
        const meta = db.particle[name];
        if (!meta) return false;
        const effects = meta.effect || [];
        if (!r.allowHealing && effects.some(e => e.type === "heal")) return false;
        if (!r.allowRegen && effects.some(e => e.type === "regen")) return false;
        return true;
    });
}

export function filterEffectForRules(effect, rules) {
    if (!effect) return false;
    if (!rules) return true;
    if (effect.type === "heal") return rules.allowHealing !== false;
    if (effect.type === "regen") return rules.allowRegen !== false && (!rules.allowedStatuses || rules.allowedStatuses.includes("regen"));
    if (effect.type === "cleanse") return rules.allowCleanse !== false;
    if (effect.type === "ward") return rules.allowWard !== false && (!rules.allowedStatuses || rules.allowedStatuses.includes("ward"));
    if (effect.type === "spGain" || effect.type === "break_shield") return true;
    if (Array.isArray(rules.allowedStatuses)) {
        return rules.allowedStatuses.includes(effect.type);
    }
    return true;
}

export function isReactionAllowed(reactionId, rules) {
    if (!reactionId) return false;
    if (!rules || !Array.isArray(rules.allowedReactions)) return true;
    return rules.allowedReactions.includes(reactionId);
}

export function getLevelEntry(levelNumber) {
    return levels[levelNumber] || level1;
}

export function getLevelRules(levelNumber) {
    const entry = getLevelEntry(levelNumber);
    if (Array.isArray(entry)) {
        return normalizeLevelRules(null);
    }
    return normalizeLevelRules(entry?.rules);
}

export function validateLevelElements(levelData, levelNumber) {
    const list = Array.isArray(levelData) ? levelData : levelData?.enemies;
    if (!Array.isArray(list)) return list;
    list.forEach((enemy, index) => {
        if (!enemy || !VALID_ELEMENTS.has(enemy.element)) {
            console.warn(
                `Invalid enemy element "${enemy?.element}" in level ${levelNumber ?? "?"} (enemy #${index + 1}: ${enemy?.name ?? "unknown"}). Expected one of: ${[...VALID_ELEMENTS].join(", ")}. Using multiplier 1.`
            );
        }
    });
    return list;
}

export function getLevel(levelNumber) {
    const entry = getLevelEntry(levelNumber);
    const list = Array.isArray(entry) ? entry : (Array.isArray(entry?.enemies) ? entry.enemies : []);
    return validateLevelElements(list, levelNumber);
}

export default levels;
