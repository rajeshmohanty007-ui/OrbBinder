import db from "../db.json";
import balance from "../balance.json";
import { gameState } from "../gameState.js";
import {
    applyEnemyStatusAttack,
    decrementTurnStatuses,
    getPoisonHealMult,
    getReaction,
    isEntityPoisoned,
    tickDotDamageSync,
    tickRegenSync
} from "./status";

/**
 * Look up the elemental damage multiplier for attackerElement vs defenderElement.
 * Defaults to 1 if either element is missing or invalid.
 */
export function getElementMultiplier(attackerElement, defenderElement) {
    const row = balance.elementMatrix?.[attackerElement];
    if (!row || !Object.prototype.hasOwnProperty.call(row, defenderElement)) {
        return 1;
    }
    return row[defenderElement];
}

/**
 * Compute legacy tier directly from balance.legacy config (no hardcoded UI thresholds):
 * - Tier 0: count <= 0 (no bonus)
 * - Tier 1: 1 <= count <= threshold (linear +linearRate per stack)
 * - Tier 2: count > threshold (exponential growth^...)
 */
export function getLegacyTier(count = 0) {
    const threshold = balance.legacy?.threshold ?? 5;
    if (count <= 0) return 0;
    if (count <= threshold) return 1;
    return 2;
}

/**
 * Compute raw legacy multiplier for counter n.
 */
export function getLegacyMultiplier(n = 0) {
    const { linearRate, threshold, growth } = balance.legacy;
    if (n <= threshold) {
        return 1 + linearRate * n;
    }
    const baseAtThreshold = 1 + linearRate * threshold;
    return baseAtThreshold * Math.pow(growth, n - threshold);
}

/**
 * Compute effective legacy multiplier for a beam of coreElement against enemyElement.
 * Divides if the enemy's element beats the beam's element (full strength).
 * When it is a bonus against elite or boss tiers, dampens the bonus above 1.0.
 */
export function getBeamLegacyMultiplier(coreElement, enemyElement, legacy = {}, enemyTier = null) {
    if (!coreElement) return 1;
    const n = legacy[coreElement] ?? 0;
    const raw = getLegacyMultiplier(n);
    if (raw === 1) return 1;
    const enemyBeatsBeam = getElementMultiplier(enemyElement, coreElement) === 1.5;
    if (enemyBeatsBeam) {
        return 1 / raw;
    }
    const dampen = (enemyTier === "elite" || enemyTier === "boss")
        ? (balance.legacy?.eliteBossDampen ?? 1)
        : 1;
    return 1 + (raw - 1) * dampen;
}

/**
 * Compute dynamic shield absorption fraction clamped between lowerLimit and upperLimit.
 */
export function getDynamicAbsorbFraction(currentShield = 0, maxShield = 0, tweak = 0, maxUpper = null) {
    const { lowerLimit, upperLimit } = balance.shieldAbsorption;
    const ratio = maxShield > 0 ? currentShield / maxShield : 0;
    const effectiveUpper = maxUpper !== null ? maxUpper : upperLimit;
    return Math.max(lowerLimit, Math.min(effectiveUpper, ratio + tweak));
}

/**
 * Roll a special turn (surge / ward) if turnInFight >= special.startTurn.
 */
export function rollSpecialTurn(turnInFight, rng = Math.random, rules = null) {
    if (rules && rules.allowSpecialTurns === false) return null;
    if (turnInFight < balance.special.startTurn) return null;
    const elements = Object.keys(balance.elementMatrix);
    const element = elements[Math.floor(rng() * elements.length)];
    const r = rng();
    if (r < balance.special.surgeChance) {
        return { type: "surge", element };
    }
    if (r < balance.special.surgeChance + balance.special.wardChance) {
        return { type: "ward", element };
    }
    return null;
}

/**
 * Compute full beam damage breakdown and dynamic enemy shield/HP split.
 */
