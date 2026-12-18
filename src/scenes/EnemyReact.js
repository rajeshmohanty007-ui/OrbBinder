import { delay } from "../utils/delay";
import { projectileMotion } from "../utils/physics";
import { gameState } from "../data/gameState";
import balance from "../data/balance.json";
import visuals from "../data/visuals.json";
import { executeEnemyTurnLogic, getNextMove } from "../data/logics/damageCalculator";
import { tickDotDamageSync } from "../data/logics/status";
import { getEnemyVisual } from "../utils/enemyVisual";
import { getSetting } from "../ui/settings.js";

export default class EnemyReact {
    constructor(scene) {
        this.scene = scene;
        this.isAttacking = false;
    }

    async Attack(enemy) {
        if (this.isAttacking || !enemy || !enemy.active) return;
        this.isAttacking = true;

        let projectile = null;
        try {
            const vis = enemy.visual || getEnemyVisual(gameState.enemy);
            const hasMoves = Boolean(gameState.enemy?.moves?.length);
            const nextMove = hasMoves ? getNextMove(gameState.enemy) : null;
            const nextTurnK = (gameState.enemy?.turnK ?? 0) + 1;
            const isChargeMove = hasMoves
                ? nextMove === "charge"
                : Boolean(gameState.enemy?.variantConfig?.cycle && (nextTurnK % 3 === 2));
            const isGuardMove = hasMoves && nextMove === "guard";
            const isHeavyHit = hasMoves
                ? nextMove === "heavy"
                : Boolean(gameState.enemy?.variantConfig?.cycle && (nextTurnK % 3 === 0) && gameState.enemy?.charging);
            const uiScene = this.scene.scene.get('uiScene');

            const enemyDotTicks = tickDotDamageSync(gameState.enemy);
            if (enemyDotTicks.length > 0) {
                if (uiScene?.sys?.isActive() && uiScene.enemyFeed) {
                    for (const tick of enemyDotTicks) {
                        const label = tick.type === "burn" ? "Burn" : "Poison";
                        uiScene.enemyFeed.AddDamage(`${label} - ${tick.damage}`);
                    }
                }
                gameState.emit('enemy-updated', gameState.enemy);
                await delay(400);
                if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0 || uiScene?.isGameEnding) {
                    return;
                }
            }

            if ((gameState.enemy?.health ?? 0) <= 0) {
                uiScene?.beamUI?.handleEnemyDefeated();
                return;
            }

            if (isChargeMove || isGuardMove) {
                enemy.setTint(0xff6600);
                if (isChargeMove) {
                    if (uiScene?.sys?.isActive() && uiScene.enemyFeed) {
                        uiScene.enemyFeed.AddDamage("CHARGING!");
                    }
                    this.scene.variantFx?.startStrikerTelegraph(enemy);
                }
                await delay(700);
                if (enemy.active) {
                    enemy.clearTint();
                }
                if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                    return;
                }
            } else {
                const hitCount = nextMove === "barrage"
                    ? (balance.enemyMoves?.barrage?.hits?.length ?? 2)
                    : 1;
                const flightDuration = hitCount > 1 ? 900 : 1500;

                for (let h = 0; h < hitCount; h++) {
                    enemy.anims.timeScale = 1;
                    enemy.play(vis.attackAnim);
                    await delay(h === 0 ? 500 : 200);

                    if (!enemy.active || !this.scene?.sys?.isActive()) {
                        return;
                    }

                    const start = { x: enemy.x - 32, y: enemy.y - 32 };
                    const end = { x: this.scene.hero.x, y: this.scene.hero.y };

                    projectile = this.scene.add.sprite(start.x, start.y, vis.ballTexture);
                    projectile.play(vis.ballAnim);
                    projectile.setDepth(3);
                    if (isHeavyHit) {
                        projectile.setScale(visuals.heavyBallScale);
                        projectile.setTint(Number(visuals.heavyBallTint));
                    } else {
                        projectile.setScale(vis.ballScale);
                    }

                    await new Promise((resolve) => {
                        this.scene.tweens.add({
                            targets: { progress: 0 },
                            progress: 1,
                            ease: 'Power2',
                            duration: flightDuration,
                            onUpdate: (tween, target) => {
                                if (projectile && projectile.active) {
                                    const pos = projectileMotion(start, end, target.progress);
                                    projectile.setPosition(pos.x, pos.y);
                                }
                            },
                            onComplete: () => {
                                if (projectile && projectile.active) {
                                    projectile.destroy();
                                }
                                resolve();
                            }
                        });
                    });

                    if (projectile && projectile.active) {
                        projectile.destroy();
                    }
                    projectile = null;

                    if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                        return;
                    }

                    if (getSetting("screenShake")) {
                        if (isHeavyHit) {
                            this.scene.cameras?.main?.shake(120, 0.006);
                        } else if (vis.variant === "tank") {
                            this.scene.cameras?.main?.shake(120, 0.004);
                        }
                    }
                }
            }

            const shieldBefore = gameState.enemy?.shield ?? 0;
            const result = executeEnemyTurnLogic({
                player: gameState.player,
                enemy: gameState.enemy,
                turnInFight: gameState.turnInFight,
                skipEnemyDot: true
            });
            const shieldGain = (gameState.enemy?.shield ?? 0) - shieldBefore;

            if (!gameState.enemy?.charging) {
                this.scene.variantFx?.stopStrikerTelegraph();
            }

            if (balance.DEBUG_BALANCE) {
                console.table([{
                    variant: result.variant,
                    move: result.move ?? "legacy",
                    phase: result.phase,
                    heavyWeak: result.heavyWeak,
                    chargeTurn: result.chargeTurn,
                    stance: result.stance,
                    leechHeal: result.leechHeal,
                    regen: result.regen,
                    chargeShieldGain: result.chargeShieldGain,
                    attack: result.attack,
                    enrage: result.enrage,
                    attackDown: result.attackDown,
                    dmg: result.dmg,
                    shDmg: result.shDmg,
                    hpDmg: result.hpDmg,
                    appliedStatus: result.appliedPlayerStatus?.type ?? "none"
                }]);
            }

            if (result.move === "guard" && uiScene?.sys?.isActive() && uiScene.enemyFeed) {
                uiScene.enemyFeed.AddHealing(`GUARD +${result.guardShieldGain ?? 0} SP`);
            } else if ((result.chargeShieldGain ?? 0) > 0 && uiScene?.sys?.isActive() && uiScene.enemyFeed) {
                uiScene.enemyFeed.AddHealing(`+${result.chargeShieldGain} SP`);
            }

            if (uiScene?.sys?.isActive() && uiScene.heroFeed) {
                if (result.move === "pierce") {
                    uiScene.heroFeed.AddDamage("PIERCE!");
                }
                const applied = result.appliedPlayerStatus;
                if (applied) {
                    if (applied.type === "shield_drain") {
                        const drained = applied.appliedValue ?? applied.value;
                        if (drained > 0) uiScene.heroFeed.AddDamage(`SP -${drained}`);
                    } else {
                        uiScene.heroFeed.AddDamage(`${applied.type.toUpperCase()}!`);
                    }
                }
                if (Array.isArray(result.playerDotTicks)) {
                    for (const tick of result.playerDotTicks) {
                        const label = tick.type === "burn" ? "Burn" : "Poison";
                        uiScene.heroFeed.AddDamage(`${label} - ${tick.damage}`);
                    }
                }
            }

            gameState.notifyPlayerUpdated();
            if (result.triggeredLastStance) {
                gameState.emit('last-stance-triggered', gameState.player);
            }
            gameState.emit('enemy-updated', gameState.enemy);

            if (result.regen > 0 && shieldGain > 0) {
                this.scene.variantFx?.showTankRegen(enemy, uiScene, shieldGain);
            }
            if (result.leechHeal > 0) {
                this.scene.variantFx?.showLeechHeal(this.scene.hero, enemy, result.leechHeal);
            }

            if (uiScene?.sys?.isActive()) {
                if (uiScene.statusSystem) {
                    if (uiScene.playerStatusBox?.scene) {
                        uiScene.statusSystem.updateStatus(gameState.player, uiScene.playerStatusBox);
                    }
                    if (uiScene.enemyStatusBox?.scene) {
                        uiScene.statusSystem.updateStatus(gameState.enemy, uiScene.enemyStatusBox);
                    }
                }
                uiScene.refreshCombatHUD?.();
            }

            const damage = { health: result.hpDmg, shield: result.shDmg };
            this.scene.events.emit('enemy-attack', damage);

            if (enemy.active && this.scene?.sys?.isActive() && gameState.player.health > 0) {
                enemy.play(vis.idleAnim);
                enemy.anims.timeScale = vis.idleTimeScale;
                this.scene.events.emit('enemy-attack-over');
            }
        } finally {
            if (projectile && projectile.active) {
                projectile.destroy();
            }
            this.isAttacking = false;
        }
    }
}
