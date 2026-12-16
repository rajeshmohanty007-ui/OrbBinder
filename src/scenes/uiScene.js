import Phaser from "phaser";
import Healthbar from "../components/Healthbar";
import SPbar from "../components/Sheildbar";
import InputManager from "../controls/InputManager";
import counter from "../components/counter";
import { delay } from "../utils/delay";
import StatusSystem from "../utils/statusManager";
import FeedText from "../vfx/feedText";
import { gameState } from "../data/gameState";
import BeamUI from "../components/beamUI";
import balance from "../data/balance.json";

export default class uiScene extends Phaser.Scene {
    constructor() {
        super('uiScene');
    }
    init(level) {
        this.level = level;
    }

    get playerStatus() {
        return gameState.player;
    }

    get enemyStatus() {
        return gameState.enemy;
    }

    setupEnemyUI = (enemy) => {
        if (!enemy) return;
        this.clearEnemyUI();

        this.enemyHpCounter = new counter(this, 672, 130, "HP", enemy.health);
        this.enemySpCounter = new counter(this, 672, 145, "SP", enemy.shield);

        this.EhpBar = new Healthbar(this, 672, 162, 160, 10, enemy.maxHP);
        this.EspBar = new SPbar(this, 672, 172, 120, 10, enemy.maxShield || enemy.shield);
        this.statusSystem.updateStatus(enemy, this.enemyStatusBox);
    };
    clearEnemyUI = () => {
        if (this.EhpBar) { this.EhpBar.destroy(); this.EhpBar = null; }
        if (this.EspBar) { this.EspBar.destroy(); this.EspBar = null; }
        if (this.enemyHpCounter) { this.enemyHpCounter.destroy(); this.enemyHpCounter = null; }
        if (this.enemySpCounter) { this.enemySpCounter.destroy(); this.enemySpCounter = null; }
        if (this.enemyStatusBox) this.enemyStatusBox.removeAll(true);
    };
    create() {
        //Status
        this.hpBar = new Healthbar(this, 50, 150, 160, 10, gameState.player.maxHP);
        this.hpcounter = new counter(this, 50, 120, "HP", gameState.player.health);
        this.spBar = new SPbar(this, 50, 160, 120, 10, gameState.player.maxShield || 100);
        this.spcounter = new counter(this, 50, 135, "SP", gameState.player.shield);
        this.playerStatusBox = this.add.container(50, 100);
        this.enemyStatusBox = this.add.container(672, 110);
        this.enemyFeed = new FeedText(this, 850, 250);
        this.heroFeed = new FeedText(this, 10, 250);
        this.statusSystem = new StatusSystem(this);
        this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);

        // Pause Button
        this.pause = this.add.image(38.4, 38.4, 'pauseCoin', 0);
        this.pause.setScrollFactor(0);
        this.pause.setDisplaySize(38.4, 38.4);
        this.pause.setInteractive({ useHandCursor: true });
        this.pause.on('pointerdown', () => {
            this.scene.pause('GameScene');
            this.scene.pause('uiScene');
            this.scene.launch('PauseScene');
        });

        // Coins
        this.coinContainer = this.add.rectangle(100, 28, 64, 24, 0x000000, 1);
        this.coinContainer.setOrigin(0, 0);
        this.coinCount = balance.startingCoins;
        this.coin = this.add.image(100, 40, 'pauseCoin', 1);
        this.coinText = this.add.text(124, 32, this.coinCount, { fontSize: 16 });

        this.isGameEnding = false;
        this.controls = new InputManager(this);

        this.onEnemyUpdated = async (enemy) => {
            await delay(900);
            if (!this.sys?.isActive()) return;
            if (this.EhpBar) this.EhpBar.setHP(enemy.health, 1000);
            if (this.EspBar) this.EspBar.setSP(enemy.shield, 1000);

            if (this.enemyHpCounter) this.enemyHpCounter.setValue(enemy.health, 1000);
            if (this.enemySpCounter) this.enemySpCounter.setValue(enemy.shield, 1000);
            if (this.enemyStatusBox?.scene) {
                this.statusSystem.updateStatus(enemy, this.enemyStatusBox);
            }
        };

        this.onPlayerUpdated = (player) => {
            if (!this.sys?.isActive()) return;
            this.hpBar.setHP(player.health, 1900);
            this.spBar.setSP(player.shield, 1900);
            this.hpcounter.setValue(player.health, 1900);
            this.spcounter.setValue(player.shield, 1900);
            this.statusSystem.updateStatus(player, this.playerStatusBox);
        };

        this.onPlayerDead = () => {
            if (this.isGameEnding || !this.sys?.isActive()) return;
            this.isGameEnding = true;
            this.beamUI?.disable();
            this.time.delayedCall(1000, () => {
                if (!this.sys?.isActive()) return;
                this.scene.stop('GameScene');
                this.scene.start('EndScene', { status: 'lose', level: this.level });
            });
        };

        gameState.on('enemy-updated', this.onEnemyUpdated);
        gameState.on('player-updated', this.onPlayerUpdated);
        gameState.on('player-dead', this.onPlayerDead);

        this.events.once('shutdown', () => {
            gameState.off('enemy-updated', this.onEnemyUpdated);
            gameState.off('player-updated', this.onPlayerUpdated);
            gameState.off('player-dead', this.onPlayerDead);
        });

        // Initialize BeamUI Component
        this.beamUI = new BeamUI(this);

        this.onPlayerTurnStart = () => {
            gameState.turnInFight += 1;
            gameState.turnInLevel += 1;
            if (gameState.turnInLevel > 1) {
                this.coinCount = Math.min(balance.coinCap, this.coinCount + balance.coinsPerTurn);
                this.coinText.setText(this.coinCount);
            }
            this.beamUI?.updateRefreshButtons();
        };

        this.startCombat = () => {
            this.onPlayerTurnStart();
            this.beamUI.open();
            this.setupEnemyUI(gameState.enemy);
            this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);
        };

        this.endCombat = () => {
            this.beamUI.close();
            this.clearEnemyUI();
        };

        // Event listeners for shop selections and scene progression
        this.events.on('scene-over', (coins) => {
            if (!this.sys?.isActive() || this.isGameEnding) return;
            this.coinCount = coins;
            this.coinText.setText(this.coinCount);
            this.endCombat();
            this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);
        });

        this.events.on('core_selected', coins => { this.coinCount = coins; this.coinText.setText(this.coinCount); this.beamUI?.updateRefreshButtons(); });
        this.events.on('particle_selected', coins => { this.coinCount = coins; this.coinText.setText(this.coinCount); this.beamUI?.updateRefreshButtons(); });
        this.events.on('ring_selected', coins => { this.coinCount = coins; this.coinText.setText(this.coinCount); this.beamUI?.updateRefreshButtons(); });
    }

    update(time, delta) {
        if (this.isGameEnding) return;
        if (this.beamUI) {
            this.beamUI.update(time, delta);
        }
    }
}