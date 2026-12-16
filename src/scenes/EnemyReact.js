import { delay } from "../utils/delay";
import { projectileMotion } from "../utils/physics";
import { gameState } from "../data/gameState";
import balance from "../data/balance.json";
import { calculateEnemyAttack } from "../data/logics/damageCalculator";
import { decrementAttackStatuses } from "../data/logics/status";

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
            const baseAttack = gameState.enemy?.attack ?? 0;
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

            const result = calculateEnemyAttack({
                attack: baseAttack,
                turnInFight: gameState.turnInFight,
                enemyStatus: gameState.enemy?.status ?? [],
                playerShield: gameState.player.shield
            });

            if (balance.DEBUG_BALANCE) {
                console.table([{
                    attack: result.attack,
                    enrage: result.enrage,
                    attackDown: result.attackDown,
                    dmg: result.dmg,
                    shDmg: result.shDmg,
                    hpDmg: result.hpDmg
                }]);
            }

            const damage = { health: result.hpDmg, shield: result.shDmg };
            gameState.damagePlayer(damage.health, damage.shield);
            decrementAttackStatuses(gameState.player, gameState.enemy);

            const uiScene = this.scene.scene.get('uiScene');
            if (uiScene?.sys?.isActive() && uiScene.statusSystem) {
                if (uiScene.playerStatusBox?.scene) {
                    uiScene.statusSystem.updateStatus(gameState.player, uiScene.playerStatusBox);
                }
                if (uiScene.enemyStatusBox?.scene) {
                    uiScene.statusSystem.updateStatus(gameState.enemy, uiScene.enemyStatusBox);
                }
            }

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
