import Phaser from "phaser";
import { delay } from "../utils/delay";
import { projectileMotion } from "../utils/physics";
import { gameState } from "../data/gameState";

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
            const baseAttack = gameState.enemy?.attack ?? 25;
            let healthDmg = baseAttack;
            let shieldDmg = Math.max(5, Math.round(baseAttack * 0.4));
            if (gameState.enemy?.status?.some(e => e.type === "attack_down")) {
                healthDmg = Math.round(healthDmg * 0.8);
                shieldDmg = Math.round(shieldDmg * 0.8);
            }
            const damage = { health: healthDmg, shield: shieldDmg };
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

            gameState.damagePlayer(damage.health, damage.shield);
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