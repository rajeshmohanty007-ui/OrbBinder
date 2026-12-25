import Phaser from "phaser";
import balance from "./balance.json";
import { getLegacyTier } from "./logics/damageCalculator";

export function buildResistSet(element, isResistant) {
    if (!isResistant || !element) return new Set();
    const set = new Set([element]);
    const row = balance.elementMatrix?.[element];
    if (row) {
        Object.entries(row).forEach(([el, mult]) => {
            if (mult === 1.5) {
                set.add(el);
            }
        });
    }
    return set;
}

export function getBeatenElement(element) {
    const row = balance.elementMatrix?.[element];
    if (!row) return null;
    for (const [target, mult] of Object.entries(row)) {
        if (mult === 1.5) return target;
    }
    return null;
}

export function rollDormantElement(excludeElement = null, rng = Math.random) {
    const all = Object.keys(balance.elementMatrix || {});
    if (all.length === 0) return null;
    const pool = excludeElement ? all.filter(el => el !== excludeElement) : all;
    const src = pool.length > 0 ? pool : all;
    return src[Math.floor(rng() * src.length)];
}

export function buildEnemyState(enemyData = {}) {
    const variant = enemyData.variant || "grunt";
    const variantConfig = balance.variants?.[variant] ?? balance.variants?.grunt ?? {};
    const element = enemyData.element || "earth";

    const baseHP = enemyData.maxHP ?? enemyData.health ?? 330;
    const baseShield = enemyData.shield ?? 215;
    const baseAttack = enemyData.attack ?? 9;
    const baseAbsorption = enemyData.absorption ?? 0.5;

    const maxHP = Math.round(baseHP * (variantConfig.hp ?? 1));
    const maxShield = Math.round(baseShield * (variantConfig.shield ?? 1));
    const attack = Math.max(1, Math.round(baseAttack * (variantConfig.attack ?? 1)));
    const absorption = Math.min(
        balance.enemy.maxAbsorption,
        Number((baseAbsorption + (variantConfig.absorptionBonus ?? 0)).toFixed(4))
    );

    return {
        name: enemyData.name ?? "Creeper",
        tier: enemyData.tier ?? null,
        bossSprite: enemyData.bossSprite ?? null,
        moves: Array.isArray(enemyData.moves) ? [...enemyData.moves] : null,
        variant,
        variantConfig,
        maxHP,
        health: maxHP,
        shield: maxShield,
        maxShield,
        status: enemyData.status ? [...enemyData.status] : [],
        element,
        resistSet: buildResistSet(element, Boolean(variantConfig.resist)),
        attack,
        absorption,
        heavyMult: enemyData.heavyMult ?? null,
        reward: enemyData.reward ?? 12,
        charging: false,
        weakNext: false,
        turnK: 0,
        hitCount: 0
    };
}

class GameStateManager extends Phaser.Events.EventEmitter {
    constructor() {
        super();
        this.reset();
    }

    reset() {
        this.rules = {
            cores: null,
            particles: null,
            allowedReactions: Object.keys(balance.reactions || {}),
            allowedStatuses: ["burn", "poison", "exposed", "mired", "scalded", "regen", "attack_up", "attack_down", "weaken", "ward"],
            allowedVariants: Object.keys(balance.variants || { grunt: {} }),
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
        };
        this.turnInFight = 0;
        this.turnInLevel = 0;
        this.specialTurn = null;
        this.rerollsUsed = 0;
        this.nextEnemyElement = null;
        this.dormantElement = null;
        this.nextDormantElement = null;
        this.legacy = { fire: 0, water: 0, wind: 0, earth: 0 };
        this.player = {
            maxHP: balance.playerMaxHealth,
            health: balance.playerMaxHealth,
            shield: balance.playerMaxShield,
            maxShield: balance.playerMaxShield,
            status: [],
            element: null,
            charged: false,
            chargeTurn: false,
            stanceUsed: false,
            stanceCounter: 0
        };
        this.pendingPlayerDamage = { burn: 0, poison: 0, general: 0 };
        this.pendingEnemyDamage = { burn: 0, poison: 0, general: 0 };
        this.enemy = buildEnemyState();
    }

    recordHealthLoss(entity, source = "general", amount = 0) {
        const loss = Math.max(0, Number(amount) || 0);
        if (loss <= 0) return;
        const key = (source === "burn" || source === "poison") ? source : "general";
        if (entity === this.player) {
            this.pendingPlayerDamage[key] += loss;
        } else if (entity === this.enemy) {
            this.pendingEnemyDamage[key] += loss;
        }
    }

    adjustHealthLossForClamp(entity, restored = 0, prioritySources = ["poison", "burn", "general"]) {
        let rem = Math.max(0, Number(restored) || 0);
        if (rem <= 0) return;
        const bucket = entity === this.player
            ? this.pendingPlayerDamage
            : (entity === this.enemy ? this.pendingEnemyDamage : null);
        if (!bucket) return;
        for (const src of prioritySources) {
            if (rem <= 0) break;
            const take = Math.min(bucket[src] || 0, rem);
            bucket[src] -= take;
            rem -= take;
        }
    }

