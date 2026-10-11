import Phaser from "phaser";
import Healthbar from "../components/Healthbar";
import SPbar from "../components/Sheildbar";
import InputManager from "../controls/InputManager";
import counter from "../components/counter";
import { delay } from "../utils/delay";
import StatusSystem from "../utils/statusManager";
import FeedText from "../vfx/feedText";
import { gameState } from "../data/gameState";

export default class uiScene extends Phaser.Scene {
    constructor() {
        super('uiScene');
    }

    get playerStatus() {
        return gameState.player;
    }

    get enemyStatus() {
        return gameState.enemy;
    }

    preload() {
        this.load.spritesheet('pauseCoin', '/src/assets/UI/pauseCoin.png', { frameWidth: 32, frameHeight: 32 });
        this.load.spritesheet('AoE', '/src/assets/UI/AoE.png', { frameWidth: 64, frameHeight: 64 });
    }
    create() {
        const BeamScene = this.scene.get('BeamScene');

        //Status
        this.hpBar = new Healthbar(this, 50, 150, 160, 10, gameState.player.maxHP);
        this.hpcounter = new counter(this, 50, 120, "HP", gameState.player.health);
        this.spBar = new SPbar(this, 50, 160, 120, 10, gameState.player.maxShield || 100);
        this.spcounter = new counter(this, 50, 135, "SP", gameState.player.shield);
        this.playerStatusBox = this.add.container(50, 120);
        this.enemyStatusBox = this.add.container(672, 110);
        this.enemyFeed = new FeedText(this, 850, 250);
        this.heroFeed = new FeedText(this, 10, 150);
        this.statusSystem = new StatusSystem(this);
        this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);

        // Pause Button
        this.pause = this.add.image(38.4, 38.4, 'pauseCoin', 0);
        this.pause.setScrollFactor(0);
        this.pause.setDisplaySize(38.4, 38.4);
        this.pause.setInteractive({ useHandCursor: true });
        this.pause.on('pointerdown', () => {
            this.scene.pause('GameScene');
            this.scene.pause('BeamScene');
            this.scene.pause('uiScene');
            this.scene.launch('PauseScene');
        })
        // Coins
        this.coinContainer = this.add.rectangle(100, 28, 64, 24, 0x000000, 1);
        this.coinContainer.setOrigin(0, 0);
        this.coinCount = this.registry.get('initialCoins');
        this.coin = this.add.image(100, 40, 'pauseCoin', 1);
        this.coinText = this.add.text(124, 32, this.coinCount, { fontSize: 16 });

        this.controls = new InputManager(this);

        // Subscribing to decoupled GameState
        gameState.on('enemy-arrived', (enemy) => {
            if (this.enemyHpCounter) this.enemyHpCounter.destroy();
            if (this.enemySpCounter) this.enemySpCounter.destroy();
            if (this.EhpBar) this.EhpBar.destroy();
            if (this.EspBar) this.EspBar.destroy();

            this.enemyHpCounter = new counter(this, 672, 130, "HP", enemy.health);
            this.enemySpCounter = new counter(this, 672, 145, "SP", enemy.shield);

            this.EhpBar = new Healthbar(this, 672, 162, 160, 10, enemy.maxHP);
            this.EspBar = new SPbar(this, 672, 172, 120, 10, enemy.maxShield || enemy.shield);
            this.statusSystem.updateStatus(enemy, this.enemyStatusBox);
        });

        gameState.on('enemy-updated', async (enemy) => {
            await delay(900);
            if (this.EhpBar) this.EhpBar.setHP(enemy.health, 1000);
            if (this.EspBar) this.EspBar.setSP(enemy.shield, 1000);

            if (this.enemyHpCounter) this.enemyHpCounter.setValue(enemy.health, 1000);
            if (this.enemySpCounter) this.enemySpCounter.setValue(enemy.shield, 1000);
            this.statusSystem.updateStatus(enemy, this.enemyStatusBox);
        });

        gameState.on('player-updated', (player) => {
            this.hpBar.setHP(player.health, 1900);
            this.spBar.setSP(player.shield, 1900);
            this.hpcounter.setValue(player.health, 1900);
            this.spcounter.setValue(player.shield, 1900);
            this.statusSystem.updateStatus(player, this.playerStatusBox);
        });

        gameState.on('player-dead', () => {
            this.time.delayedCall(1000, () => {
                this.scene.pause('GameScene');
                this.scene.stop('BeamScene');
                this.scene.pause('uiScene');
                this.scene.start('EndScene', 'lose');
            });
        });

        BeamScene.events.on('scene-over', (coins) => {
            this.coinCount = coins;
            this.coinText.setText(this.coinCount);
            if (this.EhpBar) this.EhpBar.destroy();
            if (this.EspBar) this.EspBar.destroy();
            if (this.enemyHpCounter) this.enemyHpCounter.destroy();
            if (this.enemySpCounter) this.enemySpCounter.destroy();
            this.statusSystem.updateStatus(gameState.enemy, this.enemyStatusBox);
            this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);
        });

        BeamScene.events.on('core_selected', coins => { this.coinCount = coins; this.coinText.setText(this.coinCount); });
        BeamScene.events.on('particle_selected', coins => { this.coinCount = coins; this.coinText.setText(this.coinCount); });
        BeamScene.events.on('ring_selected', coins => { this.coinCount = coins; this.coinText.setText(this.coinCount); });

        BeamScene.events.on('enemy-feed', (data) => {
            if (data.hpdamage > 0) this.enemyFeed.AddDamage("HP -" + data.hpdamage);
            if (data.spdamage > 0) this.enemyFeed.AddDamage("SP -" + data.spdamage);
        });
    }

    update() {
        if (this.controls.jumpJustPressed) {
            gameState.damagePlayer(10, 0);
        }
        if (Phaser.Input.Keyboard.JustDown(this.controls.keys.up) || Phaser.Input.Keyboard.JustDown(this.controls.keys.arrowUp)) {
            gameState.damagePlayer(0, 6);
        }
    }
}