export function calculateBeamDamage({
    core,
    particle,
    playerStatus = [],
    enemy = {},
    charged = false,
    stanceCounter = 0,
    specialTurn = null,
    legacy = {},
    rules = null
}) {
    const coreData = core ? db.core[core] : null;
    if (!coreData) {
        return {
            core: core ?? null,
            particle: particle ?? null,
            base: 0,
            particleBonus: 0,
            resonance: false,
            reaction: null,
            exposed: false,
            attackUp: false,
            weakened: false,
            charged: Boolean(charged),
            stance: stanceCounter > 0,
            special: specialTurn ? `${specialTurn.type}:${specialTurn.element}` : "none",
            legacyN: 0,
            legacyMult: 1,
            resistMult: 1,
            elementMult: 1,
            absorbFraction: balance.shieldAbsorption.lowerLimit,
            final: 0,
            shieldDmg: 0,
            hpDmg: 0
        };
    }

    const particleData = particle ? db.particle[particle] : null;

    const base = coreData.damage;
    const particleBonus = particleData?.damage ? base * (particleData.damage / 100) : 0;

    let sub = base + particleBonus;

    const resonance = Boolean(particleData && particleData.element === coreData.element);
    if (resonance) {
        sub *= balance.resonanceMultiplier;
    }

    const attackUpEffect = playerStatus.find(e => e.type === "attack_up");
    const attackUp = Boolean(attackUpEffect);
    if (attackUpEffect) {
        sub *= (1 + attackUpEffect.value / 100);
    }

    const weakenEffect = playerStatus.find(e => e.type === "weaken");
    const weakened = Boolean(weakenEffect);
    if (weakenEffect) {
        sub *= weakenEffect.value;
    }

    if (charged) {
        sub *= balance.charge.damageMult;
    }

    const stance = stanceCounter > 0;
    if (stance) {
        sub *= balance.lastStance.damageMult;
    }

    const elementMult = getElementMultiplier(coreData.element, enemy.element);
    let mult = elementMult;

    const isResistant = Boolean(
        enemy.resistSet &&
        (typeof enemy.resistSet.has === "function"
            ? enemy.resistSet.has(coreData.element)
            : Array.isArray(enemy.resistSet) && enemy.resistSet.includes(coreData.element))
    );
    const resistMult = isResistant ? balance.enemy.resistMult : 1;
    mult *= resistMult;

    const allowLegacy = rules ? rules.allowLegacy !== false : true;
    const legacyN = allowLegacy ? (legacy[coreData.element] ?? 0) : 0;
    const legacyMult = allowLegacy
        ? getBeamLegacyMultiplier(coreData.element, enemy.element, legacy, enemy.tier)
        : 1;
    mult *= legacyMult;

    let specialMult = 1;
    const allowSpecial = rules ? rules.allowSpecialTurns !== false : true;
    if (allowSpecial && specialTurn && specialTurn.element === coreData.element) {
        specialMult = specialTurn.type === "surge" ? balance.special.surgeMult : balance.special.wardMult;
    }
    mult *= specialMult;

    const final = Math.round(sub * mult);
    const enemyShield = enemy.shield ?? 0;
    const enemyMaxShield = enemy.maxShield ?? enemyShield;
    const baseline = balance.shieldAbsorption.baseline;
    const enemyTweak = (enemy.absorption ?? baseline) - baseline;
    const variantBonus = enemy.variantConfig?.absorptionBonus ?? 0;
    const effectiveUpper = Math.min(
        balance.enemy.maxAbsorption,
        balance.shieldAbsorption.upperLimit + variantBonus
    );
    const isExposed = Boolean(enemy.status?.some(e => e.type === "exposed"));
    const exposedPenalty = isExposed
        ? (balance.statusRules?.exposed?.absorptionPenalty ?? 0.2)
        : 0;
    const baseAbsorbFraction = getDynamicAbsorbFraction(enemyShield, enemyMaxShield, enemyTweak, effectiveUpper);
    const absorbFraction = exposedPenalty > 0
        ? Math.max(balance.shieldAbsorption.lowerLimit, Math.min(effectiveUpper, baseAbsorbFraction - exposedPenalty))
        : baseAbsorbFraction;
    const reaction = getReaction(core, particle, rules);
    const baseShieldDmg = Math.min(enemyShield, Math.round(final * absorbFraction));
    const hpDmg = final - baseShieldDmg;
    const shieldDmg = reaction?.id === "sandstorm"
        ? Math.min(enemyShield, Math.round(baseShieldDmg * (reaction.shieldDamageMult ?? 2)))
        : baseShieldDmg;

    return {
        core: core ?? null,
        particle: particle ?? null,
        base,
        particleBonus,
        resonance,
        reaction,
        exposed: isExposed,
        attackUp,
        weakened,
        charged: Boolean(charged),
        stance,
        special: specialTurn ? `${specialTurn.type}:${specialTurn.element}` : "none",
        legacyN,
        legacyMult,
        resistMult,
        elementMult,
        absorbFraction,
        final,
        baseShieldDmg,
        shieldDmg,
        hpDmg
    };
}