    consumePlayerDamage() {
        const out = { ...this.pendingPlayerDamage };
        this.pendingPlayerDamage = { burn: 0, poison: 0, general: 0 };
        return out;
    }

    consumeEnemyDamage() {
        const out = { ...this.pendingEnemyDamage };
        this.pendingEnemyDamage = { burn: 0, poison: 0, general: 0 };
        return out;
    }

    clearPendingDamage() {
        this.pendingPlayerDamage = { burn: 0, poison: 0, general: 0 };
        this.pendingEnemyDamage = { burn: 0, poison: 0, general: 0 };
    }

    setRules(rules) {
        if (rules && typeof rules === "object") {
            this.rules = { ...rules };
        }
        if (!this.rules.allowDormancy) {
            this.dormantElement = null;
            this.nextDormantElement = null;
        }
        if (!this.rules.allowSpecialTurns) {
            this.specialTurn = null;
        }
    }

    setEnemy(enemyData, nextEnemyElement = null) {
        this.turnInFight = 0;
        this.specialTurn = null;
        this.rerollsUsed = 0;
        this.nextEnemyElement = nextEnemyElement ?? null;
        this.player.status = [];
        this.player.charged = false;
        this.player.chargeTurn = false;
        this.pendingEnemyDamage = { burn: 0, poison: 0, general: 0 };
        this.enemy = buildEnemyState(enemyData);
        this.emit('enemy-updated', this.enemy);
    }

    advanceDormantElement(rng = Math.random) {
        if (this.rules && this.rules.allowDormancy === false) {
            this.dormantElement = null;
            this.nextDormantElement = null;
            this.emit('dormant-updated', { current: null, next: null });
            return null;
        }
        if (!this.nextDormantElement) {
            this.dormantElement = rollDormantElement(this.dormantElement, rng);
        } else {
            this.dormantElement = this.nextDormantElement;
        }
        this.nextDormantElement = rollDormantElement(this.dormantElement, rng);
        this.emit('dormant-updated', {
            current: this.dormantElement,
            next: this.nextDormantElement
        });
        return this.dormantElement;
    }

    updateLegacy(coreElement) {
        if (this.rules && this.rules.allowLegacy === false) return;
        if (!coreElement || !Object.prototype.hasOwnProperty.call(this.legacy, coreElement)) return;
        const prevTier = getLegacyTier(this.legacy[coreElement]);
        this.legacy[coreElement] += 1;
        const nextTier = getLegacyTier(this.legacy[coreElement]);

        for (const el of Object.keys(this.legacy)) {
            if (el !== coreElement) {
                this.legacy[el] = Math.max(0, this.legacy[el] - 1);
            }
        }

        const beaten = getBeatenElement(coreElement);
        if (beaten && Object.prototype.hasOwnProperty.call(this.legacy, beaten)) {
            this.legacy[beaten] = Math.max(0, this.legacy[beaten] - 1);
        }

        if (nextTier > prevTier) {
            this.emit('legacy-tier-up', {
                element: coreElement,
                tier: nextTier,
                count: this.legacy[coreElement]
            });
        }
        this.emit('legacy-updated', this.legacy);
    }

    damagePlayer(healthDamage = 0, shieldDamage = 0) {
        const hpBefore = this.player.health;
        this.player.shield = Math.max(0, this.player.shield - shieldDamage);
        const rawHP = this.player.health - healthDamage;
        this.player.health = Math.max(0, rawHP);

        let triggeredLastStance = false;
        const threshold = this.player.maxHP * balance.lastStance.hpThresholdPct;
        if (this.player.health <= threshold && !this.player.stanceUsed) {
            this.player.stanceUsed = true;
            if (this.player.health <= 0) {
                this.player.health = 1;
            }
            this.player.stanceCounter = balance.lastStance.durationPlayerTurns + 1;
            triggeredLastStance = true;
        }

        const actualLoss = Math.max(0, hpBefore - this.player.health);
        this.recordHealthLoss(this.player, "general", actualLoss);

        this.notifyPlayerUpdated();
        if (triggeredLastStance) {
            this.emit('last-stance-triggered', this.player);
        }
        return triggeredLastStance;
    }

    damageEnemy(healthDamage = 0, shieldDamage = 0) {
        const hpBefore = this.enemy.health;
        this.enemy.shield = Math.max(0, this.enemy.shield - shieldDamage);
        this.enemy.health = Math.max(0, this.enemy.health - healthDamage);
        const actualLoss = Math.max(0, hpBefore - this.enemy.health);
        this.recordHealthLoss(this.enemy, "general", actualLoss);
        this.notifyEnemyUpdated();
    }

    notifyPlayerUpdated() {
        this.emit('player-updated', this.player);
        if (this.player.health <= 0) {
            this.emit('player-dead', this.player);
        }
    }

    notifyEnemyUpdated() {
        this.emit('enemy-updated', this.enemy);
        if (this.enemy.health <= 0) {
            this.emit('enemy-dead', this.enemy);
        }
    }

    notifyAll() {
        this.notifyPlayerUpdated();
        this.notifyEnemyUpdated();
    }
}

export const gameState = new GameStateManager();
