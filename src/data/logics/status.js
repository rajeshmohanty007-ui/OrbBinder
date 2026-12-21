import db from "../db.json";
import balance from "../balance.json";

const DURATION_EFFECT_TYPES = new Set(["burn", "poison", "attack_down", "attack_up", "weaken"]);
const SCALED_VALUE_EFFECT_TYPES = new Set(["heal", "spGain", "break_shield"]);

export const addOrRefresh = (state, effect, { charged = false, forceRefresh = false } = {}) => {
    const scaledEffect = { ...effect };
    if (Array.isArray(effect.removes)) {
        scaledEffect.removes = [...effect.removes];
    }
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
            if (forceRefresh) {
                existing.value = scaledEffect.value;
                existing.duration = duration;
            } else {
                existing.value = Math.max(existing.value ?? 0, scaledEffect.value ?? 0);
                existing.duration = Math.max(existing.duration ?? 0, duration);
            }
        } else {
            state.status.push({ ...scaledEffect, duration });
        }
    } else if (existing) {
        if (scaledEffect.type === "cleanse" && Array.isArray(scaledEffect.removes)) {
            existing.removes = Array.from(new Set([...(existing.removes || []), ...scaledEffect.removes]));
        } else if (scaledEffect.value) {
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
        const hpBefore = state.health;
        state.health = Math.min(maxHP, state.health + effect.value);
        const healed = state.health - hpBefore;
        if (healed >= 1 && balance.healWard) {
            const isLowHp = hpBefore < maxHP * (balance.healWard.lowHpPct ?? 0.4);
            const wardMult = isLowHp
                ? (balance.healWard.lowHpDamageTakenMult ?? 0.55)
                : (balance.healWard.damageTakenMult ?? 0.7);
            if (!Array.isArray(state.status)) state.status = [];
            const existing = state.status.find(e => e.type === "ward");
            if (existing) {
                existing.value = wardMult;
            } else {
                state.status.push({ type: "ward", value: wardMult, for: "hero" });
            }
            if (feed?.AddHealing) {
                await feed.AddHealing(`WARD x${wardMult}`);
            }
        }
    },
    spGain: async (state, effect, feed) => {
        await feed.AddHealing("SP + " + effect.value);
        const maxShield = state.maxShield ?? balance.playerMaxShield;
        state.shield = Math.min(maxShield, state.shield + effect.value);
    },
    break_shield: async (state, effect, feed) => {
        await feed.AddDamage("SP -" + effect.value);
        state.shield = Math.max(0, state.shield - effect.value);
    },
    cleanse: async (state, effect, feed) => {
        const toRemove = new Set(effect.removes || []);
        if (toRemove.size === 0 || !Array.isArray(state.status)) return;
        let removedAny = false;
        state.status = state.status.filter(e => {
            if (e !== effect && toRemove.has(e.type)) {
                removedAny = true;
                return false;
            }
            return true;
        });
        if (removedAny && feed?.AddHealing) {
            await feed.AddHealing("Cleanse!");
        }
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
    const filter = typeof options.filter === "function" ? options.filter : null;

    // Only one heal per beam (keep the largest value across core and particle)
    const combined = [
        ...(core1?.effect || []),
        ...(particle1?.effect || [])
    ].filter(effect => !filter || filter(effect));

    let bestHeroHeal = null;
    for (const effect of combined) {
        if (effect.for === "hero" && effect.type === "heal") {
            if (!bestHeroHeal || (effect.value ?? 0) > (bestHeroHeal.value ?? 0)) {
                bestHeroHeal = effect;
            }
        }
    }

    combined.forEach(effect => {
        if (effect.for === "hero" && effect.type === "heal" && effect !== bestHeroHeal) {
            return;
        }
        if (effect.for === "hero") {
            addOrRefresh(strikerStatus, effect, options);
        } else {
            addOrRefresh(enemyStatus, effect, options);
        }
    });
}

async function runEffectsMap(statusOwner, effectsMap, feed) {
    if (!statusOwner?.status) return;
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
    if (strikerStatus) await runEffectsMap(strikerStatus, ImmediateEffects, heroFeed);
    if (enemyStatus) await runEffectsMap(enemyStatus, ImmediateEffects, enemyFeed);
}

export async function tickDotEffects(strikerStatus, enemyStatus, heroFeed, enemyFeed) {
    if (strikerStatus) await runEffectsMap(strikerStatus, DotEffects, heroFeed);
    if (enemyStatus) await runEffectsMap(enemyStatus, DotEffects, enemyFeed);
}

export async function applyStatus(strikerStatus, enemyStatus, heroFeed, enemyFeed) {
    await applyImmediateEffects(strikerStatus, enemyStatus, heroFeed, enemyFeed);
    await tickDotEffects(strikerStatus, enemyStatus, heroFeed, enemyFeed);
}

/**
 * Apply elemental enemy status attack on player (every Nth actual hit).
 */
export function applyEnemyStatusAttack(player, enemy) {
    const cfg = balance.enemyStatusAttacks;
    if (!cfg || !player || !enemy) return null;
    const template = cfg[enemy.element];
    if (!template) return null;

    if (template.type === "shield_drain") {
        const prevShield = player.shield ?? 0;
        const appliedValue = Math.min(prevShield, template.value);
        player.shield = Math.max(0, prevShield - template.value);
        return { ...template, appliedValue };
    }

    addOrRefresh(player, template, { forceRefresh: true });
    return { ...template };
}

/**
 * Synchronously tick burn and poison DOT effects straight to HP (ignoring shield).
 */
export function tickDotDamageSync(entity) {
    const ticks = [];
    if (!entity?.status) return ticks;
    for (const effect of [...entity.status]) {
        if (effect.type === "burn" || effect.type === "poison") {
            const damage = effect.value ?? 0;
            entity.health = Math.max(0, entity.health - damage);
            effect.duration -= 1;
            ticks.push({ type: effect.type, damage });
        }
    }
    entity.status = entity.status.filter(
        e => (e.type !== "burn" && e.type !== "poison") || e.duration > 0
    );
    return ticks;
}

/**
 * Decrement duration of attack_up / weaken (on hero) and attack_down (on enemy).
 */
export function decrementAttackStatuses(player, enemy, { skipPlayerWeaken = false } = {}) {
    if (player?.status) {
        const playerTypes = new Set(["attack_up"]);
        if (!skipPlayerWeaken) {
            playerTypes.add("weaken");
        }
        player.status.forEach(effect => {
            if (playerTypes.has(effect.type) && typeof effect.duration === "number") {
                effect.duration -= 1;
            }
        });
        player.status = player.status.filter(
            effect => !playerTypes.has(effect.type) || effect.duration > 0
        );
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
