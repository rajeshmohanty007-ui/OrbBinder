import db from "../db.json";
import balance from "../balance.json";

const DURATION_EFFECT_TYPES = new Set(["burn", "poison", "attack_down", "attack_up"]);
const SCALED_VALUE_EFFECT_TYPES = new Set(["heal", "spGain", "break_shield"]);

const addOrRefresh = (state, effect, { charged = false } = {}) => {
    const scaledEffect = { ...effect };
    if (charged) {
        if (SCALED_VALUE_EFFECT_TYPES.has(scaledEffect.type) && typeof scaledEffect.value === "number") {
            scaledEffect.value = Math.round(scaledEffect.value * balance.charge.effectMult);
        }
        if (DURATION_EFFECT_TYPES.has(scaledEffect.type)) {
            const baseDuration = scaledEffect.duration ?? balance.statusDefaultDuration;
            scaledEffect.duration = baseDuration + balance.charge.durationBonus;
        }
    }

    const existing = state.status.find(e => e.type === scaledEffect.type);
    if (DURATION_EFFECT_TYPES.has(scaledEffect.type)) {
        const duration = scaledEffect.duration ?? balance.statusDefaultDuration;
        if (existing) {
            existing.value = Math.max(existing.value ?? 0, scaledEffect.value ?? 0);
            existing.duration = Math.max(existing.duration ?? 0, duration);
            if (!charged) {
                existing.duration = duration;
            }
        } else {
            state.status.push({ ...scaledEffect, duration });
        }
    } else if (existing) {
        if (scaledEffect.value) {
            existing.value = (existing.value ?? 0) + scaledEffect.value;
        }
    } else {
        state.status.push({ ...scaledEffect });
    }
};

const ImmediateEffects = {
    heal: async (state, effect, feed) => {
        await feed.AddHealing("Heal + " + effect.value);
        const maxHP = state.maxHP ?? balance.playerMaxHealth;
        state.health = Math.min(maxHP, state.health + effect.value);
    },
    spGain: async (state, effect, feed) => {
        await feed.AddHealing("SP + " + effect.value);
        const maxShield = state.maxShield ?? balance.playerMaxShield;
        state.shield = Math.min(maxShield, state.shield + effect.value);
    },
    break_shield: async (state, effect, feed) => {
        await feed.AddDamage("SP -" + effect.value);
        state.shield = Math.max(0, state.shield - effect.value);
    }
};

const DotEffects = {
    burn: async (state, effect, feed) => {
        state.health = Math.max(0, state.health - effect.value);
        await feed.AddDamage("Burn - " + effect.value);
        effect.duration--;
    },
    poison: async (state, effect, feed) => {
        state.health = Math.max(0, state.health - effect.value);
        await feed.AddDamage("Poison - " + effect.value);
        effect.duration--;
    }
};

export async function updateStatus(strikerStatus, enemyStatus, beam, options = {}) {
    const core1 = beam?.core ? db.core[beam.core] : null;
    const particle1 = beam?.particle ? db.particle[beam.particle] : null;

    core1?.effect?.forEach(effect => {
        if (effect.for === "hero") {
            addOrRefresh(strikerStatus, effect, options);
        } else {
            addOrRefresh(enemyStatus, effect, options);
        }
    });
    particle1?.effect?.forEach(effect => {
        if (effect.for === "hero") {
            addOrRefresh(strikerStatus, effect, options);
        } else {
            addOrRefresh(enemyStatus, effect, options);
        }
    });
}

async function runEffectsMap(statusOwner, effectsMap, feed) {
    for (const effect of [...statusOwner.status]) {
        const handler = effectsMap[effect.type];
        if (handler) {
            await handler(statusOwner, effect, feed);
            if (effect.duration === undefined || effect.duration <= 0) {
                statusOwner.status = statusOwner.status.filter(e => e !== effect);
            }
        }
    }
}

export async function applyImmediateEffects(strikerStatus, enemyStatus, heroFeed, enemyFeed) {
    await runEffectsMap(strikerStatus, ImmediateEffects, heroFeed);
    await runEffectsMap(enemyStatus, ImmediateEffects, enemyFeed);
}

export async function tickDotEffects(strikerStatus, enemyStatus, heroFeed, enemyFeed) {
    await runEffectsMap(strikerStatus, DotEffects, heroFeed);
    await runEffectsMap(enemyStatus, DotEffects, enemyFeed);
}

export async function applyStatus(strikerStatus, enemyStatus, heroFeed, enemyFeed) {
    await applyImmediateEffects(strikerStatus, enemyStatus, heroFeed, enemyFeed);
    await tickDotEffects(strikerStatus, enemyStatus, heroFeed, enemyFeed);
}

/**
 * Decrement duration of attack_up (on hero) and attack_down (on enemy) after each enemy attack.
 */
export function decrementAttackStatuses(player, enemy) {
    if (player?.status) {
        player.status.forEach(effect => {
            if (effect.type === "attack_up" && typeof effect.duration === "number") {
                effect.duration -= 1;
            }
        });
        player.status = player.status.filter(effect => effect.type !== "attack_up" || effect.duration > 0);
    }
    if (enemy?.status) {
        enemy.status.forEach(effect => {
            if (effect.type === "attack_down" && typeof effect.duration === "number") {
                effect.duration -= 1;
            }
        });
        enemy.status = enemy.status.filter(effect => effect.type !== "attack_down" || effect.duration > 0);
    }
}
