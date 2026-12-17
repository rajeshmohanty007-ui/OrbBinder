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
import { rollSpecialTurn } from "../data/logics/damageCalculator";

const ELEMENT_COLORS = {
    fire: { hex: "#ff5522", int: 0xff5522, short: "F" },
    water: { hex: "#22ccff", int: 0x22ccff, short: "W" },
    wind: { hex: "#f5f2c8", int: 0xf5f2c8, short: "A" },
    earth: { hex: "#ccdd22", int: 0xccdd22, short: "E" }
};

const VARIANT_META = {
    grunt: { label: "GRUNT", color: 0x8899aa, hex: "#b0c0d0" },
    tank: { label: "TANK", color: 0x3b82f6, hex: "#60a5fa" },
    striker: { label: "STRIKER", color: 0xf97316, hex: "#fb923c" },
    resistant: { label: "RESIST", color: 0xa855f7, hex: "#c084fc" },
    leech: { label: "LEECH", color: 0xdc2626, hex: "#f87171" }
};

export function getVariantTooltip(enemy) {
    if (!enemy) return "";
    switch (enemy.variant) {
        case "tank":
            return "Tank: regenerates shield";
        case "striker":
            return "Striker: heavy hit every 3rd turn — break its shield to stagger";
        case "resistant": {
            const resisted = enemy.resistSet ? [...enemy.resistSet] : [enemy.element];
            if (resisted.length >= 2) {
                return `Resistant: resists ${resisted[0]} and ${resisted[1]}`;
            }
            return `Resistant: resists ${resisted[0] || enemy.element}`;
        }
        case "leech":
            return "Leech: heals from damage dealt";
        default:
            return "";
    }
}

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

        const vMeta = VARIANT_META[enemy.variant] || VARIANT_META.grunt;
        const elMeta = ELEMENT_COLORS[enemy.element] || { hex: "#ffffff", int: 0xffffff, short: "?" };

        this.enemyVariantContainer = this.add.container(672, 26);
        const iconBg = this.add.rectangle(0, 0, 18, 18, vMeta.color, 1).setOrigin(0, 0);
        iconBg.setStrokeStyle(1, 0xffffff, 0.8);
        const iconChar = this.add.text(9, 9, vMeta.label[0], {
            fontSize: '11px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffffff'
        }).setOrigin(0.5);
        const nameLabel = this.add.text(24, 1, `${enemy.name} [${vMeta.label}] (${enemy.element})`, {
            fontSize: '13px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: elMeta.hex
        });
        this.enemyVariantContainer.add([iconBg, iconChar, nameLabel]);

        const traitText = getVariantTooltip(enemy);
        this.enemyTraitText = this.add.text(672, 48, traitText, {
            fontSize: '11px',
            fontFamily: 'Arial',
            color: '#dddddd',
            backgroundColor: traitText ? '#00000088' : undefined,
            padding: traitText ? { x: 4, y: 2 } : undefined,
            wordWrap: { width: 278 }
        });

        iconBg.setInteractive({ useHandCursor: Boolean(traitText) });
        iconBg.on('pointerover', () => {
            if (this.enemyTraitText && traitText) {
                this.enemyTraitText.setColor('#ffd700');
            }
        });
        iconBg.on('pointerout', () => {
            if (this.enemyTraitText) {
                this.enemyTraitText.setColor('#dddddd');
            }
        });

        this.enemyHistoryContainer = this.add.container(672, 82);

        this.enemyHpCounter = new counter(this, 672, 130, "HP", enemy.health);
        this.enemySpCounter = new counter(this, 672, 145, "SP", enemy.shield);

        this.EhpBar = new Healthbar(this, 672, 162, 160, 10, enemy.maxHP);
        this.EspBar = new SPbar(this, 672, 172, 120, 10, enemy.maxShield || enemy.shield);

        this.enemyTelegraphText = this.add.text(672, 188, "⚠ HEAVY ATTACK INCOMING", {
            fontSize: '12px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ff9900',
            backgroundColor: '#000000cc',
            padding: { x: 4, y: 2 }
        });
        this.enemyTelegraphText.setVisible(Boolean(enemy.charging));

        this.statusSystem.updateStatus(enemy, this.enemyStatusBox);
        this.refreshCombatHUD();
    };

    clearEnemyUI = () => {
        if (this.enemyVariantContainer) { this.enemyVariantContainer.destroy(true); this.enemyVariantContainer = null; }
        if (this.enemyTraitText) { this.enemyTraitText.destroy(); this.enemyTraitText = null; }
        if (this.enemyHistoryContainer) { this.enemyHistoryContainer.destroy(true); this.enemyHistoryContainer = null; }
        if (this.enemyTelegraphText) { this.enemyTelegraphText.destroy(); this.enemyTelegraphText = null; }
        if (this.EhpBar) { this.EhpBar.destroy(); this.EhpBar = null; }
        if (this.EspBar) { this.EspBar.destroy(); this.EspBar = null; }
        if (this.enemyHpCounter) { this.enemyHpCounter.destroy(); this.enemyHpCounter = null; }
        if (this.enemySpCounter) { this.enemySpCounter.destroy(); this.enemySpCounter = null; }
        if (this.enemyStatusBox) this.enemyStatusBox.removeAll(true);
    };

    refreshCombatHUD = () => {
        if (!this.sys?.isActive()) return;

        // Special turn banner
        if (this.specialBanner) {
            const special = gameState.specialTurn;
            if (special) {
                const elMeta = ELEMENT_COLORS[special.element] || { hex: "#ffffff" };
                const multStr = special.type === "surge" ? `x${balance.special.surgeMult}` : `x${balance.special.wardMult}`;
                const label = `${special.element.toUpperCase()} ${special.type.toUpperCase()} ${multStr}`;
                this.specialBanner.setText(label);
                this.specialBanner.setColor(elMeta.hex);
                this.specialBanner.setVisible(true);
            } else {
                this.specialBanner.setVisible(false);
            }
        }

        // Player Charged & Last Stance badges
        if (this.chargedBadge) {
            this.chargedBadge.setVisible(Boolean(gameState.player.charged));
        }
        if (this.lastStanceBadge) {
            const sc = gameState.player.stanceCounter ?? 0;
            if (sc > 0) {
                this.lastStanceBadge.setText(`LAST STANCE (${sc})`);
                this.lastStanceBadge.setVisible(true);
            } else {
                this.lastStanceBadge.setVisible(false);
            }
        }

        // Enemy Adaptation History icons (last 3 beam core elements)
        if (this.enemyHistoryContainer?.scene) {
            this.enemyHistoryContainer.removeAll(true);
            const history = gameState.enemy?.history ?? [];
            const title = this.add.text(0, 2, "Adapt:", {
                fontSize: '11px',
                fontFamily: 'Arial',
                color: '#cccccc'
            });
            this.enemyHistoryContainer.add(title);
            history.forEach((el, idx) => {
                const elMeta = ELEMENT_COLORS[el] || { hex: "#ffffff", int: 0x888888, short: "?" };
                const x = 42 + idx * 22;
                const box = this.add.rectangle(x, 0, 18, 18, elMeta.int, 0.85).setOrigin(0, 0);
                box.setStrokeStyle(1, 0xffffff, 0.9);
                const ch = this.add.text(x + 9, 9, elMeta.short, {
                    fontSize: '11px',
                    fontFamily: 'Arial',
                    fontStyle: 'bold',
                    color: '#000000'
                }).setOrigin(0.5);
                this.enemyHistoryContainer.add([box, ch]);
            });
        }

        // Enemy heavy attack telegraph
        if (this.enemyTelegraphText?.scene) {
            this.enemyTelegraphText.setVisible(Boolean(gameState.enemy?.charging));
        }

        this.beamUI?.updateRefreshButtons();
        this.beamUI?.updateChargeButton();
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

        // Combat status badges & special banner
        this.specialBanner = this.add.text(480, 24, '', {
            fontSize: '16px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffd700',
            backgroundColor: '#000000cc',
            padding: { x: 10, y: 4 }
        }).setOrigin(0.5, 0);
        this.specialBanner.setVisible(false);

        this.chargedBadge = this.add.text(50, 62, `CHARGED x${balance.charge.damageMult}`, {
            fontSize: '12px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#66ddff',
            backgroundColor: '#002244cc',
            padding: { x: 6, y: 2 }
        });
        this.chargedBadge.setVisible(false);

        this.lastStanceBadge = this.add.text(50, 80, 'LAST STANCE', {
            fontSize: '12px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffdd44',
            backgroundColor: '#661100cc',
            padding: { x: 6, y: 2 }
        });
        this.lastStanceBadge.setVisible(false);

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
            this.refreshCombatHUD();
        };

        this.onPlayerUpdated = (player) => {
            if (!this.sys?.isActive()) return;
            this.hpBar.setHP(player.health, 1900);
            this.spBar.setSP(player.shield, 1900);
            this.hpcounter.setValue(player.health, 1900);
            this.spcounter.setValue(player.shield, 1900);
            this.statusSystem.updateStatus(player, this.playerStatusBox);
            this.refreshCombatHUD();
        };

        this.onLastStanceTriggered = () => {
            if (!this.sys?.isActive()) return;
            const flash = this.add.rectangle(480, 270, 960, 540, 0xff5500, 0.45);
            flash.setDepth(500);
            this.tweens.add({
                targets: flash,
                alpha: 0,
                duration: 600,
                onComplete: () => flash.destroy()
            });
            this.beamUI?.textBubbleVfx?.showText(
                "LAST STANCE!",
                220,
                220,
                1600,
                "Arial",
                "28px",
                "#550000",
                "#ffdd44"
            );
            this.refreshCombatHUD();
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
        gameState.on('last-stance-triggered', this.onLastStanceTriggered);
        gameState.on('player-dead', this.onPlayerDead);

        this.events.once('shutdown', () => {
            gameState.off('enemy-updated', this.onEnemyUpdated);
            gameState.off('player-updated', this.onPlayerUpdated);
            gameState.off('last-stance-triggered', this.onLastStanceTriggered);
            gameState.off('player-dead', this.onPlayerDead);
        });

        // Initialize BeamUI Component
        this.beamUI = new BeamUI(this);

        this.onPlayerTurnStart = () => {
            gameState.turnInFight += 1;
            gameState.turnInLevel += 1;
            gameState.rerollsUsed = 0;

            if (gameState.turnInLevel > 1) {
                const cap = gameState.player.charged
                    ? balance.charge.coinCapWhileCharged
                    : balance.coinCap;
                this.coinCount = Math.min(cap, this.coinCount + balance.coinsPerTurn);
                this.coinText.setText(this.coinCount);
            }

            gameState.specialTurn = rollSpecialTurn(gameState.turnInFight);
            this.refreshCombatHUD();
        };

        this.startCombat = () => {
            this.onPlayerTurnStart();
            this.beamUI.open();
            this.setupEnemyUI(gameState.enemy);
            this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);
        };

        this.endCombat = () => {
            gameState.specialTurn = null;
            this.beamUI.close();
            this.clearEnemyUI();
            this.refreshCombatHUD();
        };

        // Event listeners for shop selections and scene progression
        this.events.on('scene-over', (coins) => {
            if (!this.sys?.isActive() || this.isGameEnding) return;
            this.coinCount = coins;
            this.coinText.setText(this.coinCount);
            this.endCombat();
            this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);
        });

        this.events.on('core_selected', coins => {
            this.coinCount = coins;
            this.coinText.setText(this.coinCount);
            this.beamUI?.updateRefreshButtons();
            this.beamUI?.updateChargeButton();
        });
        this.events.on('particle_selected', coins => {
            this.coinCount = coins;
            this.coinText.setText(this.coinCount);
            this.beamUI?.updateRefreshButtons();
            this.beamUI?.updateChargeButton();
        });
        this.events.on('ring_selected', coins => {
            this.coinCount = coins;
            this.coinText.setText(this.coinCount);
            this.beamUI?.updateRefreshButtons();
            this.beamUI?.updateChargeButton();
        });
    }

    update(time, delta) {
        if (this.isGameEnding) return;
        if (this.beamUI) {
            this.beamUI.update(time, delta);
        }
    }
}