/**
 * Compute enemy turn phase and attack damage including enrage, variant cycle,
 * attack_down, chargeTurn, Last Stance, and dynamic player shield absorption.
 */
export function calculateEnemyAttack({
    attack,
    turnInFight = 1,
    enemyStatus = [],
    playerShield = 0,
    playerMaxShield = balance.playerMaxShield,
    phaseMult = 1,
    chargeTurn = false,
    stanceCounter = 0,
    wardMult = 1,
    miredMult = 1,
    enrageStartTurn = balance.enrageStartTurn
}) {
    const enrage = (enrageStartTurn === null || enrageStartTurn === false || !Number.isFinite(Number(enrageStartTurn)))
        ? 1
        : 1 + balance.enragePerTurn * Math.max(0, turnInFight - Number(enrageStartTurn));
    let dmg = attack * enrage * phaseMult;

    const attackDownEffect = enemyStatus.find(e => e.type === "attack_down");
    const attackDown = Boolean(attackDownEffect);
    if (attackDownEffect) {
        dmg *= (1 - attackDownEffect.value / 100);
    }

    let takenMult = 1;
    if (chargeTurn) {
        takenMult *= balance.charge.damageTakenMult;
    }
    if (stanceCounter > 0) {
        takenMult *= balance.lastStance.damageTakenMult;
    }
    if (wardMult < 1) {
        takenMult *= wardMult;
    }
    if (miredMult < 1) {
        takenMult *= miredMult;
    }
    const minFloor = balance.healWard?.floor ?? 0.35;
    if (takenMult < minFloor) {
        takenMult = minFloor;
    }
    dmg *= takenMult;

    dmg = Math.round(dmg);
    const absorbFraction = getDynamicAbsorbFraction(playerShield, playerMaxShield);
    const shDmg = Math.min(playerShield, Math.round(dmg * absorbFraction));
    const hpDmg = dmg - shDmg;

    return {
        attack,
        enrage,
        attackDown,
        absorbFraction,
        dmg,
        shDmg,
        hpDmg
    };
}

function triggerLastStanceIfNeeded(player) {
    const maxHP = player.maxHP ?? balance.playerMaxHealth;
    const threshold = maxHP * balance.lastStance.hpThresholdPct;
    if (player.health <= threshold && !player.stanceUsed) {
        player.stanceUsed = true;
        if (player.health <= 0) {
            player.health = 1;
        }
        player.stanceCounter = balance.lastStance.durationPlayerTurns + 1;
        return true;
    }
    return false;
}

/**
 * Return the next move name in an enemy's `moves` rotation, or null for legacy enemies.
 */
export function getNextMove(enemy) {
    if (!enemy?.moves?.length) return null;
    return enemy.moves[(enemy.turnK ?? 0) % enemy.moves.length];
}

function finalizeEnemyTurnStatuses({
    player,
    enemy,
    triggeredLastStance,
    appliedWeakenThisTurn,
    heroPoisonedAtStart = false,
    miredTriggered = false,
    wardTriggered = false
}) {
    const skipEnemyExposed = Boolean(enemy?._exposedAppliedThisTurn);
    const { expiredHero, expiredEnemy } = decrementTurnStatuses(player, enemy, {
        skipPlayerWeaken: appliedWeakenThisTurn,
        skipEnemyExposed
    });

    const playerDotTicks = tickDotDamageSync(player);
    for (const tick of playerDotTicks) {
        if (tick.expired) expiredHero.push(tick.type);
    }
    const healthBeforeClamp = player.health;
    if (triggeredLastStance) {
        player.health = Math.max(1, player.health);
    } else if (playerDotTicks.length > 0 && triggerLastStanceIfNeeded(player)) {
        triggeredLastStance = true;
    }
    const clampedRestored = Math.max(0, player.health - healthBeforeClamp);
    if (clampedRestored > 0) {
        gameState.adjustHealthLossForClamp(player, clampedRestored);
    }

    const playerRegenTicks = tickRegenSync(player, { poisoned: heroPoisonedAtStart });
    for (const tick of playerRegenTicks) {
        if (tick.expired) expiredHero.push(tick.type);
    }

    if ((player.stanceCounter ?? 0) > 0) {
        player.stanceCounter -= 1;
    }
    player.chargeTurn = false;
    if (Array.isArray(player.status)) {
        const hadWard = player.status.some(e => e.type === "ward");
        if (hadWard) {
            player.status = player.status.filter(e => e.type !== "ward");
            if (!wardTriggered) expiredHero.push("ward");
        }
    }
    if (miredTriggered && Array.isArray(enemy?.status)) {
        enemy.status = enemy.status.filter(e => e.type !== "mired");
    }

    return { playerDotTicks, playerRegenTicks, triggeredLastStance, expiredHero, expiredEnemy };
}

