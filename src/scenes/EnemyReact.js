import Phaser from "phaser";
import { delay } from "../utils/delay";
import { projectileMotion } from "../utils/physics";
import { gameState } from "../data/gameState";
export default class EnemyReact {
    constructor(scene) {
        this.scene = scene;
    }
    async Attack(enemy) {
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
        this.poisonBall = this.scene.add.sprite(enemy.x, enemy.y, 'poisonBall');
        this.poisonBall.play('poisonBall');
        this.poisonBall.setDepth(3);

        const start = { x: enemy.x - 32, y: enemy.y - 32 };
        const end = { x: this.scene.hero.x, y: this.scene.hero.y };
        const tween = this.scene.tweens.add({
            targets: { progress: 0 },
            progress: 1,
            ease: 'Power2',
            duration: 1500,
            onUpdate: (tween, target) => {
                const pos = projectileMotion(start, end, target.progress);
                this.poisonBall.setPosition(pos.x, pos.y);
            }
        })
        await delay(1500);
        this.poisonBall.destroy();
        gameState.damagePlayer(damage.health, damage.shield);
        this.scene.events.emit('enemy-attack', damage);

        enemy.play('creeper-idle');
        this.scene.events.emit('enemy-attack-over');

    }
}