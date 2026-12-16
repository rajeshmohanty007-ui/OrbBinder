import db from "../db.json";
import balance from "../balance.json";

const DURATION_EFFECT_TYPES = new Set(["burn", "poison", "attack_down", "attack_up"]);

const addOrRefresh = (state, effect) => {
    const existing = state.status.find(e => e.type === effect.type);
    if (DURATION_EFFECT_TYPES.has(effect.type)) {
        const duration = effect.duration ?? balance.statusDefaultDuration;
        if (existing) {
            existing.value = Math.max(existing.value ?? 0, effect.value ?? 0);
            existing.duration = duration;
        } else {
            state.status.push({ ...effect, duration });
        }
    } else if (existing) {
        if (effect.value) {
            existing.value = (existing.value ?? 0) + effect.value;
        }
    } else {
        state.status.push({ ...effect });
    }
};

const Effects = {
    burn: async (state, effect, feed) => {
        state.health = Math.max(0, state.health - effect.value);
        await feed.AddDamage("Burn - " + effect.value);
        effect.duration--;
    },
    poison: async (state, effect, feed) => {
        state.health = Math.max(0, state.health - effect.value);
        await feed.AddDamage("Poison - " + effect.value);
        effect.duration--;
    },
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

export async function updateStatus(strikerStatus, enemyStatus, beam) {
    const core1 = beam?.core ? db.core[beam.core] : null;
    const particle1 = beam?.particle ? db.particle[beam.particle] : null;

    core1?.effect?.forEach(effect => {
        if (effect.for === "hero") {
            addOrRefresh(strikerStatus, effect);
        } else {
            addOrRefresh(enemyStatus, effect);
        }
    });
    particle1?.effect?.forEach(effect => {
        if (effect.for === "hero") {
            addOrRefresh(strikerStatus, effect);
        } else {
            addOrRefresh(enemyStatus, effect);
        }
    });
}

export async function applyStatus(strikerStatus, enemyStatus, heroFeed, enemyFeed) {
    for (const effect of [...strikerStatus.status]) {
        const handler = Effects[effect.type];
        if (handler) {
            await handler(strikerStatus, effect, heroFeed);
            if (effect.duration === undefined || effect.duration <= 0) {
                strikerStatus.status = strikerStatus.status.filter(e => e !== effect);
            }
        }
    }
    for (const effect of [...enemyStatus.status]) {
        const handler = Effects[effect.type];
        if (handler) {
            await handler(enemyStatus, effect, enemyFeed);
            if (effect.duration === undefined || effect.duration <= 0) {
                enemyStatus.status = enemyStatus.status.filter(e => e !== effect);
            }
        }
    }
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