function executeMoveTurnLogic({ player, enemy, turnInFight, enemyDotTicks, rules = null }) {
    enemy.turnK = (enemy.turnK ?? 0) + 1;
    const move = enemy.moves[(enemy.turnK - 1) % enemy.moves.length];
    const moveCfg = balance.enemyMoves?.[move] ?? {};
    const variantCfg = enemy.variantConfig ?? balance.variants?.[enemy.variant || "grunt"] ?? {};
    const effectiveEnrageStart = rules && Object.prototype.hasOwnProperty.call(rules, "enrageStartTurn")
        ? rules.enrageStartTurn
        : balance.enrageStartTurn;

    const hadChargeTurn = Boolean(player.chargeTurn);
    const hadStance = (player.stanceCounter ?? 0) > 0;
    const wardEntry = player.status?.find(e => e.type === "ward");
    const wardMult = wardEntry?.value ?? 1;
    const hitList = Array.isArray(moveCfg.hits) ? moveCfg.hits : [];
    const wardTriggered = Boolean(wardEntry && hitList.length > 0);
    const miredEntry = enemy.status?.find(e => e.type === "mired");
    const miredMult = miredEntry ? (miredEntry.value ?? balance.statusRules?.mired?.damageMult ?? 0.5) : 1;
    const miredTriggered = Boolean(miredEntry && hitList.length > 0);
    const isScalded = Boolean(enemy.status?.some(e => e.type === "scalded"));
    const enemyPoisoned = isEntityPoisoned(enemy);
    const heroPoisonedAtStart = isEntityPoisoned(player);
    let scaldedBlocked = false;
    let leechReducedByPoison = false;

    let attacking = hitList.length > 0;
    let heavyWeak = "none";
    let enrage = (effectiveEnrageStart === null || effectiveEnrageStart === false || !Number.isFinite(Number(effectiveEnrageStart)))
        ? 1
        : 1 + balance.enragePerTurn * Math.max(0, turnInFight - Number(effectiveEnrageStart));
    let attackDown = Boolean(enemy.status?.some(e => e.type === "attack_down"));
    let absorbFraction = balance.shieldAbsorption.lowerLimit;
    let dmg = 0;
    let shDmg = 0;
    let hpDmg = 0;
    const hits = [];
    let triggeredLastStance = false;
    let appliedPlayerStatus = null;
    let appliedWeakenThisTurn = false;
    let leechHeal = 0;
    let chargeShieldGain = 0;
    let guardShieldGain = 0;

    if (attacking) {
        let moveMult = 1;
        if (moveCfg.heavy) {
            if (enemy.weakNext) {
                moveMult = balance.enemy.staggerWeakMult;
                enemy.weakNext = false;
                heavyWeak = "weak";
            } else {
                moveMult = enemy.heavyMult ?? balance.enemy.heavyMult;
                heavyWeak = "heavy";
            }
            enemy.charging = false;
        }

        for (const hitEntry of hitList) {
            const atkResult = calculateEnemyAttack({
                attack: enemy.attack ?? 0,
                turnInFight,
                enemyStatus: enemy.status ?? [],
                playerShield: player.shield,
                playerMaxShield: player.maxShield ?? balance.playerMaxShield,
                phaseMult: hitEntry * moveMult,
                chargeTurn: hadChargeTurn,
                stanceCounter: player.stanceCounter ?? 0,
                wardMult,
                miredMult,
                enrageStartTurn: effectiveEnrageStart
            });
            enrage = atkResult.enrage;
            attackDown = atkResult.attackDown;
            absorbFraction = atkResult.absorbFraction;

            const hitDmg = atkResult.dmg;
            const hitShDmg = moveCfg.bypassShield ? 0 : atkResult.shDmg;
            const hitHpDmg = moveCfg.bypassShield ? atkResult.dmg : atkResult.hpDmg;

            const hpBefore = player.health;
            player.shield = Math.max(0, player.shield - hitShDmg);
            player.health = Math.max(0, player.health - hitHpDmg);

            if (triggerLastStanceIfNeeded(player)) {
                triggeredLastStance = true;
            }

            gameState.recordHealthLoss(player, "general", Math.max(0, hpBefore - player.health));

            hits.push({ dmg: hitDmg, shDmg: hitShDmg, hpDmg: hitHpDmg });
            dmg += hitDmg;
            shDmg += hitShDmg;
            hpDmg += hitHpDmg;
        }

        if (moveCfg.applyStatus) {
            appliedPlayerStatus = applyEnemyStatusAttack(player, enemy, rules);
            if (appliedPlayerStatus?.type === "weaken") {
                appliedWeakenThisTurn = true;
            }
        }

        if (variantCfg.leechPct) {
            if (isScalded) {
                leechHeal = 0;
                scaldedBlocked = true;
            } else {
                let rawLeech = Math.round(dmg * variantCfg.leechPct);
                if (enemyPoisoned) {
                    rawLeech = Math.round(rawLeech * getPoisonHealMult());
                    leechReducedByPoison = true;
                }
                leechHeal = rawLeech;
                enemy.health = Math.min(enemy.maxHP, enemy.health + leechHeal);
            }
        }
    } else if (moveCfg.shieldGainPct) {
        if (isScalded) {
            guardShieldGain = 0;
            scaldedBlocked = true;
        } else {
            guardShieldGain = Math.round((enemy.maxShield ?? 0) * moveCfg.shieldGainPct);
            enemy.shield = Math.min(enemy.maxShield ?? 0, (enemy.shield ?? 0) + guardShieldGain);
        }
    } else if (moveCfg.charge) {
        enemy.charging = true;
        heavyWeak = "charging";
        if (isScalded) {
            chargeShieldGain = 0;
            scaldedBlocked = true;
        } else {
            const minChargeShield = Math.round(
                (enemy.maxShield ?? 0) * (balance.enemy.strikerChargeShieldPct ?? 0.25)
            );
            const curShield = enemy.shield ?? 0;
            if (curShield < minChargeShield) {
                chargeShieldGain = minChargeShield - curShield;
                enemy.shield = minChargeShield;
            }
        }
    }

    let regen = 0;
    if (variantCfg.shieldRegenPct) {
        if (isScalded) {
            regen = 0;
            scaldedBlocked = true;
        } else {
            regen = Math.round(enemy.maxShield * variantCfg.shieldRegenPct);
            enemy.shield = Math.min(enemy.maxShield, enemy.shield + regen);
        }
    }

    const endStatuses = finalizeEnemyTurnStatuses({
        player,
        enemy,
        triggeredLastStance,
        appliedWeakenThisTurn,
        heroPoisonedAtStart,
        miredTriggered,
        wardTriggered
    });

    return {
        variant: enemy.variant || "grunt",
        move,
        hits,
        phase: move,
        heavyWeak,
        attacking,
        enemyDiedFromDot: false,
        enemyDotTicks,
        chargeShieldGain,
        guardShieldGain,
        chargeTurn: hadChargeTurn,
        stance: hadStance,
        wardTriggered,
        wardMult,
        miredTriggered,
        scaldedBlocked,
        leechReducedByPoison,
        triggeredLastStance: endStatuses.triggeredLastStance,
        leechHeal,
        regen,
        appliedPlayerStatus,
        playerDotTicks: endStatuses.playerDotTicks,
        playerRegenTicks: endStatuses.playerRegenTicks,
        expiredHeroStatuses: endStatuses.expiredHero,
        expiredEnemyStatuses: endStatuses.expiredEnemy,
        attack: enemy.attack ?? 0,
        enrage,
        attackDown,
        absorbFraction,
        dmg,
        shDmg,
        hpDmg
    };
}

