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
 * Compute full beam damage breakdown and enemy shield/HP split.
 */
export function calculateBeamDamage({ core, particle, ring, playerStatus = [], enemy = {} }) {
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

    const elementMult = getElementMultiplier(coreData.element, enemy.element);
    sub *= elementMult;

    const final = Math.round(sub);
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
        elementMult,
        final,
        shieldDmg,
        hpDmg
    };
}

/**
 * Compute enemy attack damage including enrage, attack_down debuff, and player shield absorption.
 */
export function calculateEnemyAttack({ attack, turnInFight = 1, enemyStatus = [], playerShield = 0 }) {
    const enrage = 1 + balance.enragePerTurn * Math.max(0, turnInFight - balance.enrageStartTurn);
    let dmg = attack * enrage;

    const attackDownEffect = enemyStatus.find(e => e.type === "attack_down");
    const attackDown = Boolean(attackDownEffect);
    if (attackDownEffect) {
        dmg *= (1 - attackDownEffect.value / 100);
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

export default async function Calc(core, particle, ring, playerStatus = [], enemy = {}) {
    return calculateBeamDamage({ core, particle, ring, playerStatus, enemy });
}
