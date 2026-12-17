import { delay } from "../utils/delay";
import { projectileMotion } from "../utils/physics";
import { gameState } from "../data/gameState";
import balance from "../data/balance.json";
import { executeEnemyTurnLogic } from "../data/logics/damageCalculator";

export default class EnemyReact {
    constructor(scene) {
        this.scene = scene;
        this.isAttacking = false;
    }

    async Attack(enemy) {
        if (this.isAttacking || !enemy || !enemy.active) return;
        this.isAttacking = true;

        let poisonBall = null;
        try {
            const nextTurnK = (gameState.enemy?.turnK ?? 0) + 1;
            const isStrikerChargeTurn = Boolean(
                gameState.enemy?.variantConfig?.cycle && (nextTurnK % 3 === 2)
            );
            const uiScene = this.scene.scene.get('uiScene');

            if (isStrikerChargeTurn) {
                enemy.setTint(0xff6600);
                if (uiScene?.sys?.isActive() && uiScene.enemyFeed) {
                    uiScene.enemyFeed.AddDamage("CHARGING!");
                }
                await delay(700);
                if (enemy.active) {
                    enemy.clearTint();
                }
                if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                    return;
                }
            } else {
                enemy.play('creeper-attack');
                await delay(500);

                if (!enemy.active || !this.scene?.sys?.isActive()) {
                    return;
                }

                const start = { x: enemy.x - 32, y: enemy.y - 32 };
                const end = { x: this.scene.hero.x, y: this.scene.hero.y };

                poisonBall = this.scene.add.sprite(start.x, start.y, 'poisonBall');
                poisonBall.play('poisonBall');
                poisonBall.setDepth(3);

                await new Promise((resolve) => {
                    this.scene.tweens.add({
                        targets: { progress: 0 },
                        progress: 1,
                        ease: 'Power2',
                        duration: 1500,
                        onUpdate: (tween, target) => {
                            if (poisonBall && poisonBall.active) {
                                const pos = projectileMotion(start, end, target.progress);
                                poisonBall.setPosition(pos.x, pos.y);
                            }
                        },
                        onComplete: () => {
                            if (poisonBall && poisonBall.active) {
                                poisonBall.destroy();
                            }
                            resolve();
                        }
                    });
                });

                if (poisonBall && poisonBall.active) {
                    poisonBall.destroy();
                }

                if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                    return;
                }
            }

            const result = executeEnemyTurnLogic({
                player: gameState.player,
                enemy: gameState.enemy,
                turnInFight: gameState.turnInFight
            });

            if (balance.DEBUG_BALANCE) {
                console.table([{
                    variant: result.variant,
                    phase: result.phase,
                    heavyWeak: result.heavyWeak,
                    chargeTurn: result.chargeTurn,
                    stance: result.stance,
                    leechHeal: result.leechHeal,
                    regen: result.regen,
                    attack: result.attack,
                    enrage: result.enrage,
                    attackDown: result.attackDown,
                    dmg: result.dmg,
                    shDmg: result.shDmg,
                    hpDmg: result.hpDmg
                }]);
            }

            gameState.notifyPlayerUpdated();
            if (result.triggeredLastStance) {
                gameState.emit('last-stance-triggered', gameState.player);
            }
            gameState.emit('enemy-updated', gameState.enemy);

            if (uiScene?.sys?.isActive()) {
                if (result.leechHeal > 0) {
                    uiScene.enemyFeed?.AddHealing("Leech +" + result.leechHeal);
                }
                if (result.regen > 0) {
                    uiScene.enemyFeed?.AddHealing("SP +" + result.regen);
                }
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
                enemy.play('creeper-idle');
                this.scene.events.emit('enemy-attack-over');
            }
        } finally {
            if (poisonBall && poisonBall.active) {
                poisonBall.destroy();
            }
            this.isAttacking = false;
        }
    }
}
