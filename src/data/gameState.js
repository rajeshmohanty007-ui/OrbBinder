import Phaser from "phaser";

class GameStateManager extends Phaser.Events.EventEmitter {
    constructor() {
        super();
        this.reset();
    }

    reset() {
        this.player = {
            maxHP: 100,
            health: 100,
            shield: 100,
            maxShield: 100,
            status: [],
            element: null
        };
        this.enemy = {
            name: "Creeper",
            maxHP: 300,
            health: 300,
            shield: 200,
            maxShield: 200,
            status: [],
            element: "earth",
            attack: 15,
            absorption: 0.6,
            reward: 50
        };
    }

    setEnemy(enemyData) {
        this.enemy = {
            name: enemyData.name ?? "Creeper",
            maxHP: enemyData.maxHP ?? enemyData.health ?? 300,
            health: enemyData.health ?? 300,
            shield: enemyData.shield ?? 200,
            maxShield: enemyData.maxShield ?? enemyData.shield ?? 200,
            status: enemyData.status ? [...enemyData.status] : [],
            element: enemyData.element || "earth",
            attack: enemyData.attack ?? 15,
            absorption: enemyData.absorption ?? 0.6,
            reward: enemyData.reward ?? 50
        };
        this.emit('enemy-updated', this.enemy);
    }

    damagePlayer(healthDamage = 0, shieldDamage = 0) {
        this.player.shield = Math.max(0, this.player.shield - shieldDamage);
        this.player.health = Math.max(0, this.player.health - healthDamage);
        this.notifyPlayerUpdated();
    }

    damageEnemy(healthDamage = 0, shieldDamage = 0) {
        this.enemy.shield = Math.max(0, this.enemy.shield - shieldDamage);
        this.enemy.health = Math.max(0, this.enemy.health - healthDamage);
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
