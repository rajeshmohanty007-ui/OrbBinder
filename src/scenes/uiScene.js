import Phaser from "phaser";
import Healthbar from "../components/Healthbar";
import SPbar from "../components/Sheildbar";
import InputManager from "../controls/InputManager";
import counter from "../components/counter";
import StatusSystem from "../utils/statusManager";
import FeedText from "../vfx/feedText";
import { gameState } from "../data/gameState";
import BeamUI from "../components/beamUI";
import balance from "../data/balance.json";
import visuals from "../data/visuals.json";
import { rollSpecialTurn, getBeamLegacyMultiplier, getNextMove } from "../data/logics/damageCalculator";
import { getSetting } from "../ui/settings.js";
import { colors, textStyles, hexToInt } from "../ui/theme.js";

const ELEMENT_COLORS = {
    fire: { hex: visuals.elementColors.fire, int: parseInt(visuals.elementColors.fire.slice(1), 16), short: "F" },
    water: { hex: visuals.elementColors.water, int: parseInt(visuals.elementColors.water.slice(1), 16), short: "W" },
    wind: { hex: visuals.elementColors.wind, int: parseInt(visuals.elementColors.wind.slice(1), 16), short: "A" },
    earth: { hex: visuals.elementColors.earth, int: parseInt(visuals.elementColors.earth.slice(1), 16), short: "E" }
};

