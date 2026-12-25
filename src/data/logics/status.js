import db from "../db.json";
import balance from "../balance.json";
import { gameState } from "../gameState.js";

const DURATION_EFFECT_TYPES = new Set([
    "burn",
    "poison",
    "attack_down",
    "attack_up",
    "weaken",
    "exposed",
    "scalded",
    "regen"
]);
const SCALED_VALUE_EFFECT_TYPES = new Set(["heal", "spGain", "break_shield"]);

function getDefaultDuration(type) {
    const ruleDur = balance.statusRules?.[type]?.defaultDuration;
    if (typeof ruleDur === "number") return ruleDur;
    return balance.statusDefaultDuration ?? 3;
}

export function isEntityPoisoned(entity) {
    return Boolean(entity?.status?.some(e => e.type === "poison"));
}

export function getPoisonHealMult() {
    return balance.statusRules?.poison?.healMult ?? 0.5;
}

export function isEffectAllowedByRules(effect, rules = null) {
    if (!effect) return false;
    if (!rules) return true;
    if (effect.type === "heal") return rules.allowHealing !== false;
    if (effect.type === "regen") {
        return rules.allowRegen !== false &&
            (!Array.isArray(rules.allowedStatuses) || rules.allowedStatuses.includes("regen"));
    }
    if (effect.type === "cleanse") return rules.allowCleanse !== false;
    if (effect.type === "ward") {
        return rules.allowWard !== false &&
            (!Array.isArray(rules.allowedStatuses) || rules.allowedStatuses.includes("ward"));
    }
    if (effect.type === "spGain" || effect.type === "break_shield") return true;
    if (Array.isArray(rules.allowedStatuses)) {
        return rules.allowedStatuses.includes(effect.type);
    }
    return true;
}

/**
 * Look up an element reaction for an unordered (core, particle) pair.
 * Same-element pairs return null (handled as Resonance).
 * Respects level rules.allowedReactions when provided.
 */
export function getReaction(core, particle, rules = null) {
    const coreEl = core ? db.core?.[core]?.element : null;
    const particleEl = particle ? db.particle?.[particle]?.element : null;
    if (!coreEl || !particleEl || coreEl === particleEl) return null;

    const reactions = balance.reactions || {};
    for (const [id, cfg] of Object.entries(reactions)) {
        const els = cfg?.elements;
        if (!Array.isArray(els) || els.length !== 2) continue;
        if (
            (els[0] === coreEl && els[1] === particleEl) ||
            (els[1] === coreEl && els[0] === particleEl)
        ) {
            if (rules && Array.isArray(rules.allowedReactions) && !rules.allowedReactions.includes(id)) {
                return null;
            }
            return { id, ...cfg };
        }
    }
    return null;
}

export const addOrRefresh = (state, effect, { charged = false, forceRefresh = false, target = null } = {}) => {
    if (!state) return null;
    if (!Array.isArray(state.status)) state.status = [];

    const scaledEffect = { ...effect };
    if (Array.isArray(effect.removes)) {
        scaledEffect.removes = [...effect.removes];
    }
    if (charged) {
        if (SCALED_VALUE_EFFECT_TYPES.has(scaledEffect.type) && typeof scaledEffect.value === "number") {
            scaledEffect.value = Math.round(scaledEffect.value * balance.charge.effectMult);
        }
        if (DURATION_EFFECT_TYPES.has(scaledEffect.type)) {
            const baseDuration = scaledEffect.duration ?? getDefaultDuration(scaledEffect.type);
            scaledEffect.duration = baseDuration + balance.charge.durationBonus;
        }
    }

    const isHero = target ? target === "hero" : scaledEffect.for === "hero";
    const existing = state.status.find(e => e.type === scaledEffect.type);

    if (scaledEffect.type === "poison") {
        const duration = scaledEffect.duration ?? getDefaultDuration("poison");
        const maxStacks = isHero
            ? (balance.statusRules?.poison?.maxStacksHero ?? 2)
            : (balance.statusRules?.poison?.maxStacksEnemy ?? 3);
        if (existing) {
            const prevStacks = existing.stacks ?? 1;
            existing.stacks = Math.min(maxStacks, prevStacks + 1);
            existing.value = forceRefresh
                ? scaledEffect.value
                : Math.max(existing.value ?? 0, scaledEffect.value ?? 0);
            existing.duration = Math.max(existing.duration ?? 0, duration);
            return {
                type: "poison",
                value: existing.value,
                stacks: existing.stacks,
                duration: existing.duration,
                stacked: existing.stacks > prevStacks,
                refreshed: true
            };
        }
        const entry = { ...scaledEffect, stacks: 1, duration };
        state.status.push(entry);
        return {
            type: "poison",
            value: entry.value,
            stacks: 1,
            duration: entry.duration,
            stacked: false,
            refreshed: false
        };
    }

    if (DURATION_EFFECT_TYPES.has(scaledEffect.type)) {
        const duration = scaledEffect.duration ?? getDefaultDuration(scaledEffect.type);
        if (existing) {
            if (forceRefresh) {
                existing.value = scaledEffect.value;
                existing.duration = duration;
                if (scaledEffect.type === "burn") {
                    delete existing.doubled;
                }
            } else {
                existing.value = Math.max(existing.value ?? 0, scaledEffect.value ?? 0);
                existing.duration = Math.max(existing.duration ?? 0, duration);
            }
            return {
                type: existing.type,
                value: existing.value,
                duration: existing.duration,
                refreshed: true
            };
        }
        const entry = { ...scaledEffect, duration };
        state.status.push(entry);
        return {
            type: entry.type,
            value: entry.value,
            duration: entry.duration,
            refreshed: false
        };
    }

    if (scaledEffect.type === "mired") {
        if (existing) {
            return { type: "mired", value: existing.value, refreshed: true };
        }
        const entry = {
            ...scaledEffect,
            value: scaledEffect.value ?? balance.statusRules?.mired?.damageMult ?? 0.5
        };
        state.status.push(entry);
        return { type: "mired", value: entry.value, refreshed: false };
    }

    if (existing) {
        if (scaledEffect.type === "cleanse" && Array.isArray(scaledEffect.removes)) {
            existing.removes = Array.from(new Set([...(existing.removes || []), ...scaledEffect.removes]));
        } else if (scaledEffect.value) {
            existing.value = (existing.value ?? 0) + scaledEffect.value;
        }
        return { type: existing.type, value: existing.value, refreshed: true };
    }

    state.status.push({ ...scaledEffect });
    return { type: scaledEffect.type, value: scaledEffect.value, refreshed: false };
};

