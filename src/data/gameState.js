import Phaser from "phaser";
import balance from "./balance.json";

class GameStateManager extends Phaser.Events.EventEmitter {
    constructor() {
        super();
        this.reset();
    }

    reset() {
        this.turnInFight = 0;
        this.turnInLevel = 0;
        this.player = {
            maxHP: balance.playerMaxHealth,
            health: balance.playerMaxHealth,
            shield: balance.playerMaxShield,
            maxShield: balance.playerMaxShield,
            status: [],
            element: null
        };
        this.enemy = {
            name: "Creeper",
            maxHP: 305,
            health: 305,
            shield: 200,
            maxShield: 200,
            status: [],
            element: "earth",
            attack: 11,
            absorption: 0.5,
            reward: 12
        };
    }

    setEnemy(enemyData) {
        this.turnInFight = 0;
        this.player.status = [];
        this.enemy = {
            name: enemyData.name ?? "Creeper",
            maxHP: enemyData.maxHP ?? enemyData.health ?? 305,
            health: enemyData.health ?? 305,
            shield: enemyData.shield ?? 200,
            maxShield: enemyData.maxShield ?? enemyData.shield ?? 200,
            status: enemyData.status ? [...enemyData.status] : [],
            element: enemyData.element || "earth",
            attack: enemyData.attack ?? 11,
            absorption: enemyData.absorption ?? 0.5,
            reward: enemyData.reward ?? 12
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
