import Phaser from "phaser";
import Healthbar from "../components/Healthbar";
import SPbar from "../components/Sheildbar";
import StatusSystem from "../utils/statusManager";
import FeedText from "../vfx/feedText";
import { gameState } from "../data/gameState";
import BeamUI from "../components/beamUI";
import balance from "../data/balance.json";
import visuals from "../data/visuals.json";
import { rollSpecialTurn, getNextMove } from "../data/logics/damageCalculator";
import { getSetting } from "../ui/settings.js";
import { colors, hexToInt, makeText, refreshCleanTexts } from "../ui/theme.js";
import { makePanel } from "../ui/uiKit.js";
import { getCycleNumber } from "../data/endlessGenerator.js";
import { endlessSync } from "../net/endlessSync.js";
import { isTouch } from "../utils/device.js";
import Tutorial from "../systems/tutorial.js";
import audioManager from "../systems/audioManager.js";

const ELEMENT_COLORS = {
    fire: { hex: visuals.elementColors.fire, int: hexToInt(visuals.elementColors.fire), short: "F", icon: "icon_fire" },
    water: { hex: visuals.elementColors.water, int: hexToInt(visuals.elementColors.water), short: "W", icon: "icon_water" },
    wind: { hex: visuals.elementColors.wind, int: hexToInt(visuals.elementColors.wind), short: "A", icon: "icon_wind" },
    earth: { hex: visuals.elementColors.earth, int: hexToInt(visuals.elementColors.earth), short: "E", icon: "icon_earth" }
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

    init(data) {
        if (data && typeof data === "object" && data.endless) {
            this.isEndless = true;
            this.level = null;
            this.endlessKills = Number(data.kills ?? 0);
            this.endlessCycle = Number(data.cycle ?? getCycleNumber(this.endlessKills));
            this.initialCoins = Number.isFinite(Number(data.coins)) ? Number(data.coins) : balance.startingCoins;
            this.endlessRanked = Boolean(data.ranked);
        } else {
            this.isEndless = false;
            this.level = (data && typeof data === "object") ? data.level : data;
            this.levelRules = (data && typeof data === "object" && data.rules) ? data.rules : null;
            this.replayTutorial = Boolean(data && typeof data === "object" && data.replayTutorial);
            this.endlessKills = 0;
            this.endlessCycle = 1;
            this.initialCoins = balance.startingCoins;
            this.endlessRanked = false;
        }
    }

    get playerStatus() {
        return gameState.player;
    }

    get enemyStatus() {
        return gameState.enemy;
    }

    getTopLayout() {
        const W = this.scale.width;
        const H = this.scale.height;
        const pad = Math.max(8, Math.round(W * 0.012));
        const topY = Math.max(6, Math.round(H * 0.015));

        const barW = Math.max(140, Math.round(W * 0.21));
        const hpH = Math.max(18, Math.round(H * 0.04));
        const spH = isTouch
            ? Math.max(17, Math.round(H * 0.032))
            : Math.max(11, Math.round(H * 0.022));
        const barGap = 4;
        const framePadX = 8;
        const framePadY = 6;
        const headerH = 20;

        // Player frame (top left)
        const pFrameW = barW + framePadX * 2;
        const pFrameH = headerH + hpH + barGap + spH + framePadY * 2;
        const pFrameX = pad;
        const pFrameY = topY;

        // Center bar (pause + coin side by side)
        const centerW = Math.max(140, Math.round(W * 0.165));
        const centerH = Math.max(44, Math.round(H * 0.085));
        const centerX = Math.round(W * 0.5);
        const centerY = topY + Math.round(centerH * 0.5);

        // Enemy frame (top right, mirrored)
        const eFrameW = barW + framePadX * 2;
        const eFrameH = headerH + hpH + barGap + spH + framePadY * 2;
        const eFrameX = W - pad - eFrameW;
        const eFrameY = topY;

        return {
            W,
            H,
            pad,
            topY,
            barW,
            hpH,
            spH,
            barGap,
            framePadX,
            framePadY,
            headerH,
            pFrameX,
            pFrameY,
            pFrameW,
            pFrameH,
            centerX,
            centerY,
            centerW,
            centerH,
            eFrameX,
            eFrameY,
            eFrameW,
            eFrameH,
            topClearY: Math.max(pFrameY + pFrameH, eFrameY + eFrameH) + 8
        };
    }

    setupEnemyUI = (enemy) => {
        if (!enemy) return;
        this.clearEnemyUI();

        const L = this.getTopLayout();
        const elMeta = ELEMENT_COLORS[enemy.element] || { hex: colors.text, int: 0xffffff, short: "?", icon: null };
        const gameScene = this.scene.get('GameScene');
        const waveCurrent = (gameScene?.enemyIndex ?? 0) + 1;
        const waveTotal = gameScene?.enemyList?.length ?? 1;

        this.enemyHudPanel = makePanel(this, L.eFrameX, L.eFrameY, L.eFrameW, L.eFrameH, {
            originX: 0,
            originY: 0,
            alpha: 0.94
        });
        this.enemyHudPanel.setDepth(1);

        const barX = L.eFrameX + L.framePadX;
        const headerY = L.eFrameY + L.framePadY + 8;

        // Element icon + enemy name (right-aligned header, mirrored)
        let cursorRight = barX + L.barW;
        if (elMeta.icon && this.textures.exists(elMeta.icon)) {
            this.enemyElementIcon = this.add.image(cursorRight - 8, headerY, elMeta.icon).setOrigin(0.5);
            this.enemyElementIcon.setDisplaySize(16, 16);
            this.enemyElementIcon.setDepth(2);
            cursorRight -= 20;
        }

        const badgeCfg = enemy.variant && enemy.variant !== "grunt"
            ? visuals.variantBadge?.[enemy.variant]
            : null;
        if (badgeCfg) {
            const badgeColorInt = hexToInt(badgeCfg.color);
            const badgeSize = isTouch ? 20 : 18;
            const badgeHalf = badgeSize / 2;
            const badgeHitSize = isTouch ? 56 : 24;
            this.enemyVariantContainer = this.add.container(cursorRight - badgeSize, headerY - badgeHalf);
            this.enemyVariantContainer.setDepth(2);
            const badgeBg = this.add.graphics();
            badgeBg.fillStyle(badgeColorInt, 1);
            badgeBg.fillRoundedRect(0, 0, badgeSize, badgeSize, 4);
            badgeBg.lineStyle(1, hexToInt(colors.panelEdge), 0.9);
            badgeBg.strokeRoundedRect(0, 0, badgeSize, badgeSize, 4);
            const badgeLetter = makeText(this, badgeHalf, badgeHalf, badgeCfg.letter, "clean", {
                fontSize: isTouch ? "13px" : "11px",
                fontStyle: "bold",
                color: colors.text
            }).setOrigin(0.5);
            const hitZone = this.add.zone(badgeHalf, badgeHalf, badgeHitSize, badgeHitSize).setInteractive({ useHandCursor: true });
            hitZone.setData('tooltipKey', 'variant');
            this.enemyVariantContainer.add([badgeBg, badgeLetter, hitZone]);

            this.enemyVariantTooltip = makeText(this, L.W - L.pad, L.eFrameY + L.eFrameH + 26, badgeCfg.tip, "clean", {
                fontSize: isTouch ? "13px" : "12px",
                color: colors.text,
                backgroundColor: '#141a2bee',
                padding: { x: 8, y: 5 },
                wordWrap: { width: 210 }
            }).setOrigin(1, 0);
            this.enemyVariantTooltip.setDepth(40);
            this.enemyVariantTooltip.setVisible(false);

            hitZone.on('pointerover', (pointer) => {
                if (isTouch || pointer?.wasTouch) return;
                if (this.enemyVariantTooltip) this.enemyVariantTooltip.setVisible(true);
            });
            hitZone.on('pointerout', (pointer) => {
                if (isTouch || pointer?.wasTouch) return;
                if (this.enemyVariantTooltip) this.enemyVariantTooltip.setVisible(false);
            });
            hitZone.on('pointerdown', (pointer, _lx, _ly, event) => {
                if (!isTouch && !pointer?.wasTouch) return;
                event?.stopPropagation?.();
                audioManager.playSfx(this, "ui_click");
                const next = !this.enemyVariantTooltip?.visible;
                this.closeAllTooltips(next ? 'variant' : null);
                this.enemyVariantTooltip?.setVisible(next);
            });
            cursorRight -= (badgeSize + 4);
        }

        const labelText = this.isEndless
            ? `${enemy.name} #${(gameScene?.endlessKills ?? this.endlessKills ?? 0) + 1}`
            : `${enemy.name} ${waveCurrent}/${waveTotal}`;
        this.enemyNameText = makeText(this, cursorRight, headerY, labelText, "clean", {
            fontSize: "13px",
            fontStyle: "bold",
            color: elMeta.hex
        }).setOrigin(1, 0.5);
        this.enemyNameText.setDepth(2);

        const hpY = L.eFrameY + L.framePadY + L.headerH;
        const spY = hpY + L.hpH + L.barGap;

        // Shared bar component, mirrored right-to-left
        this.EhpBar = new Healthbar(this, barX, hpY, L.barW, L.hpH, enemy.maxHP, { mirror: true });
        this.EhpBar.setValue(enemy.health, 0);
        this.EhpBar.setDepth(2);

        this.EspBar = new SPbar(this, barX, spY, L.barW, L.spH, enemy.maxShield || enemy.shield || 1, { mirror: true });
        this.EspBar.setValue(enemy.shield, 0);
        this.EspBar.setDepth(2);

        // Next enemy element-only pill (keeps existing rule: reveal only next enemy's element)
        this.nextEnemyText = makeText(this, L.W - L.pad, L.eFrameY + L.eFrameH + 4, '', "clean", {
            fontSize: isTouch ? "13px" : "12px",
            fontStyle: 'bold',
            color: colors.text,
            backgroundColor: '#141a2bdd',
            padding: { x: 6, y: 2 }
        }).setOrigin(1, 0);
        this.nextEnemyText.setDepth(2);
        this.nextEnemyText.setVisible(false);

        this.enemyStatusBox.setPosition(L.eFrameX + L.eFrameW - L.framePadX, L.eFrameY + L.eFrameH + 26);

        // Compact floating intent icon above enemy sprite
        this.buildEnemyIntentBadge();

        this.statusSystem.updateStatus(enemy, this.enemyStatusBox, true);
        this.refreshCombatHUD();
    };

    buildEnemyIntentBadge() {
        if (this.enemyIntentBadge) {
            this.enemyIntentBadge.destroy(true);
            this.enemyIntentBadge = null;
        }
        this.enemyIntentBadge = this.add.container(0, 0);
        this.enemyIntentBadge.setDepth(15);

        this.intentBg = this.add.graphics();
        this.intentBg.fillStyle(hexToInt(colors.panelFill), 0.92);
        this.intentBg.fillRoundedRect(-44, -13, 88, 26, 4);
        this.intentBg.lineStyle(1.5, hexToInt(colors.panelEdge), 0.75);
        this.intentBg.strokeRoundedRect(-44, -13, 88, 26, 4);

        this.intentIcon = this.add.image(-28, 0, 'AoE', 6).setOrigin(0.5);
        this.intentIcon.setDisplaySize(16, 16);

        this.intentCustomGfx = this.add.graphics();

        this.intentLabel = makeText(this, -16, 0, '', "clean", {
            fontSize: isTouch ? "13px" : "12px",
            fontStyle: "bold",
            color: colors.text
        }).setOrigin(0, 0.5);

        this.enemyIntentBadge.add([this.intentBg, this.intentIcon, this.intentCustomGfx, this.intentLabel]);
        this.enemyIntentBadge.setVisible(false);
    }

    drawStrikeSymbol(gfx, colorInt, doubleHit = false) {
        gfx.clear();
        gfx.lineStyle(2, colorInt, 1);
        gfx.lineBetween(-33, 5, -23, -5);
        gfx.lineBetween(-26, -5, -23, -5);
        gfx.lineBetween(-23, -5, -23, -2);
        if (doubleHit) {
            gfx.lineBetween(-36, 1, -28, -7);
        }
    }

    getEnemyIntentDisplay(enemy) {
        if (!enemy?.moves?.length) {
            return {
                text: "HEAVY",
                color: colors.fire,
                iconKey: 'AoE',
                frame: 6,
                visible: Boolean(enemy?.charging)
            };
        }
        const move = getNextMove(enemy);
        switch (move) {
            case "strike":
                return { text: "STRIKE", color: colors.text, custom: "strike", visible: true };
            case "barrage":
                return { text: "2x HIT", color: colors.highlight, custom: "barrage", visible: true };
            case "pierce":
                return { text: "PIERCE", color: colors.fire, iconKey: 'AoE', frame: 9, visible: true };
            case "hex": {
                const elColor = ELEMENT_COLORS[enemy.element]?.hex ?? colors.text;
                const elIcon = ELEMENT_COLORS[enemy.element]?.icon ?? null;
                return {
                    text: "HEX",
                    color: elColor,
                    iconKey: elIcon || 'AoE',
                    frame: elIcon ? undefined : 0,
                    visible: true
                };
            }
            case "guard":
                return { text: "GUARD", color: colors.water, iconKey: 'AoE', frame: 8, visible: true };
            case "charge":
                return { text: "CHARGE", color: colors.highlight, iconKey: 'AoE', frame: 6, visible: true };
            case "heavy":
                return { text: "HEAVY!", color: colors.fire, iconKey: 'AoE', frame: 6, visible: true };
            default:
                return { text: String(move).toUpperCase(), color: colors.text, custom: "strike", visible: true };
        }
    }

    updateEnemyIntentPosition() {
        if (!this.enemyIntentBadge || !this.enemyIntentBadge.visible) return;
        const gs = this.scene.get('GameScene');
        const sprite = gs?.enemySprite;
        const cam = gs?.cameras?.main;
        if (!sprite?.active || !cam) {
            this.enemyIntentBadge.setVisible(false);
            return;
        }
        const L = this.getTopLayout();
        const top = sprite.getTopCenter();
        const sx = (top.x - cam.worldView.x) * cam.zoom;
        const sy = Math.max(L.topClearY + 14, (top.y - cam.worldView.y) * cam.zoom - 18);
        this.enemyIntentBadge.setPosition(Math.round(sx), Math.round(sy));
    }

    clearEnemyUI = () => {
        if (this.enemyHudPanel) { this.enemyHudPanel.destroy(true); this.enemyHudPanel = null; }
        if (this.enemyElementIcon) { this.enemyElementIcon.destroy(); this.enemyElementIcon = null; }
        if (this.enemyNameText) { this.enemyNameText.destroy(); this.enemyNameText = null; }
        if (this.enemyVariantContainer) { this.enemyVariantContainer.destroy(true); this.enemyVariantContainer = null; }
        if (this.enemyVariantTooltip) { this.enemyVariantTooltip.destroy(); this.enemyVariantTooltip = null; }
        if (this.nextEnemyText) { this.nextEnemyText.destroy(); this.nextEnemyText = null; }
        if (this.enemyIntentBadge) { this.enemyIntentBadge.destroy(true); this.enemyIntentBadge = null; }
        if (this.EhpBar) { this.EhpBar.destroy(); this.EhpBar = null; }
        if (this.EspBar) { this.EspBar.destroy(); this.EspBar = null; }
        if (this.enemyStatusBox) this.enemyStatusBox.removeAll(true);
        this.statusSystem?.hideTooltip?.();
    };

    refreshCombatHUD = () => {
        if (!this.sys?.isActive()) return;

        if (this.specialBanner) {
            const special = gameState.specialTurn;
            if (special) {
                const elMeta = ELEMENT_COLORS[special.element] || { hex: colors.text };
                const multStr = special.type === "surge" ? `x${balance.special.surgeMult}` : `x${balance.special.wardMult}`;
                this.specialBanner.setText(`${special.element.toUpperCase()} ${special.type.toUpperCase()} ${multStr}`);
                this.specialBanner.setColor(elMeta.hex);
                this.specialBanner.setVisible(true);
            } else {
                this.specialBanner.setVisible(false);
            }
        }

        if (this.dormantBadge) {
            const cur = gameState.dormantElement;
            const nxt = gameState.nextDormantElement;
            if (cur) {
                const curIcon = ELEMENT_COLORS[cur]?.icon;
                if (curIcon && this.textures.exists(curIcon)) {
                    this.dormantCurIcon.setTexture(curIcon).setDisplaySize(14, 14).setTint(0x777777).setAlpha(0.75).setVisible(true);
                } else {
                    this.dormantCurIcon.setVisible(false);
                }
                if (nxt) {
                    const nxtIcon = ELEMENT_COLORS[nxt]?.icon;
                    if (nxtIcon && this.textures.exists(nxtIcon)) {
                        this.dormantNextIcon.setTexture(nxtIcon).setDisplaySize(12, 12).setTint(0x666666).setAlpha(0.6).setVisible(true);
                    } else {
                        this.dormantNextIcon.setVisible(false);
                    }
                    this.dormantNextLabel.setVisible(true);
                } else {
                    this.dormantNextIcon.setVisible(false);
                    this.dormantNextLabel.setVisible(false);
                }
                this.dormantBadge.setVisible(true);
            } else {
                this.dormantBadge.setVisible(false);
            }
        }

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

        if (this.nextEnemyText?.scene) {
            const nextEl = gameState.nextEnemyElement;
            if (nextEl) {
                const nextMeta = ELEMENT_COLORS[nextEl] || { hex: colors.text };
                this.nextEnemyText.setText(`Next: ${nextEl.toUpperCase()}`);
                this.nextEnemyText.setColor(nextMeta.hex);
                this.nextEnemyText.setVisible(true);
            } else {
                this.nextEnemyText.setVisible(false);
            }
        }

        if (this.beamUI) {
            this.beamUI.updateLegacyIcons?.();
            this.beamUI.updateBeamPreview?.();
        }

        if (this.enemyIntentBadge?.scene) {
            const alive = (gameState.enemy?.health ?? 0) > 0;
            const intent = alive ? this.getEnemyIntentDisplay(gameState.enemy) : { visible: false };
            if (intent.visible) {
                this.intentLabel.setText(intent.text);
                this.intentLabel.setColor(intent.color);
                if (intent.custom) {
                    this.intentIcon.setVisible(false);
                    this.drawStrikeSymbol(this.intentCustomGfx, hexToInt(intent.color), intent.custom === "barrage");
                } else {
                    this.intentCustomGfx.clear();
                    this.intentIcon.setVisible(true);
                    if (intent.frame !== undefined) {
                        this.intentIcon.setTexture(intent.iconKey, intent.frame);
                    } else {
                        this.intentIcon.setTexture(intent.iconKey);
                    }
                    this.intentIcon.setDisplaySize(16, 16);
                }
                const contentW = Math.max(76, Math.round(this.intentLabel.width + 38));
                this.intentBg.clear();
                this.intentBg.fillStyle(hexToInt(colors.panelFill), 0.92);
                this.intentBg.fillRoundedRect(-contentW / 2, -13, contentW, 26, 4);
                this.intentBg.lineStyle(1.5, hexToInt(colors.panelEdge), 0.75);
                this.intentBg.strokeRoundedRect(-contentW / 2, -13, contentW, 26, 4);
                this.intentIcon.setX(-contentW / 2 + 14);
                this.intentLabel.setX(-contentW / 2 + 26);
                this.enemyIntentBadge.setVisible(true);
                this.updateEnemyIntentPosition();
            } else {
                this.enemyIntentBadge.setVisible(false);
            }
        }

        this.beamUI?.updateRefreshButtons();
        this.beamUI?.updateChargeButton();
    };

    relayoutTopBar() {
        const L = this.getTopLayout();

        if (this.playerHudPanel) {
            this.playerHudPanel.setPosition(L.pFrameX, L.pFrameY);
        }
        const pBarX = L.pFrameX + L.framePadX;
        const pNameY = L.pFrameY + L.framePadY + 8;
        const pHpY = L.pFrameY + L.framePadY + L.headerH;
        const pSpY = pHpY + L.hpH + L.barGap;

        this.playerLabel?.setPosition(pBarX, pNameY);
        this.hpBar?.setLayout(pBarX, pHpY, L.barW, L.hpH);
        this.spBar?.setLayout(pBarX, pSpY, L.barW, L.spH);
        this.playerStatusBox?.setPosition(pBarX, L.pFrameY + L.pFrameH + 4);
        this.enemyStatusBox?.setPosition(L.eFrameX + L.eFrameW - L.framePadX, L.eFrameY + L.eFrameH + 26);
        this.statusSystem?.updateStatus(gameState.player, this.playerStatusBox);
        if (gameState.enemy && this.enemyStatusBox?.scene) {
            this.statusSystem?.updateStatus(gameState.enemy, this.enemyStatusBox, true);
        }
        this.chargedBadge?.setPosition(pBarX, L.pFrameY + L.pFrameH + (isTouch ? 42 : 38));
        this.lastStanceBadge?.setPosition(pBarX, L.pFrameY + L.pFrameH + (isTouch ? 66 : 60));

        if (this.centerBar) {
            this.centerBar.setPosition(L.centerX, L.centerY);
        }
        if (this.endlessHudPanel) {
            const leftGapX = Math.round(((L.pFrameX + L.pFrameW) + (L.centerX - L.centerW * 0.5)) * 0.5);
            this.endlessHudPanel.setPosition(leftGapX, L.centerY);
        }
        if (this.unrankedHudPanel) {
            const rightGapX = Math.round(((L.centerX + L.centerW * 0.5) + L.eFrameX) * 0.5);
            this.unrankedHudPanel.setPosition(rightGapX, L.centerY);
        }
        const subHudOffset = this.tutorial?.guidedActive ? 48 : 0;
        this.specialBanner?.setPosition(L.centerX, L.centerY + L.centerH * 0.5 + 4 + subHudOffset);
        this.dormantBadge?.setPosition(L.centerX, L.centerY + L.centerH * 0.5 + 32 + subHudOffset);
        if (this.elementCycleStrip) {
            const cycleOffset = this.tutorial?.skipBtn?.active ? 64 : 18;
            this.elementCycleStrip.setPosition(L.centerX, L.centerY + L.centerH * 0.5 + cycleOffset);
            this.elementCycleStrip.setVisible(Boolean(gameState.rules?.showElementCycle));
        }
        this.heroFeed?.container?.setPosition(Math.round(L.W * 0.12), Math.round(L.H * 0.36));
        this.enemyFeed?.container?.setPosition(Math.round(L.W * 0.78), Math.round(L.H * 0.36));

        this.bossBanner?.setPosition(Math.round(L.W * 0.5), Math.round(L.H * 0.24));
        if (gameState.enemy && this.enemyHudPanel) {
            this.setupEnemyUI(gameState.enemy);
        }
        this.beamUI?.relayout?.();
        this.tutorial?.relayout?.();
    }

    create() {
        const L = this.getTopLayout();

        // Top-Left: Player Frame + Thick HP Bar (number inside) + Thinner SP Bar below
        this.playerHudPanel = makePanel(this, L.pFrameX, L.pFrameY, L.pFrameW, L.pFrameH, {
            originX: 0,
            originY: 0,
            alpha: 0.94
        });
        this.playerHudPanel.setDepth(1);

        const pBarX = L.pFrameX + L.framePadX;
        const pNameY = L.pFrameY + L.framePadY + 8;
        const pHpY = L.pFrameY + L.framePadY + L.headerH;
        const pSpY = pHpY + L.hpH + L.barGap;

        this.playerLabel = makeText(this, pBarX, pNameY, "HERO", "clean", {
            fontSize: "13px",
            fontStyle: "bold",
            color: colors.text
        }).setOrigin(0, 0.5);
        this.playerLabel.setDepth(2);

        this.hpBar = new Healthbar(this, pBarX, pHpY, L.barW, L.hpH, gameState.player.maxHP);
        this.hpBar.setValue(gameState.player.health, 0);
        this.hpBar.setDepth(2);

        this.spBar = new SPbar(this, pBarX, pSpY, L.barW, L.spH, gameState.player.maxShield || 100);
        this.spBar.setValue(gameState.player.shield, 0);
        this.spBar.setDepth(2);

        this.playerStatusBox = this.add.container(pBarX, L.pFrameY + L.pFrameH + 4).setDepth(2);
        this.enemyStatusBox = this.add.container(L.eFrameX + L.eFrameW - L.framePadX, L.eFrameY + L.eFrameH + 26).setDepth(2);
        this.enemyFeed = new FeedText(this, Math.round(L.W * 0.78), Math.round(L.H * 0.36));
        this.heroFeed = new FeedText(this, Math.round(L.W * 0.12), Math.round(L.H * 0.36));
        this.statusSystem = new StatusSystem(this);
        this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);

        // Combat status badges & special banner
        this.specialBanner = makeText(this, L.centerX, L.centerY + L.centerH * 0.5 + 4, '', "clean", {
            fontSize: isTouch ? "13px" : "12px",
            fontStyle: "bold",
            color: colors.highlight,
            backgroundColor: '#141a2bdd',
            padding: { x: 8, y: 2 }
        }).setOrigin(0.5, 0).setDepth(3);
        this.specialBanner.setVisible(false);

        // Compact always-visible Element Cycle strip (shown when level JSON sets showElementCycle: true)
        this.elementCycleStrip = this.add.container(L.centerX, L.centerY + L.centerH * 0.5 + 18).setDepth(3);
        const cycleW = 172;
        const cycleH = 26;
        const cycleBg = this.add.graphics();
        cycleBg.fillStyle(0x141a2b, 0.94);
        cycleBg.fillRoundedRect(-cycleW / 2, -cycleH / 2, cycleW, cycleH, 5);
        cycleBg.lineStyle(1, hexToInt(colors.panelEdge), 0.7);
        cycleBg.strokeRoundedRect(-cycleW / 2, -cycleH / 2, cycleW, cycleH, 5);
        this.elementCycleStrip.add(cycleBg);
        const cycleSeq = ["icon_fire", "icon_wind", "icon_earth", "icon_water", "icon_fire"];
        const cStep = 34;
        const cStart = -((cycleSeq.length - 1) * cStep) / 2;
        cycleSeq.forEach((key, idx) => {
            const ix = cStart + idx * cStep;
            if (this.textures.exists(key)) {
                const ic = this.add.image(ix, 0, key).setOrigin(0.5).setDisplaySize(16, 16);
                this.elementCycleStrip.add(ic);
            }
            if (idx < cycleSeq.length - 1) {
                const arr = makeText(this, ix + cStep / 2, 0, ">", "clean", {
                    fontSize: "11px",
                    fontStyle: "bold",
                    color: colors.highlight
                }).setOrigin(0.5);
                this.elementCycleStrip.add(arr);
            }
        });
        this.elementCycleStrip.setVisible(Boolean(gameState.rules?.showElementCycle));

        // Shop Tide Dormant Element Indicator (not in first roll; rerolls include all elements)
        const dormantW = isTouch ? 216 : 172;
        const dormantH = isTouch ? 24 : 20;
        this.dormantBadge = this.add.container(L.centerX, L.centerY + L.centerH * 0.5 + 32).setDepth(3);
        const dormantBg = this.add.graphics();
        dormantBg.fillStyle(0x141a2b, 0.9);
        dormantBg.fillRoundedRect(-dormantW / 2, -dormantH / 2, dormantW, dormantH, 4);
        dormantBg.lineStyle(1, hexToInt(colors.panelEdge), 0.55);
        dormantBg.strokeRoundedRect(-dormantW / 2, -dormantH / 2, dormantW, dormantH, 4);
        this.dormantCurIcon = this.add.image(isTouch ? -94 : -72, 0, 'icon_fire').setOrigin(0.5).setDisplaySize(14, 14).setTint(0x777777).setAlpha(0.75);
        const dormantText = makeText(this, isTouch ? -82 : -62, 0, 'NOT IN 1ST', "clean", {
            fontSize: isTouch ? "13px" : "10px",
            fontStyle: "bold",
            color: colors.muted
        }).setOrigin(0, 0.5);
        this.dormantNextLabel = makeText(this, 16, 0, 'NEXT:', "clean", {
            fontSize: isTouch ? "13px" : "9px",
            fontStyle: "bold",
            color: colors.muted
        }).setOrigin(0, 0.5);
        this.dormantNextIcon = this.add.image(isTouch ? 74 : 56, 0, 'icon_fire').setOrigin(0.5).setDisplaySize(isTouch ? 14 : 12, isTouch ? 14 : 12).setTint(0x666666).setAlpha(0.6);
        const dormantTooltip = makeText(this, 0, isTouch ? 16 : 14, 'Excluded from first roll (rerolls can draw all elements)', "clean", {
            fontSize: isTouch ? "13px" : "11px",
            color: colors.text,
            backgroundColor: '#141a2bee',
            padding: { x: 8, y: 4 }
        }).setOrigin(0.5, 0);
        dormantTooltip.setVisible(false);
        this.dormantTooltip = dormantTooltip;
        const dormantHit = this.add.zone(0, 0, dormantW, isTouch ? 44 : 24).setInteractive({ useHandCursor: true });
        dormantHit.setData('tooltipKey', 'dormant');
        dormantHit.on('pointerover', (pointer) => {
            if (isTouch || pointer?.wasTouch) return;
            dormantTooltip.setVisible(true);
            this.dormantBadge?.setDepth(25);
        });
        dormantHit.on('pointerout', (pointer) => {
            if (isTouch || pointer?.wasTouch) return;
            dormantTooltip.setVisible(false);
            this.dormantBadge?.setDepth(3);
        });
        dormantHit.on('pointerdown', (pointer, _lx, _ly, event) => {
            if (!isTouch && !pointer?.wasTouch) return;
            event?.stopPropagation?.();
            audioManager.playSfx(this, "ui_click");
            const next = !dormantTooltip.visible;
            this.closeAllTooltips(next ? 'dormant' : null);
            dormantTooltip.setVisible(next);
            this.dormantBadge?.setDepth(next ? 25 : 3);
        });
        this.dormantBadge.add([dormantBg, this.dormantCurIcon, dormantText, this.dormantNextLabel, this.dormantNextIcon, dormantHit, dormantTooltip]);
        this.dormantBadge.setVisible(false);

        this.chargedBadge = makeText(this, pBarX, L.pFrameY + L.pFrameH + (isTouch ? 42 : 38), `CHARGED x${balance.charge.damageMult}`, "clean", {
            fontSize: isTouch ? "13px" : "11px",
            fontStyle: 'bold',
            color: colors.water,
            backgroundColor: '#141a2bdd',
            padding: { x: 6, y: 2 }
        }).setDepth(2);
        this.chargedBadge.setVisible(false);

        this.lastStanceBadge = makeText(this, pBarX, L.pFrameY + L.pFrameH + (isTouch ? 66 : 60), 'LAST STANCE', "clean", {
            fontSize: isTouch ? "13px" : "11px",
            fontStyle: 'bold',
            color: colors.fire,
            backgroundColor: '#141a2bdd',
            padding: { x: 6, y: 2 }
        }).setDepth(2);
        this.lastStanceBadge.setVisible(false);

        this.closeAllTooltips = (exceptKey = null) => {
            if (exceptKey !== 'legacy') {
                this.beamUI?.legacyTooltip?.setVisible(false);
            }
            if (exceptKey !== 'dormant') {
                this.dormantTooltip?.setVisible(false);
                this.dormantBadge?.setDepth(3);
            }
            if (exceptKey !== 'variant') {
                this.enemyVariantTooltip?.setVisible(false);
            }
            if (exceptKey !== 'status') {
                this.statusSystem?.hideTooltip?.();
            }
        };

        // Top-Center: Pause button + Coin count side by side
        this.openPauseMenu = () => {
            if (this.isGameEnding || !this.sys?.isActive()) return;
            if (this.scene.isActive('PauseScene') || this.scene.isPaused('uiScene')) return;
            this.beamUI?.selectionSystem?.clearSelection?.();
            this.closeAllTooltips();
            this.scene.pause('GameScene');
            this.scene.pause('uiScene');
            this.scene.launch('PauseScene');
            this.scene.bringToTop('PauseScene');
        };

        this.centerBar = makePanel(this, L.centerX, L.centerY, L.centerW, L.centerH, { alpha: 0.94 });
        this.centerBar.setDepth(2);

        const pauseOffsetX = -Math.round(L.centerW * 0.27);
        this.pause = this.add.image(pauseOffsetX, 0, 'pauseCoin', 0).setOrigin(0.5);
        this.pause.setDisplaySize(28, 28);
        const pauseHitSize = isTouch ? 64 : 44;
        const pauseHit = this.add.zone(pauseOffsetX, 0, pauseHitSize, pauseHitSize).setInteractive({ useHandCursor: true });
        pauseHit.on('pointerdown', () => {
            if (!this.isGameEnding && this.sys?.isActive() && !this.scene.isActive('PauseScene') && !this.scene.isPaused('uiScene')) {
                audioManager.playSfx(this, "ui_click");
            }
            this.openPauseMenu();
        });

        const div = this.add.rectangle(-4, 0, 2, L.centerH - 16, hexToInt(colors.panelEdge), 0.4);

        this.coinCount = this.initialCoins;
        this.coin = this.add.image(14, 0, 'coin_new').setOrigin(0.5).setDisplaySize(20, 20);
        this.coinText = makeText(this, 28, 0, String(this.coinCount), "number", {
            fontSize: "18px",
            color: colors.highlight
        }).setOrigin(0, 0.5);

        this.centerBar.add([this.pause, pauseHit, div, this.coin, this.coinText]);

        if (this.isEndless) {
            const leftGapX = Math.round(((L.pFrameX + L.pFrameW) + (L.centerX - L.centerW * 0.5)) * 0.5);
            const rightGapX = Math.round(((L.centerX + L.centerW * 0.5) + L.eFrameX) * 0.5);

            this.endlessHudPanel = makePanel(this, leftGapX, L.centerY, isTouch ? 164 : 152, 34, { alpha: 0.94 }).setDepth(2);
            this.endlessHudText = makeText(
                this,
                0,
                0,
                `Kills ${this.endlessKills}, Wave ${this.endlessCycle}`,
                "clean",
                {
                    fontSize: isTouch ? "13px" : "12px",
                    fontStyle: "bold",
                    color: colors.highlight
                }
            ).setOrigin(0.5);
            this.endlessHudPanel.add(this.endlessHudText);

            this.unrankedHudPanel = makePanel(this, rightGapX, L.centerY, isTouch ? 158 : 146, 34, { alpha: 0.94 }).setDepth(2);
            this.unrankedHudText = makeText(
                this,
                0,
                0,
                "Unranked (offline)",
                "clean",
                {
                    fontSize: isTouch ? "13px" : "11px",
                    fontStyle: "bold",
                    color: colors.muted
                }
            ).setOrigin(0.5);
            this.unrankedHudPanel.add(this.unrankedHudText);
            this.unrankedHudPanel.setVisible(!this.endlessRanked);
        }

        this.updateEndlessHUD = ({ kills, ranked } = {}) => {
            if (!this.isEndless || !this.sys?.isActive()) return;
            if (Number.isInteger(kills)) {
                this.endlessKills = kills;
                this.endlessCycle = getCycleNumber(kills);
            }
            this.endlessRanked = typeof ranked === "boolean" ? ranked : endlessSync.isRanked();
            this.endlessHudText?.setText(`Kills ${this.endlessKills}, Wave ${this.endlessCycle}`);
            this.unrankedHudPanel?.setVisible(!this.endlessRanked);
        };

        this.onPauseKey = () => this.openPauseMenu();
        this.input.keyboard?.on('keydown-ESC', this.onPauseKey);
        this.input.keyboard?.on('keydown-P', this.onPauseKey);

        this.onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                this.openPauseMenu();
            }
        };
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', this.onVisibilityChange);
        }

        this.isGameEnding = false;

        if (this.sys?.game?.canvas?.style) {
            this.sys.game.canvas.style.touchAction = 'none';
        }

        // Click/tap on empty space clears any open details panel or touch tooltip
        this.onEmptySpaceTap = (_pointer, currentlyOver) => {
            if (this.tutorial?.isInputBlocked?.()) return;
            const hitTooltipKey = Array.isArray(currentlyOver)
                ? currentlyOver.find(obj => obj?.getData?.('tooltipKey'))?.getData('tooltipKey')
                : null;
            if (!hitTooltipKey) {
                this.closeAllTooltips();
            }
            if (!this.beamUI?.shop?.selectedName) return;
            const hitOption = Array.isArray(currentlyOver) && currentlyOver.some(obj => obj?.getData?.('isOptionTile'));
            if (!hitOption) {
                this.beamUI.selectionSystem.clearSelection();
            }
        };
        this.input.on?.('pointerdown', this.onEmptySpaceTap);

        this.onEnemyUpdated = (enemy) => {
            if (!this.sys?.isActive()) return;
            const dmg = gameState.consumeEnemyDamage();
            if (this.EhpBar) this.EhpBar.setHP(enemy.health, 150, dmg);
            if (this.EspBar) this.EspBar.setSP(enemy.shield, 600);
            if (this.enemyStatusBox?.scene) {
                this.statusSystem.updateStatus(enemy, this.enemyStatusBox, true);
            }
            this.refreshCombatHUD();
        };

        this.lastPlayerHp = gameState.player.health;
        this.onPlayerUpdated = (player) => {
            if (!this.sys?.isActive()) return;
            const dmg = gameState.consumePlayerDamage();
            if (player.health > this.lastPlayerHp) {
                audioManager.playSfx(this, "heal");
            }
            this.lastPlayerHp = player.health;
            this.hpBar.setHP(player.health, 150, dmg);
            this.spBar.setSP(player.shield, 600);
            this.statusSystem.updateStatus(player, this.playerStatusBox);
            this.refreshCombatHUD();
        };

        this.onLastStanceTriggered = () => {
            if (!this.sys?.isActive()) return;
            const curW = this.scale.width;
            const curH = this.scale.height;
            if (!getSetting("reduceFlashing")) {
                const flash = this.add.rectangle(curW / 2, curH / 2, curW, curH, hexToInt(colors.fire), 0.35);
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
                Math.round(curW * 0.23),
                Math.round(curH * 0.4),
                1600,
                undefined,
                "24px",
                colors.panelFill,
                colors.highlight
            );
            this.refreshCombatHUD();
        };

        this.onPlayerDead = () => {
            if (this.isGameEnding || !this.sys?.isActive()) return;
            this.isGameEnding = true;
            if (this.bossBanner) {
                this.bossBanner.destroy(true);
                this.bossBanner = null;
            }
            gameState.clearPendingDamage();
            this.tutorial?.destroy?.();
            this.tutorial = null;
            this.beamUI?.disable();
            if (this.isEndless) {
                endlessSync.markRunEnded();
            }
            this.time.delayedCall(1000, () => {
                if (!this.sys?.isActive()) return;
                this.scene.stop('GameScene');
                if (this.isEndless) {
                    this.scene.start('EndScene', {
                        status: 'lose',
                        endless: true,
                        kills: this.endlessKills,
                        cycle: this.endlessCycle,
                        ranked: endlessSync.isRanked(),
                        turns: gameState.turnInLevel,
                        coins: this.coinCount ?? 0,
                        enemyElement: gameState.enemy?.element ?? null,
                        legacy: { ...gameState.legacy }
                    });
                } else {
                    this.scene.start('EndScene', {
                        status: 'lose',
                        level: this.level,
                        turns: gameState.turnInLevel,
                        coins: this.coinCount ?? 0,
                        enemyElement: gameState.enemy?.element ?? null,
                        legacy: { ...gameState.legacy }
                    });
                }
            });
        };

        this.onLegacyUpdated = () => {
            if (!this.sys?.isActive()) return;
            this.beamUI?.updateLegacyIcons?.();
        };

        this.onEndlessSyncUpdated = (status) => {
            if (!this.isEndless || !this.sys?.isActive()) return;
            this.updateEndlessHUD?.({ ranked: Boolean(status?.ranked) });
        };

        gameState.on('enemy-updated', this.onEnemyUpdated);
        gameState.on('player-updated', this.onPlayerUpdated);
        gameState.on('last-stance-triggered', this.onLastStanceTriggered);
        gameState.on('player-dead', this.onPlayerDead);
        gameState.on('legacy-updated', this.onLegacyUpdated);
        if (this.isEndless) {
            endlessSync.on('sync-updated', this.onEndlessSyncUpdated);
            endlessSync.on('run-unranked', this.onEndlessSyncUpdated);
        }

        this.onScaleResize = () => {
            if (this.sys?.isActive()) {
                this.relayoutTopBar();
                refreshCleanTexts(this);
            }
        };
        this.scale.on('resize', this.onScaleResize);
        if (typeof window !== 'undefined') {
            window.addEventListener('resize', this.onScaleResize);
        }

        this.events.once('shutdown', () => {
            if (this.bossBanner) {
                this.bossBanner.destroy(true);
                this.bossBanner = null;
            }
            gameState.clearPendingDamage();
            this.tutorial?.destroy?.();
            this.tutorial = null;
            this.clearEnemyUI();
            this.statusSystem?.destroy?.();
            this.hpBar?.destroy();
            this.spBar?.destroy();
            this.scale.off('resize', this.onScaleResize);
            if (typeof window !== 'undefined') {
                window.removeEventListener('resize', this.onScaleResize);
            }
            gameState.off('enemy-updated', this.onEnemyUpdated);
            gameState.off('player-updated', this.onPlayerUpdated);
            gameState.off('last-stance-triggered', this.onLastStanceTriggered);
            gameState.off('player-dead', this.onPlayerDead);
            gameState.off('legacy-updated', this.onLegacyUpdated);
            endlessSync.off('sync-updated', this.onEndlessSyncUpdated);
            endlessSync.off('run-unranked', this.onEndlessSyncUpdated);
            this.input.keyboard?.off('keydown-ESC', this.onPauseKey);
            this.input.keyboard?.off('keydown-P', this.onPauseKey);
            if (typeof document !== 'undefined' && this.onVisibilityChange) {
                document.removeEventListener('visibilitychange', this.onVisibilityChange);
            }
            if (this.onPartSelected) {
                this.events.off('core_selected', this.onPartSelected);
                this.events.off('particle_selected', this.onPartSelected);
            }
            if (this.onSceneOver) {
                this.events.off('scene-over', this.onSceneOver);
            }
            if (this.onEmptySpaceTap) {
                this.input.off?.('pointerdown', this.onEmptySpaceTap);
            }
        });

        // Initialize BeamUI Component (bottom strip <= 15% height)
        this.beamUI = new BeamUI(this);
        this.beamUI.container.setDepth(2);

        this.tutorial = new Tutorial(this, {
            tutorialId: this.isEndless ? null : (this.levelRules?.tutorialId ?? gameState.rules?.tutorialId ?? null),
            level: this.isEndless ? null : this.level,
            replayTutorial: this.replayTutorial
        });
        this.relayoutTopBar();
        this.onSceneResume = () => {
            this.tutorial?.onResume?.();
        };
        this.events.on('resume', this.onSceneResume);
        this.events.once('shutdown', () => {
            if (this.onSceneResume) {
                this.events.off('resume', this.onSceneResume);
            }
        });

        this.onPlayerTurnStart = () => {
            gameState.turnInFight += 1;
            gameState.turnInLevel += 1;
            gameState.rerollsUsed = 0;

            if (gameState.turnInLevel > 1) {
                const tier = gameState.enemy?.tier || "fodder";
                const income = balance.coinsPerTurnByTier?.[tier] ?? balance.coinsPerTurnByTier?.fodder ?? 8;
                const cap = gameState.player.charged
                    ? balance.charge.coinCapWhileCharged
                    : balance.coinCap;
                this.coinCount = Math.min(cap, this.coinCount + income);
                this.coinText.setText(String(this.coinCount));
                this.beamUI?.updateSelectionStates?.();
                this.beamUI?.shop?.refreshAffordability?.();
            }

            gameState.specialTurn = rollSpecialTurn(gameState.turnInFight, Math.random, gameState.rules);
            gameState.advanceDormantElement();
            this.tutorial?.prepareTurn?.();
            this.refreshCombatHUD();
        };

        this.showBossBanner = (titleText = "BOSS") => {
            if (!this.sys?.isActive()) return;
            if (this.bossBanner) {
                this.bossBanner.destroy(true);
                this.bossBanner = null;
            }
            const W = this.scale.width;
            const H = this.scale.height;
            const label = makeText(this, 0, 0, String(titleText || "BOSS").toUpperCase(), "pixel", {
                fontSize: isTouch ? "22px" : "24px",
                fontStyle: "bold",
                color: colors.highlight
            }).setOrigin(0.5);

            const bannerW = Math.max(220, Math.ceil(label.width + 64));
            const bannerH = 48;
            const bg = makePanel(this, 0, 0, bannerW, bannerH, { alpha: 0.94 });

            const banner = this.add.container(Math.round(W * 0.5), Math.round(H * 0.24), [bg, label]);
            banner.setDepth(30);
            banner.setAlpha(0);
            this.bossBanner = banner;

            this.tweens.add({
                targets: banner,
                alpha: 1,
                duration: 200,
                ease: 'Sine.easeOut',
                onComplete: () => {
                    if (!banner.active || !this.sys?.isActive()) return;
                    this.tweens.add({
                        targets: banner,
                        alpha: 0,
                        delay: 950,
                        duration: 300,
                        ease: 'Sine.easeIn',
                        onComplete: () => {
                            if (this.bossBanner === banner) this.bossBanner = null;
                            if (banner.active) banner.destroy(true);
                        }
                    });
                }
            });
        };

        this.startCombat = () => {
            this.onPlayerTurnStart();
            this.beamUI.open();
            this.setupEnemyUI(gameState.enemy);
            this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);
            this.tutorial?.onTurnStart?.();
        };

        this.endCombat = () => {
            this.tutorial?.onCombatEnd?.();
            gameState.specialTurn = null;
            this.closeAllTooltips();
            this.beamUI.close();
            this.clearEnemyUI();
            this.refreshCombatHUD();
        };

        this.onSceneOver = (coins) => {
            if (!this.sys?.isActive() || this.isGameEnding) return;
            this.coinCount = coins;
            this.coinText.setText(String(this.coinCount));
            this.endCombat();
            this.statusSystem.updateStatus(gameState.player, this.playerStatusBox);
        };
        this.events.on('scene-over', this.onSceneOver);

        this.onPartSelected = (coins) => {
            this.coinCount = coins;
            this.coinText.setText(String(this.coinCount));
            this.beamUI?.updateRefreshButtons();
            this.beamUI?.updateChargeButton();
            this.beamUI?.updateSelectionStates?.();
            this.beamUI?.shop?.refreshAffordability?.();
        };
        this.events.on('core_selected', this.onPartSelected);
        this.events.on('particle_selected', this.onPartSelected);
    }

    update(time, delta) {
        if (this.isGameEnding) return;
        this.updateEnemyIntentPosition();
        if (this.beamUI) {
            this.beamUI.update(time, delta);
        }
    }
}