/**
 * Apply pre-damage reaction effects (Steam cleanses hero before damage calc).
 */
export function applyReactionPreDamage(player, reaction) {
    const cleansed = [];
    if (!reaction || reaction.id !== "steam" || !Array.isArray(player?.status)) {
        return { cleansed };
    }
    const toRemove = new Set(reaction.cleanses || ["burn", "poison", "weaken"]);
    player.status = player.status.filter(e => {
        if (toRemove.has(e.type)) {
            cleansed.push(e.type);
            return false;
        }
        return true;
    });
    return { cleansed };
}

/**
 * Apply post-damage reaction effects on the enemy.
 */
export function applyReactionPostDamage(player, enemy, reaction, { charged = false } = {}) {
    if (!reaction || !enemy) {
        return { applied: [], doubled: false };
    }
    if (!Array.isArray(enemy.status)) enemy.status = [];

    if (reaction.id === "wildfire") {
        const minVal = reaction.minBurnValue ?? 8;
        const minDur = reaction.minBurnDuration ?? 2;
        const mult = reaction.burnMult ?? 2;
        const dur = minDur + (charged ? (balance.charge?.durationBonus ?? 0) : 0);

        let burn = enemy.status.find(e => e.type === "burn");
        if (!burn) {
            burn = { type: "burn", value: minVal, duration: dur, for: "enemy" };
            enemy.status.push(burn);
        } else {
            burn.value = Math.max(burn.value ?? 0, minVal);
            burn.duration = Math.max(burn.duration ?? 0, dur);
        }

        let doubled = false;
        if (!burn.doubled) {
            burn.value = Math.round((burn.value ?? minVal) * mult);
            burn.doubled = true;
            doubled = true;
        }

        return {
            applied: ["burn"],
            doubled,
            value: burn.value,
            duration: burn.duration
        };
    }

    if (reaction.id === "sandstorm") {
        addOrRefresh(
            enemy,
            {
                type: "exposed",
                value: reaction.exposedValue ?? balance.statusRules?.exposed?.absorptionPenalty ?? 0.2,
                duration: reaction.exposedDuration ?? balance.statusRules?.exposed?.defaultDuration ?? 2,
                for: "enemy"
            },
            { charged, target: "enemy" }
        );
        enemy._exposedAppliedThisTurn = true;
        return { applied: ["exposed"], doubled: false };
    }

    if (reaction.id === "mire") {
        addOrRefresh(
            enemy,
            {
                type: "mired",
                value: balance.statusRules?.mired?.damageMult ?? reaction.miredMult ?? 0.5,
                for: "enemy"
            },
            { target: "enemy" }
        );
        return { applied: ["mired"], doubled: false };
    }

    if (reaction.id === "steam") {
        addOrRefresh(
            enemy,
            {
                type: "scalded",
                duration: reaction.scaldedDuration ?? balance.statusRules?.scalded?.defaultDuration ?? 2,
                for: "enemy"
            },
            { charged, target: "enemy" }
        );
        return { applied: ["scalded"], doubled: false };
    }

    return { applied: [], doubled: false };
}