export function getVariantTooltip(enemy) {
    if (!enemy) return "";
    const badge = visuals.variantBadge?.[enemy.variant];
    return badge?.tip || "";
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

        const elMeta = ELEMENT_COLORS[enemy.element] || { hex: "#ffffff", int: 0xffffff, short: "?" };
        const gameScene = this.scene.get('GameScene');
        const waveCurrent = (gameScene?.enemyIndex ?? 0) + 1;
        const waveTotal = gameScene?.enemyList?.length ?? 1;

        this.enemyHudFrame = this.add.graphics();
        this.enemyHudFrame.fillStyle(hexToInt(colors.panelFill), 0.78);
        this.enemyHudFrame.fillRoundedRect(664, 30, 286, 184, 6);
        this.enemyHudFrame.lineStyle(1.5, hexToInt(colors.panelEdge), 0.45);
        this.enemyHudFrame.strokeRoundedRect(664, 30, 286, 184, 6);
        this.enemyHudFrame.setDepth(-1);

        this.enemyWaveText = this.add.text(672, 36, `Enemy ${waveCurrent}/${waveTotal}`, {
            ...textStyles.SMALL,
            fontStyle: 'bold',
            color: colors.muted
        });

        this.enemyNameText = this.add.text(672, 54, `${enemy.name} (${enemy.element})`, {
            ...textStyles.LABEL,
            color: elMeta.hex
        });

        this.nextEnemyText = this.add.text(672, 76, '', {
            ...textStyles.SMALL,
            fontStyle: 'bold',
            color: colors.text,
            backgroundColor: '#0b101dcc',
            padding: { x: 6, y: 2 }
        });
        this.nextEnemyText.setVisible(false);

        this.enemyHpCounter = new counter(this, 672, 130, "HP", enemy.health);
        this.enemySpCounter = new counter(this, 672, 145, "SP", enemy.shield);

        this.EhpBar = new Healthbar(this, 672, 162, 160, 10, enemy.maxHP);
        this.EspBar = new SPbar(this, 672, 172, 120, 10, enemy.maxShield || enemy.shield);

        // Variant HUD badge (24x24 rounded rect + letter) & resistant element chips (12x12)
        const badgeCfg = enemy.variant && enemy.variant !== "grunt"
            ? visuals.variantBadge?.[enemy.variant]
            : null;
        if (badgeCfg) {
            const badgeX = 844;
            const badgeY = 152;
            const badgeColorInt = parseInt(badgeCfg.color.slice(1), 16);

            this.enemyVariantContainer = this.add.container(badgeX, badgeY);
            const badgeBg = this.add.graphics();
            badgeBg.fillStyle(badgeColorInt, 1);
            badgeBg.fillRoundedRect(0, 0, 24, 24, 5);
            badgeBg.lineStyle(1.5, 0xffffff, 0.85);
            badgeBg.strokeRoundedRect(0, 0, 24, 24, 5);

            const badgeLetter = this.add.text(12, 12, badgeCfg.letter, {
                ...textStyles.SMALL,
                fontStyle: 'bold',
                color: '#ffffff'
            }).setOrigin(0.5);

            const hitZone = this.add.zone(12, 12, 24, 24).setInteractive({ useHandCursor: true });
            this.enemyVariantContainer.add([badgeBg, badgeLetter, hitZone]);

            if (enemy.variant === "resistant" && enemy.resistSet) {
                const resisted = [...enemy.resistSet].slice(0, 2);
                resisted.forEach((el, idx) => {
                    const chipColor = ELEMENT_COLORS[el]?.int ?? 0xffffff;
                    const chip = this.add.circle(34 + idx * 16, 12, 6, chipColor, 1);
                    chip.setStrokeStyle(1, 0xffffff, 0.85);
                    this.enemyVariantContainer.add(chip);
                });
            }

            this.enemyVariantTooltip = this.add.text(948, 144, badgeCfg.tip, {
                ...textStyles.SMALL,
                color: colors.text,
                backgroundColor: '#141a2bee',
                padding: { x: 8, y: 6 },
                wordWrap: { width: 220 }
            }).setOrigin(1, 1);
            this.enemyVariantTooltip.setDepth(40);
            this.enemyVariantTooltip.setVisible(false);

            hitZone.on('pointerover', () => {
                if (this.enemyVariantTooltip) this.enemyVariantTooltip.setVisible(true);
            });
            hitZone.on('pointerout', () => {
                if (this.enemyVariantTooltip) this.enemyVariantTooltip.setVisible(false);
            });
        }

        this.enemyTelegraphText = this.add.text(672, 188, "[!] HEAVY ATTACK INCOMING", {
            ...textStyles.SMALL,
            fontStyle: 'bold',
            color: '#ff9900',
            backgroundColor: '#0b101dcc',
            padding: { x: 6, y: 2 }
        });
        this.enemyTelegraphText.setVisible(false);

        this.statusSystem.updateStatus(enemy, this.enemyStatusBox);
        this.refreshCombatHUD();
    };

    getEnemyIntentDisplay(enemy) {
        if (!enemy?.moves?.length) {
            return {
                text: "[!] HEAVY ATTACK INCOMING",
                color: "#ff9900",
                visible: Boolean(enemy?.charging)
            };
        }
        const move = getNextMove(enemy);
        switch (move) {
            case "strike":
                return { text: "NEXT: STRIKE", color: "#ffffff", visible: true };
            case "barrage":
                return { text: "NEXT: BARRAGE (2 hits)", color: "#ffe066", visible: true };
            case "pierce":
                return { text: "NEXT: PIERCE (ignores SP)", color: "#ff5555", visible: true };
            case "hex": {
                const statusType = balance.enemyStatusAttacks?.[enemy.element]?.type ?? "status";
                const statusName = statusType.replace("_", " ");
                return { text: `NEXT: HEX (${statusName})`, color: "#c084fc", visible: true };
            }
            case "guard":
                return { text: "NEXT: GUARD (enemy restores shield)", color: "#60a5fa", visible: true };
            case "charge":
                return { text: "NEXT: CHARGE", color: "#ff9900", visible: true };
            case "heavy":
                return { text: "NEXT: HEAVY (break its SP to stagger!)", color: "#ff9900", visible: true };
            default:
                return { text: `NEXT: ${String(move).toUpperCase()}`, color: "#ffffff", visible: true };
        }
    }

    clearEnemyUI = () => {
        if (this.enemyHudFrame) { this.enemyHudFrame.destroy(); this.enemyHudFrame = null; }
        if (this.enemyWaveText) { this.enemyWaveText.destroy(); this.enemyWaveText = null; }
        if (this.enemyNameText) { this.enemyNameText.destroy(); this.enemyNameText = null; }
        if (this.enemyVariantContainer) { this.enemyVariantContainer.destroy(true); this.enemyVariantContainer = null; }
        if (this.enemyVariantTooltip) { this.enemyVariantTooltip.destroy(); this.enemyVariantTooltip = null; }
        if (this.nextEnemyText) { this.nextEnemyText.destroy(); this.nextEnemyText = null; }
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

        // Next enemy element preview (hidden when current enemy is the last one)
        if (this.nextEnemyText?.scene) {
            const nextEl = gameState.nextEnemyElement;
            if (nextEl) {
                const nextMeta = ELEMENT_COLORS[nextEl] || { hex: "#ffffff" };
                this.nextEnemyText.setText(`Next: ${nextEl.toUpperCase()}`);
                this.nextEnemyText.setColor(nextMeta.hex);
                this.nextEnemyText.setVisible(true);
            } else {
                this.nextEnemyText.setVisible(false);
            }
        }

        // Elemental Legacy vertical meter
        this.updateLegacyMeter();

        if (this.beamUI) {
            this.beamUI.updateBeamPreview?.();
        }

        // Enemy next-move intent / legacy heavy attack telegraph
        if (this.enemyTelegraphText?.scene) {
            const intent = this.getEnemyIntentDisplay(gameState.enemy);
            this.enemyTelegraphText.setText(intent.text);
            this.enemyTelegraphText.setColor(intent.color);
            this.enemyTelegraphText.setVisible(intent.visible);
        }

        this.beamUI?.updateRefreshButtons();
        this.beamUI?.updateChargeButton();
    };

    buildLegacyMeter = () => {
        this.legacyContainer = this.add.container(8, 348);
        this.legacyContainer.setDepth(5);
        const header = this.add.text(42, 12, 'LEGACY', {
            ...textStyles.SMALL,
            fontStyle: 'bold',
            color: colors.highlight
        }).setOrigin(0.5, 0.5);
        this.legacyContainer.add(header);

        this.legacyBars = {};
        const elements = Object.keys(balance.elementMatrix);
        const maxBarH = 100;
        const barBottomY = 148;
        const barW = 16;

        this.legacyTooltip = this.add.text(12, 340, '', {
            ...textStyles.SMALL,
            color: colors.text,
            backgroundColor: '#141a2bf0',
            padding: { x: 8, y: 6 }
        }).setOrigin(0, 1);
        this.legacyTooltip.setDepth(40);
        this.legacyTooltip.setVisible(false);

        const capWord = (w) => (w ? w[0].toUpperCase() + w.slice(1) : '');

        elements.forEach((el, idx) => {
            const elMeta = ELEMENT_COLORS[el] || { hex: "#ffffff", int: 0xffffff, short: el[0].toUpperCase() };
            const cx = 12 + idx * 20;

            const track = this.add.rectangle(cx, barBottomY, barW, maxBarH, 0x0b101d, 1).setOrigin(0.5, 1);
            track.setStrokeStyle(1, 0x2b3654, 0.9);
            const fill = this.add.rectangle(cx, barBottomY, barW, 0, elMeta.int, 1).setOrigin(0.5, 1);
            const glow = this.add.rectangle(cx, barBottomY, barW, 0, 0xfff3c4, 0).setOrigin(0.5, 1);
            glow.setBlendMode(Phaser.BlendModes.ADD);

            const countText = this.add.text(cx, barBottomY - maxBarH - 18, '0', {
                ...textStyles.SMALL,
                fontStyle: 'bold',
                color: elMeta.hex
            }).setOrigin(0.5, 0);

            const iconKey = `icon_${el}`;
            let iconNode;
            if (this.textures.exists(iconKey)) {
                iconNode = this.add.image(cx, barBottomY + 16, iconKey).setOrigin(0.5);
                iconNode.setDisplaySize(18, 18);
            } else {
                iconNode = this.add.text(cx, barBottomY + 16, elMeta.short, {
                    ...textStyles.SMALL,
                    color: elMeta.hex
                }).setOrigin(0.5);
            }

            const barZone = this.add.zone(cx, 94, 20, 152).setInteractive({ useHandCursor: true });
            barZone.on('pointerover', () => {
                if (!this.legacyTooltip) return;
                const n = gameState.legacy?.[el] ?? 0;
                const enemyEl = gameState.enemy?.element;
                const mult = getBeamLegacyMultiplier(el, enemyEl, gameState.legacy);
                const isCountered = Boolean(
                    n > 0 && enemyEl && balance.elementMatrix?.[enemyEl]?.[el] === 1.5
                );
                const multStr = Number(mult.toFixed(2));
                const suffix = isCountered ? ` (Countered by ${capWord(enemyEl)})` : '';
                this.legacyTooltip.setText(
                    `${capWord(el)} Legacy (${n}): x${multStr}${suffix}\nCharged beams do not change Legacy.`
                );
                this.legacyTooltip.setVisible(true);
            });
            barZone.on('pointerout', () => {
                if (this.legacyTooltip) {
                    this.legacyTooltip.setVisible(false);
                }
            });

            this.legacyContainer.add([track, fill, glow, countText, iconNode, barZone]);
            this.legacyBars[el] = { fill, glow, countText, maxBarH, barW, pulseTween: null };
        });

        // Threshold line across all 4 bars at balance.legacy.threshold
        this.legacyThresholdLine = this.add.rectangle(42, barBottomY - maxBarH, 80, 2, hexToInt(colors.panelEdge), 0.95);
        this.legacyContainer.add(this.legacyThresholdLine);
        this.legacyBarBottomY = barBottomY;
        this.legacyMaxBarH = maxBarH;
    };

    updateLegacyMeter = () => {
        if (!this.legacyBars || !this.legacyContainer?.scene) return;
        const legacy = gameState.legacy || {};
        const threshold = balance.legacy.threshold;
        const maxVal = Math.max(threshold, ...Object.values(legacy));
        const reduceFlashing = Boolean(getSetting("reduceFlashing"));

        if (this.legacyThresholdLine && maxVal > 0) {
            const threshH = Math.round((threshold / maxVal) * this.legacyMaxBarH);
            this.legacyThresholdLine.setY(this.legacyBarBottomY - threshH);
        }

        Object.entries(this.legacyBars).forEach(([el, entry]) => {
            const count = legacy[el] ?? 0;
            const height = maxVal > 0 ? Math.round((count / maxVal) * entry.maxBarH) : 0;
            entry.fill.setDisplaySize(entry.barW, height);
            entry.glow.setDisplaySize(entry.barW, height);
            entry.countText.setText(String(count));

            const atThreshold = count >= threshold;
            if (atThreshold) {
                if (!entry.pulseTween && !reduceFlashing) {
                    entry.glow.setAlpha(0.15);
                    entry.pulseTween = this.tweens.add({
                        targets: entry.glow,
                        alpha: { from: 0.12, to: 0.45 },
                        duration: 550,
                        yoyo: true,
                        repeat: -1,
                        ease: "Sine.easeInOut"
                    });
                } else if (reduceFlashing) {
                    entry.glow.setAlpha(0.25);
                }
            } else {
                if (entry.pulseTween) {
                    entry.pulseTween.stop();
                    entry.pulseTween = null;
                }
                entry.glow.setAlpha(0);
            }
        });
    };

    create() {
        //Status
        const heroHudFrame = this.add.graphics();
        heroHudFrame.fillStyle(hexToInt(colors.panelFill), 0.78);
        heroHudFrame.fillRoundedRect(42, 114, 178, 66, 6);
        heroHudFrame.lineStyle(1.5, hexToInt(colors.panelEdge), 0.45);
        heroHudFrame.strokeRoundedRect(42, 114, 178, 66, 6);
        heroHudFrame.setDepth(-1);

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
        this.buildLegacyMeter();
        this.updateLegacyMeter();

        // Combat status badges & special banner
        this.specialBanner = this.add.text(480, 24, '', {
            ...textStyles.LABEL,
            color: colors.highlight,
            backgroundColor: '#141a2bdd',
            padding: { x: 10, y: 4 }
        }).setOrigin(0.5, 0);
        this.specialBanner.setVisible(false);

        this.chargedBadge = this.add.text(50, 62, `CHARGED x${balance.charge.damageMult}`, {
            ...textStyles.SMALL,
            fontStyle: 'bold',
            color: '#66ddff',
            backgroundColor: '#0f2744dd',
            padding: { x: 6, y: 2 }
        });
        this.chargedBadge.setVisible(false);

        this.lastStanceBadge = this.add.text(50, 84, 'LAST STANCE', {
            ...textStyles.SMALL,
            fontStyle: 'bold',
            color: colors.highlight,
            backgroundColor: '#5c1812dd',
            padding: { x: 6, y: 2 }
        });
        this.lastStanceBadge.setVisible(false);

        // Pause Button (44px hit area)
        this.openPauseMenu = () => {
            if (this.isGameEnding || !this.sys?.isActive()) return;
            if (this.scene.isActive('PauseScene') || this.scene.isPaused('uiScene')) return;
            this.scene.pause('GameScene');
            this.scene.pause('uiScene');
            this.scene.launch('PauseScene');
        };
        this.pause = this.add.image(38.4, 38.4, 'pauseCoin', 0);
        this.pause.setScrollFactor(0);
        this.pause.setDisplaySize(44, 44);
        this.pause.setInteractive({ useHandCursor: true });
        this.pause.on('pointerdown', this.openPauseMenu);

        this.onPauseKey = () => this.openPauseMenu();
        this.input.keyboard?.on('keydown-ESC', this.onPauseKey);
        this.input.keyboard?.on('keydown-P', this.onPauseKey);

        // Coins
        this.coinContainer = this.add.graphics();
        this.coinContainer.fillStyle(hexToInt(colors.panelFill), 0.85);
        this.coinContainer.fillRoundedRect(92, 24, 78, 28, 4);
        this.coinContainer.lineStyle(1.5, hexToInt(colors.panelEdge), 0.55);
        this.coinContainer.strokeRoundedRect(92, 24, 78, 28, 4);
        this.coinCount = balance.startingCoins;
        this.coin = this.add.image(108, 38, 'pauseCoin', 1).setDisplaySize(20, 20);
        this.coinText = this.add.text(124, 38, this.coinCount, {
            ...textStyles.LABEL,
            color: colors.highlight
        }).setOrigin(0, 0.5);

        this.isGameEnding = false;
        this.controls = new InputManager(this);

        this.onEnemyUpdated = (enemy) => {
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
            if (!getSetting("reduceFlashing")) {
                const flash = this.add.rectangle(480, 270, 960, 540, 0xff5500, 0.45);
                flash.setDepth(500);
                this.tweens.add({
                    targets: flash,
                    alpha: 0,
                    duration: 600,
                    onComplete: () => flash.destroy()
                });
            }
            this.beamUI?.textBubbleVfx?.showText(
                "LAST STANCE!",
                220,
                220,
                1600,
                textStyles.TITLE.fontFamily,
                "28px",
                colors.panelFill,
                colors.highlight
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
                this.scene.start('EndScene', {
                    status: 'lose',
                    level: this.level,
                    turns: gameState.turnInLevel,
                    coins: this.coinCount ?? 0,
                    enemyElement: gameState.enemy?.element ?? null,
                    legacy: { ...gameState.legacy }
                });
            });
        };

        gameState.on('enemy-updated', this.onEnemyUpdated);
        gameState.on('player-updated', this.onPlayerUpdated);
        gameState.on('last-stance-triggered', this.onLastStanceTriggered);
        gameState.on('player-dead', this.onPlayerDead);

        this.events.once('shutdown', () => {
            this.clearEnemyUI();
            if (this.legacyBars) {
                Object.values(this.legacyBars).forEach((entry) => entry.pulseTween?.stop?.());
            }
            if (this.legacyContainer) {
                this.legacyContainer.destroy(true);
                this.legacyContainer = null;
                this.legacyBars = null;
            }
            if (this.legacyTooltip) {
                this.legacyTooltip.destroy();
                this.legacyTooltip = null;
            }
            gameState.off('enemy-updated', this.onEnemyUpdated);
            gameState.off('player-updated', this.onPlayerUpdated);
            gameState.off('last-stance-triggered', this.onLastStanceTriggered);
            gameState.off('player-dead', this.onPlayerDead);
            this.input.keyboard?.off('keydown-ESC', this.onPauseKey);
            this.input.keyboard?.off('keydown-P', this.onPauseKey);
        });

        // Initialize BeamUI Component
        this.beamUI = new BeamUI(this);
        this.beamUI.container.setDepth(2);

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
                this.beamUI?.shop?.refreshAffordability?.();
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
            this.beamUI?.shop?.refreshAffordability?.();
        });
        this.events.on('particle_selected', coins => {
            this.coinCount = coins;
            this.coinText.setText(this.coinCount);
            this.beamUI?.updateRefreshButtons();
            this.beamUI?.updateChargeButton();
            this.beamUI?.shop?.refreshAffordability?.();
        });
        this.events.on('ring_selected', coins => {
            this.coinCount = coins;
            this.coinText.setText(this.coinCount);
            this.beamUI?.updateRefreshButtons();
            this.beamUI?.updateChargeButton();
            this.beamUI?.shop?.refreshAffordability?.();
        });
    }

    update(time, delta) {
        if (this.isGameEnding) return;
        if (this.beamUI) {
            this.beamUI.update(time, delta);
        }
    }
}
