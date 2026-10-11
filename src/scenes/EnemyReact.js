import Phaser from "phaser";
import { delay } from "../utils/delay";
import { projectileMotion } from "../utils/physics";
import { gameState } from "../data/gameState";
export default class EnemyReact {
    constructor(scene) {
        this.scene = scene;
    }
    async Attack(enemy) {
        const damage = { health: 25, shield: 10 };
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