const ImmediateEffects = {
    heal: async (state, effect, feed, options = {}) => {
        const poisoned = isEntityPoisoned(state);
        const amount = poisoned
            ? Math.round((effect.value ?? 0) * getPoisonHealMult())
            : (effect.value ?? 0);
        const label = poisoned ? `Heal +${amount} (PSN)` : `Heal + ${amount}`;
        if (feed?.AddHealing) await feed.AddHealing(label);
        const maxHP = state.maxHP ?? balance.playerMaxHealth;
        const hpBefore = state.health;
        state.health = Math.min(maxHP, state.health + amount);
        const healed = state.health - hpBefore;
        const allowWard = options?.rules ? options.rules.allowWard !== false : true;
        if (healed >= 1 && allowWard && balance.healWard) {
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
        return { type: "heal", amount, healed, reducedByPoison: poisoned };
    },
    spGain: async (state, effect, feed) => {
        if (feed?.AddHealing) await feed.AddHealing("SP + " + effect.value);
        const maxShield = state.maxShield ?? balance.playerMaxShield;
        state.shield = Math.min(maxShield, state.shield + effect.value);
        return { type: "spGain", amount: effect.value };
    },
    break_shield: async (state, effect, feed) => {
        if (feed?.AddDamage) await feed.AddDamage("SP -" + effect.value);
        state.shield = Math.max(0, state.shield - effect.value);
        return { type: "break_shield", amount: effect.value };
    },
    cleanse: async (state, effect, feed) => {
        const toRemove = new Set(effect.removes || []);
        if (toRemove.size === 0 || !Array.isArray(state.status)) return { type: "cleanse", cleansed: [] };
        const cleansed = [];
        state.status = state.status.filter(e => {
            if (e !== effect && toRemove.has(e.type)) {
                cleansed.push(e.type);
                return false;
            }
            return true;
        });
        if (cleansed.length > 0 && feed?.AddHealing) {
            await feed.AddHealing("Cleanse!");
        }
        return { type: "cleanse", cleansed };
    }
};

const DotEffects = {
    burn: async (state, effect, feed) => {
        const damage = effect.value ?? 0;
        const before = state.health ?? 0;
        state.health = Math.max(0, before - damage);
        gameState.recordHealthLoss(state, "burn", Math.max(0, before - state.health));
        if (feed?.AddDamage) await feed.AddDamage("Burn - " + damage);
        effect.duration--;
    },
    poison: async (state, effect, feed) => {
        const damage = (effect.value ?? 0) * (effect.stacks ?? 1);
        const before = state.health ?? 0;
        state.health = Math.max(0, before - damage);
        gameState.recordHealthLoss(state, "poison", Math.max(0, before - state.health));
        if (feed?.AddDamage) await feed.AddDamage("Poison - " + damage);
        effect.duration--;
    }
};

export async function updateStatus(strikerStatus, enemyStatus, beam, options = {}) {
    const core1 = beam?.core ? db.core[beam.core] : null;
    const particle1 = beam?.particle ? db.particle[beam.particle] : null;
    const filter = typeof options.filter === "function" ? options.filter : null;

    // Only one instant heal per beam (keep the largest value across core and particle)
    const rules = options.rules || null;
    const combined = [
        ...(core1?.effect || []),
        ...(particle1?.effect || [])
    ]
        .filter(effect => isEffectAllowedByRules(effect, rules))
        .filter(effect => !filter || filter(effect));

    let bestHeroHeal = null;
    for (const effect of combined) {
        if (effect.for === "hero" && effect.type === "heal") {
            if (!bestHeroHeal || (effect.value ?? 0) > (bestHeroHeal.value ?? 0)) {
                bestHeroHeal = effect;
            }
        }
    }

    const applied = [];
    combined.forEach(effect => {
        if (effect.for === "hero" && effect.type === "heal" && effect !== bestHeroHeal) {
            return;
        }
        const targetSide = effect.for === "hero" ? "hero" : "enemy";
        const owner = targetSide === "hero" ? strikerStatus : enemyStatus;
        const res = addOrRefresh(owner, effect, { ...options, target: targetSide });
        if (res) {
            applied.push({ target: targetSide, ...res });
        }
    });
    return applied;
}

async function runEffectsMap(statusOwner, effectsMap, feed, options = {}) {
    const events = [];
    if (!statusOwner?.status) return events;
    for (const effect of [...statusOwner.status]) {
        const handler = effectsMap[effect.type];
        if (handler) {
            const info = await handler(statusOwner, effect, feed, options);
            if (info) events.push(info);
            if (effect.duration === undefined || effect.duration <= 0) {
                statusOwner.status = statusOwner.status.filter(e => e !== effect);
            }
        }
    }
    return events;
}

export async function applyImmediateEffects(strikerStatus, enemyStatus, heroFeed, enemyFeed, options = {}) {
    const heroEvents = strikerStatus ? await runEffectsMap(strikerStatus, ImmediateEffects, heroFeed, options) : [];
    const enemyEvents = enemyStatus ? await runEffectsMap(enemyStatus, ImmediateEffects, enemyFeed, options) : [];
    return { heroEvents, enemyEvents };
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
 * Apply elemental enemy status attack on player (every Nth actual hit / hex move).
 */
export function applyEnemyStatusAttack(player, enemy, rules = null) {
    if (rules && rules.allowEnemyStatuses === false) return null;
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

    if (rules && Array.isArray(rules.allowedStatuses) && !rules.allowedStatuses.includes(template.type)) {
        return null;
    }

    const res = addOrRefresh(player, template, { forceRefresh: true, target: "hero" });
    return { ...template, ...(res || {}) };
}

/**
 * Synchronously tick burn and poison DOT effects straight to HP (ignoring shield).
 */
export function tickDotDamageSync(entity) {
    const ticks = [];
    if (!entity?.status) return ticks;
    for (const effect of [...entity.status]) {
        if (effect.type === "burn" || effect.type === "poison") {
            const stacks = effect.type === "poison" ? (effect.stacks ?? 1) : 1;
            const damage = (effect.value ?? 0) * stacks;
            const before = entity.health ?? 0;
            entity.health = Math.max(0, before - damage);
            gameState.recordHealthLoss(entity, effect.type, Math.max(0, before - entity.health));
            effect.duration -= 1;
            ticks.push({
                type: effect.type,
                damage,
                stacks,
                doubled: Boolean(effect.doubled),
                expired: effect.duration <= 0
            });
        }
    }
    entity.status = entity.status.filter(
        e => (e.type !== "burn" && e.type !== "poison") || e.duration > 0
    );
    return ticks;
}

/**
 * Synchronously tick Regen on an entity (does NOT grant Ward; reduced 50% when poisoned).
 */
export function tickRegenSync(entity, { poisoned = null } = {}) {
    const ticks = [];
    if (!entity?.status) return ticks;
    const isPoisoned = poisoned === null ? isEntityPoisoned(entity) : Boolean(poisoned);
    const maxHP = entity.maxHP ?? balance.playerMaxHealth;

    for (const effect of [...entity.status]) {
        if (effect.type === "regen") {
            const raw = effect.value ?? balance.statusRules?.regen?.defaultValue ?? 4;
            const amount = isPoisoned ? Math.round(raw * getPoisonHealMult()) : raw;
            const before = entity.health ?? 0;
            entity.health = Math.min(maxHP, before + amount);
            const healed = entity.health - before;
            effect.duration -= 1;
            ticks.push({
                type: "regen",
                amount,
                healed,
                reducedByPoison: isPoisoned,
                expired: effect.duration <= 0
            });
        }
    }
    entity.status = entity.status.filter(e => e.type !== "regen" || e.duration > 0);
    return ticks;
}

/**
 * Decrement timed turn statuses at end of enemy turn.
 * Skips freshly applied weaken (hero) and freshly applied exposed (enemy) so they last their full duration.
 */
export function decrementTurnStatuses(player, enemy, { skipPlayerWeaken = false, skipEnemyExposed = false } = {}) {
    const expiredHero = [];
    const expiredEnemy = [];

    if (player?.status) {
        const playerTypes = new Set(["attack_up"]);
        if (!skipPlayerWeaken) {
            playerTypes.add("weaken");
        }
        player.status.forEach(effect => {
            if (playerTypes.has(effect.type) && typeof effect.duration === "number") {
                effect.duration -= 1;
                if (effect.duration <= 0) expiredHero.push(effect.type);
            }
        });
        player.status = player.status.filter(
            effect => !playerTypes.has(effect.type) || effect.duration > 0
        );
    }
    if (enemy?.status) {
        const enemyTypes = new Set(["attack_down", "scalded"]);
        if (!skipEnemyExposed) {
            enemyTypes.add("exposed");
        }
        enemy.status.forEach(effect => {
            if (enemyTypes.has(effect.type) && typeof effect.duration === "number") {
                effect.duration -= 1;
                if (effect.duration <= 0) expiredEnemy.push(effect.type);
            }
        });
        enemy.status = enemy.status.filter(
            effect => !enemyTypes.has(effect.type) || effect.duration > 0
        );
        enemy._exposedAppliedThisTurn = false;
    }

    return { expiredHero, expiredEnemy };
}

export const decrementAttackStatuses = decrementTurnStatuses;
