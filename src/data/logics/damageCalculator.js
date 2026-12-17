import db from "../db.json";
import balance from "../balance.json";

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
 * Compute adaptation multiplier from the enemy's recent core element history.
 */
export function getAdaptationMultiplier(coreElement, enemy = {}) {
    if (!coreElement) return 1;
    const history = Array.isArray(enemy.history) ? enemy.history : [];
    const windowHistory = history.slice(-balance.adaptation.window);
    const repeats = windowHistory.filter(el => el === coreElement).length;
    const variantCfg = enemy.variantConfig ?? balance.variants?.[enemy.variant || "grunt"] ?? {};
    const rate = variantCfg.adaptRate ?? balance.adaptation.ratePerRepeat;
    return 1 - rate * repeats;
}

/**
 * Roll a special turn (surge / ward) if turnInFight >= special.startTurn.
 */
export function rollSpecialTurn(turnInFight, rng = Math.random) {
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
 * Compute full beam damage breakdown and enemy shield/HP split.
 */
export function calculateBeamDamage({
    core,
    particle,
    ring,
    playerStatus = [],
    enemy = {},
    charged = false,
    stanceCounter = 0,
    specialTurn = null
}) {
    const coreData = core ? db.core[core] : null;
    if (!coreData) {
        return {
            core: core ?? null,
            particle: particle ?? null,
            ring: ring ?? null,
            base: 0,
            particleBonus: 0,
            ringDmg: 0,
            resonance: false,
            attackUp: false,
            charged: Boolean(charged),
            stance: stanceCounter > 0,
            special: specialTurn ? `${specialTurn.type}:${specialTurn.element}` : "none",
            adaptationMult: 1,
            resistMult: 1,
            elementMult: 1,
            final: 0,
            shieldDmg: 0,
            hpDmg: 0
        };
    }

    const particleData = particle ? db.particle[particle] : null;
    const ringData = ring ? db.rings[ring] : null;

    const base = coreData.damage;
    const particleBonus = particleData?.damage ? base * (particleData.damage / 100) : 0;
    const ringDmg = ringData?.damage ?? 0;

    let sub = base + particleBonus + ringDmg;

    const resonance = Boolean(particleData && particleData.element === coreData.element);
    if (resonance) {
        sub *= balance.resonanceMultiplier;
    }

    const attackUpEffect = playerStatus.find(e => e.type === "attack_up");
    const attackUp = Boolean(attackUpEffect);
    if (attackUpEffect) {
        sub *= (1 + attackUpEffect.value / 100);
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

    const adaptationMult = getAdaptationMultiplier(coreData.element, enemy);
    mult *= adaptationMult;

    let specialMult = 1;
    if (specialTurn && specialTurn.element === coreData.element) {
        specialMult = specialTurn.type === "surge" ? balance.special.surgeMult : balance.special.wardMult;
    }
    mult *= specialMult;

    const final = Math.round(sub * mult);
    const absorption = enemy.absorption ?? 0;
    const enemyShield = enemy.shield ?? 0;
    const shieldDmg = Math.min(enemyShield, Math.round(final * absorption));
    const hpDmg = final - shieldDmg;

    return {
        core: core ?? null,
        particle: particle ?? null,
        ring: ring ?? null,
        base,
        particleBonus,
        ringDmg,
        resonance,
        attackUp,
        charged: Boolean(charged),
        stance,
        special: specialTurn ? `${specialTurn.type}:${specialTurn.element}` : "none",
        adaptationMult,
        resistMult,
        elementMult,
        final,
        shieldDmg,
        hpDmg
    };
}

/**
 * Compute enemy turn phase and attack damage including enrage, variant cycle,
 * attack_down, chargeTurn, Last Stance, and player shield absorption.
 */
export function calculateEnemyAttack({
    attack,
    turnInFight = 1,
    enemyStatus = [],
    playerShield = 0,
    phaseMult = 1,
    chargeTurn = false,
    stanceCounter = 0
}) {
    const enrage = 1 + balance.enragePerTurn * Math.max(0, turnInFight - balance.enrageStartTurn);
    let dmg = attack * enrage * phaseMult;

    const attackDownEffect = enemyStatus.find(e => e.type === "attack_down");
    const attackDown = Boolean(attackDownEffect);
    if (attackDownEffect) {
        dmg *= (1 - attackDownEffect.value / 100);
    }

    if (chargeTurn) {
        dmg *= balance.charge.damageTakenMult;
    }

    if (stanceCounter > 0) {
        dmg *= balance.lastStance.damageTakenMult;
    }

    dmg = Math.round(dmg);
    const shDmg = Math.min(playerShield, Math.round(dmg * balance.playerAbsorption));
    const hpDmg = dmg - shDmg;

    return {
        attack,
        enrage,
        attackDown,
        dmg,
        shDmg,
        hpDmg
    };
}

/**
 * Execute full enemy turn order (section 8):
 * 1. turnK += 1
 * 2. Variant cycle (striker): phase 1 normal, phase 2 skip + charging, phase 0 heavy/weak/normal
 * 3. Damage with enrage, attack_down, chargeTurn, Last Stance, and shield split
 * 4. Last Stance trigger check
 * 5. Leech heal
 * 6. Tank shield regen (end of every enemy turn)
 * 7. Decrement attack_down / attack_up
 * 8. Decrement stanceCounter, clear chargeTurn
 */
export function executeEnemyTurnLogic({ player, enemy, turnInFight = 1 }) {
    enemy.turnK = (enemy.turnK ?? 0) + 1;
    const variantCfg = enemy.variantConfig ?? balance.variants?.[enemy.variant || "grunt"] ?? {};

    let attacking = true;
    let phaseMult = 1;
    const phase = variantCfg.cycle ? enemy.turnK % 3 : "normal";
    let heavyWeak = "none";

    if (variantCfg.cycle) {
        if (phase === 1) {
            attacking = true;
            phaseMult = 1;
        } else if (phase === 2) {
            attacking = false;
            enemy.charging = true;
            heavyWeak = "charging";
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

    let enrage = 1;
    let attackDown = false;
    let dmg = 0;
    let shDmg = 0;
    let hpDmg = 0;
    let triggeredLastStance = false;
    let leechHeal = 0;

    if (attacking) {
        const atkResult = calculateEnemyAttack({
            attack: enemy.attack ?? 0,
            turnInFight,
            enemyStatus: enemy.status ?? [],
            playerShield: player.shield,
            phaseMult,
            chargeTurn: hadChargeTurn,
            stanceCounter: player.stanceCounter ?? 0
        });
        enrage = atkResult.enrage;
        attackDown = atkResult.attackDown;
        dmg = atkResult.dmg;
        shDmg = atkResult.shDmg;
        hpDmg = atkResult.hpDmg;

        player.shield = Math.max(0, player.shield - shDmg);
        player.health = Math.max(0, player.health - hpDmg);

        const maxHP = player.maxHP ?? balance.playerMaxHealth;
        const threshold = maxHP * balance.lastStance.hpThresholdPct;
        if (player.health <= threshold && !player.stanceUsed) {
            player.stanceUsed = true;
            if (player.health <= 0) {
                player.health = 1;
            }
            player.stanceCounter = balance.lastStance.durationPlayerTurns + 1;
            triggeredLastStance = true;
        }

        if (variantCfg.leechPct) {
            leechHeal = Math.round(dmg * variantCfg.leechPct);
            enemy.health = Math.min(enemy.maxHP, enemy.health + leechHeal);
        }
    }

    let regen = 0;
    if (variantCfg.shieldRegenPct) {
        regen = Math.round(enemy.maxShield * variantCfg.shieldRegenPct);
        enemy.shield = Math.min(enemy.maxShield, enemy.shield + regen);
    }

    if (player.status) {
        player.status.forEach(effect => {
            if (effect.type === "attack_up" && typeof effect.duration === "number") {
                effect.duration -= 1;
            }
        });
        player.status = player.status.filter(effect => effect.type !== "attack_up" || effect.duration > 0);
    }
    if (enemy.status) {
        enemy.status.forEach(effect => {
            if (effect.type === "attack_down" && typeof effect.duration === "number") {
                effect.duration -= 1;
            }
        });
        enemy.status = enemy.status.filter(effect => effect.type !== "attack_down" || effect.duration > 0);
    }

    if ((player.stanceCounter ?? 0) > 0) {
        player.stanceCounter -= 1;
    }
    player.chargeTurn = false;

    return {
        variant: enemy.variant || "grunt",
        phase,
        heavyWeak,
        attacking,
        chargeTurn: hadChargeTurn,
        stance: hadStance,
        triggeredLastStance,
        leechHeal,
        regen,
        attack: enemy.attack ?? 0,
        enrage,
        attackDown,
        dmg,
        shDmg,
        hpDmg
    };
}

export default async function Calc(core, particle, ring, playerStatus = [], enemy = {}, extras = {}) {
    return calculateBeamDamage({ core, particle, ring, playerStatus, enemy, ...extras });
}