/**
 * Execute full enemy turn order:
 * 0. Enemy burn/poison DOT ticks before enemy acts (unless handled pre-animation via skipEnemyDot)
 * 1. turnK += 1
 * 2. Moves branch (when enemy.moves?.length) OR legacy variant cycle (striker/tank/leech/etc.)
 * 3. Direct damage + status application + Last Stance check
 * 4. Leech heal & Tank shield regen
 * 5. Decrement attack_up / weaken (hero) and attack_down (enemy)
 * 6. Player burn/poison DOT ticks (straight to HP; clamped if Last Stance triggered this turn)
 * 7. Decrement stanceCounter, clear chargeTurn
 */
export function executeEnemyTurnLogic({ player, enemy, turnInFight = 1, skipEnemyDot = false, rules = null }) {
    const enemyDotTicks = skipEnemyDot ? [] : tickDotDamageSync(enemy);
    if ((enemy.health ?? 0) <= 0) {
        return {
            variant: enemy.variant || "grunt",
            move: null,
            hits: [],
            phase: "none",
            heavyWeak: "none",
            attacking: false,
            enemyDiedFromDot: true,
            enemyDotTicks,
            chargeShieldGain: 0,
            guardShieldGain: 0,
            chargeTurn: Boolean(player.chargeTurn),
            stance: (player.stanceCounter ?? 0) > 0,
            triggeredLastStance: false,
            leechHeal: 0,
            regen: 0,
            appliedPlayerStatus: null,
            playerDotTicks: [],
            attack: enemy.attack ?? 0,
            enrage: 1,
            attackDown: false,
            absorbFraction: balance.shieldAbsorption.lowerLimit,
            dmg: 0,
            shDmg: 0,
            hpDmg: 0
        };
    }

    if (enemy.moves?.length) {
        return executeMoveTurnLogic({ player, enemy, turnInFight, enemyDotTicks, rules });
    }

    enemy.turnK = (enemy.turnK ?? 0) + 1;
    const variantCfg = enemy.variantConfig ?? balance.variants?.[enemy.variant || "grunt"] ?? {};

    let attacking = true;
    let phaseMult = 1;
    const phase = variantCfg.cycle ? enemy.turnK % 3 : "normal";
    let heavyWeak = "none";
    let chargeShieldGain = 0;

    if (variantCfg.cycle) {
        if (phase === 1) {
            attacking = true;
            phaseMult = 1;
        } else if (phase === 2) {
            attacking = false;
            enemy.charging = true;
            heavyWeak = "charging";
            const minChargeShield = Math.round(
                (enemy.maxShield ?? 0) * (balance.enemy.strikerChargeShieldPct ?? 0.25)
            );
            const curShield = enemy.shield ?? 0;
            if (curShield < minChargeShield) {
                chargeShieldGain = minChargeShield - curShield;
                enemy.shield = minChargeShield;
            }
        } else if (enemy.charging) {
            attacking = true;
            phaseMult = balance.enemy.heavyMult;
            enemy.charging = false;
            heavyWeak = "heavy";
        } else if (enemy.weakNext) {
            attacking = true;
            phaseMult = balance.enemy.staggerWeakMult;
            enemy.weakNext = false;
            heavyWeak = "weak";
        }
    }

    const hadChargeTurn = Boolean(player.chargeTurn);
    const hadStance = (player.stanceCounter ?? 0) > 0;
    const wardEntry = player.status?.find(e => e.type === "ward");
    const wardMult = wardEntry?.value ?? 1;
    const miredEntry = enemy.status?.find(e => e.type === "mired");
    const miredMult = miredEntry ? (miredEntry.value ?? balance.statusRules?.mired?.damageMult ?? 0.5) : 1;
    const isScalded = Boolean(enemy.status?.some(e => e.type === "scalded"));
    const enemyPoisoned = isEntityPoisoned(enemy);
    const heroPoisonedAtStart = isEntityPoisoned(player);
    let scaldedBlocked = false;
    let leechReducedByPoison = false;

    let enrage = 1;
    let attackDown = false;
    let absorbFraction = balance.shieldAbsorption.lowerLimit;
    let dmg = 0;
    let shDmg = 0;
    let hpDmg = 0;
    let triggeredLastStance = false;
    let leechHeal = 0;
    let appliedPlayerStatus = null;
    let appliedWeakenThisTurn = false;
    const wardTriggered = Boolean(wardEntry && attacking);
    const miredTriggered = Boolean(miredEntry && attacking);

    if (variantCfg.cycle && phase === 2 && isScalded) {
        chargeShieldGain = 0;
        scaldedBlocked = true;
    }

    if (attacking) {
        const effectiveEnrageStart = rules && Object.prototype.hasOwnProperty.call(rules, "enrageStartTurn")
            ? rules.enrageStartTurn
            : balance.enrageStartTurn;
        const atkResult = calculateEnemyAttack({
            attack: enemy.attack ?? 0,
            turnInFight,
            enemyStatus: enemy.status ?? [],
            playerShield: player.shield,
            playerMaxShield: player.maxShield ?? balance.playerMaxShield,
            phaseMult,
            chargeTurn: hadChargeTurn,
            stanceCounter: player.stanceCounter ?? 0,
            wardMult,
            miredMult,
            enrageStartTurn: effectiveEnrageStart
        });
        enrage = atkResult.enrage;
        attackDown = atkResult.attackDown;
        absorbFraction = atkResult.absorbFraction;
        dmg = atkResult.dmg;
        shDmg = atkResult.shDmg;
        hpDmg = atkResult.hpDmg;

        const hpBefore = player.health;
        player.shield = Math.max(0, player.shield - shDmg);
        player.health = Math.max(0, player.health - hpDmg);

        if (triggerLastStanceIfNeeded(player)) {
            triggeredLastStance = true;
        }

        gameState.recordHealthLoss(player, "general", Math.max(0, hpBefore - player.health));

        enemy.hitCount = (enemy.hitCount ?? 0) + 1;
        if (enemy.hitCount % balance.enemyStatusAttacks.applyEveryNthHit === 0) {
            appliedPlayerStatus = applyEnemyStatusAttack(player, enemy, rules);
            if (appliedPlayerStatus?.type === "weaken") {
                appliedWeakenThisTurn = true;
            }
        }

        if (variantCfg.leechPct) {
            if (isScalded) {
                leechHeal = 0;
                scaldedBlocked = true;
            } else {
                let rawLeech = Math.round(dmg * variantCfg.leechPct);
                if (enemyPoisoned) {
                    rawLeech = Math.round(rawLeech * getPoisonHealMult());
                    leechReducedByPoison = true;
                }
                leechHeal = rawLeech;
                enemy.health = Math.min(enemy.maxHP, enemy.health + leechHeal);
            }
        }
    }

    let regen = 0;
    if (variantCfg.shieldRegenPct) {
        if (isScalded) {
            regen = 0;
            scaldedBlocked = true;
        } else {
            regen = Math.round(enemy.maxShield * variantCfg.shieldRegenPct);
            enemy.shield = Math.min(enemy.maxShield, enemy.shield + regen);
        }
    }

    const endStatuses = finalizeEnemyTurnStatuses({
        player,
        enemy,
        triggeredLastStance,
        appliedWeakenThisTurn,
        heroPoisonedAtStart,
        miredTriggered,
        wardTriggered
    });

    return {
        variant: enemy.variant || "grunt",
        move: null,
        hits: attacking ? [{ dmg, shDmg, hpDmg }] : [],
        phase,
        heavyWeak,
        attacking,
        enemyDiedFromDot: false,
        enemyDotTicks,
        chargeShieldGain,
        guardShieldGain: 0,
        chargeTurn: hadChargeTurn,
        stance: hadStance,
        wardTriggered,
        wardMult,
        miredTriggered,
        scaldedBlocked,
        leechReducedByPoison,
        triggeredLastStance: endStatuses.triggeredLastStance,
        leechHeal,
        regen,
        appliedPlayerStatus,
        playerDotTicks: endStatuses.playerDotTicks,
        playerRegenTicks: endStatuses.playerRegenTicks,
        expiredHeroStatuses: endStatuses.expiredHero,
        expiredEnemyStatuses: endStatuses.expiredEnemy,
        attack: enemy.attack ?? 0,
        enrage,
        attackDown,
        absorbFraction,
        dmg,
        shDmg,
        hpDmg
    };
}

export default async function Calc(core, particle, playerStatus = [], enemy = {}, extras = {}) {
    return calculateBeamDamage({ core, particle, playerStatus, enemy, ...extras });
}
