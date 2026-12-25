import Phaser from "phaser";
import { calculateBeamDamage, getLegacyTier, getBeamLegacyMultiplier } from "../data/logics/damageCalculator";
import {
    updateStatus,
    applyImmediateEffects,
    getReaction,
    applyReactionPreDamage,
    applyReactionPostDamage
} from "../data/logics/status";
import { coinMapping } from "../data/coinMapping";
import { delay } from "../utils/delay";
import { gameState } from "../data/gameState";
import balance from "../data/balance.json";
import SelectionSystem from "../systems/SelectionSytem";
import Shop from "./Shop";
import PartRender from "../systems/partRender";
import TextBubbleVfx from "../vfx/TextBubbleVfx";
import { makePanel, makeButton } from "../ui/uiKit.js";
import { colors, hexToInt, makeText } from "../ui/theme.js";
import { getSetting } from "../ui/settings.js";
import { getEndlessRecoveryPct } from "../data/endlessGenerator";
import { getAllowedCores, getAllowedParticles } from "../data/levelLoader.js";
import { endlessSync } from "../net/endlessSync";
import { isTouch } from "../utils/device.js";
import audioManager from "../systems/audioManager.js";

export default class BeamUI {
    constructor(scene) {
        this.scene = scene; // uiScene
        this.add = scene.add;
        this.events = scene.events;
        this.container = this.scene.add.container(0, 0);
        this.beam = {
            core: null,
            particle: null
        };
        this.coreShopGen = 0;
        this.particleShopGen = 0;
        this.prevLegacyTiers = {};
        this.init();
        this.setVisible(false);
    }

    get coinCount() {
        return this.scene.coinCount;
    }
    set coinCount(val) {
        this.scene.coinCount = val;
    }

    async coinLoad() {
        this.coinMap = await coinMapping();
    }

    getStripLayout() {
        const W = this.scene.scale.width;
        const H = this.scene.scale.height;
        const padX = Math.max(8, Math.round(W * 0.008));

        // Derive upper strip limit from GameScene ground/feet Y + safe margin
        const gs = this.scene.scene?.get?.('GameScene');
        const feetY = typeof gs?.getFeetScreenY === 'function' ? gs.getFeetScreenY() : Math.round(H * 0.69);
        const safeMargin = Math.max(20, Math.round(H * 0.038));
        const maxStripY = Math.round(feetY + safeMargin);
        const maxStripH = Math.max(88, H - maxStripY);

        // Target ~20% (desktop) or 25% (touch) of screen height, clamped safely below feet line
        const stripH = Math.min(maxStripH, Math.round(H * (isTouch ? 0.25 : 0.20)));
        const stripY = H - stripH;

        const rowGap = 4;
        const padY = 8;
        const selGap = 4;

        const legacyW = isTouch
            ? Math.max(60, Math.round(W * 0.062))
            : Math.max(38, Math.round(W * 0.052));
        const estW = isTouch
            ? Math.max(54, Math.round(W * 0.056))
            : Math.max(42, Math.round(W * 0.052));
        const fireW = Math.max(60, Math.round(W * 0.079));
        const chargeW = Math.max(60, Math.round(W * 0.077));
        const minDetailsW = isTouch
            ? 144
            : Math.max(144, Math.round(W * 0.19));

        // 7 square slots total across width: 2 tray sockets + 1 reroll + 4 option tiles
        const fixedNonTileW = legacyW + estW + fireW + chargeW + minDetailsW + 52;
        const maxByWidth = Math.floor((W - padX * 2 - fixedNonTileW) / 7);
        const maxByHeight = Math.floor((stripH - padY - rowGap) / 2);
        const tileSize = Math.max(38, Math.min(isTouch ? 62 : 48, maxByWidth, maxByHeight));

        // Far left: reserved Legacy slot
        const legacyH = stripH - 12;
        const legacyX = padX;
        const legacyY = stripY + 6;

        // Left tray: Core & Particle sockets matching tileSize + DMG chip + FIRE/CHARGE
        const socketSize = tileSize;
        const socketY = stripY + Math.round(stripH * 0.5);
        const coreSocketX = legacyX + legacyW + 6 + Math.round(socketSize * 0.5);
        const particleSocketX = coreSocketX + socketSize + 5;

        const estH = Math.min(isTouch ? 64 : 52, stripH - 16);
        const estX = particleSocketX + Math.round(socketSize * 0.5) + 6 + Math.round(estW * 0.5);
        const estY = stripY + Math.round(stripH * 0.5);

        const actionH = 44;
        const actionY = stripY + Math.round(stripH * 0.5);
        const fireX = estX + Math.round(estW * 0.5) + 6 + Math.round(fireW * 0.5);
        const chargeX = fireX + Math.round(fireW * 0.5) + 5 + Math.round(chargeW * 0.5);

        // Right selection area: reroll + 4 square tiles per row, flush right
        const rerollW = tileSize;
        const row1Y = stripY + Math.round((stripH - (tileSize * 2 + rowGap)) * 0.5);
        const row2Y = row1Y + tileSize + rowGap;
        const tilesRowW = 4 * tileSize + 3 * selGap;
        const selStartX = W - padX - tilesRowW;
        const rerollX = selStartX - 5 - rerollW;

        // Fixed Details Panel in the middle between Fire/Charge and the tiles
        const trayRight = chargeX + Math.round(chargeW * 0.5);
        const detailsX = trayRight + 8;
        const detailsY = stripY + 6;
        const detailsW = Math.max(120, rerollX - 8 - detailsX);
        const detailsH = stripH - 12;

        return {
            W,
            H,
            feetY,
            safeMargin,
            stripH,
            stripY,
            padX,
            tileSize,
            rowGap,
            legacyX,
            legacyY,
            legacyW,
            legacyH,
            socketSize,
            socketY,
            coreSocketX,
            particleSocketX,
            estW,
            estH,
            estX,
            estY,
            fireW,
            chargeW,
            actionH,
            actionY,
            fireX,
            chargeX,
            detailsX,
            detailsY,
            detailsW,
            detailsH,
            row1Y,
            row2Y,
            rerollX,
            rerollW,
            selStartX,
            selGap
        };
    }

    init() {
        this.coinLoad();

        this.data = this.scene.cache.json.get('db');
        this.syncAllowedPools();

        this.textBubbleVfx = new TextBubbleVfx(this.scene);
        this.selectionSystem = new SelectionSystem(this);
        this.shop = new Shop(this);
        this.partRender = new PartRender(this);

        this.buildUI();
    }

    drawSocket(gfx, cx, cy, size) {
        const half = size / 2;
        gfx.fillStyle(0x090d16, 0.96);
        gfx.fillRect(cx - half, cy - half, size, size);
        gfx.lineStyle(1, hexToInt(colors.panelEdge), 0.55);
        gfx.strokeRect(cx - half, cy - half, size, size);
    }

    /**
     * Reroll button reusing the original gold square RefreshBtn frame with small bottom-right cost badge (no box).
     */
    createRerollButton(rowType, x, y, size) {
        const c = this.scene.add.container(x, y);
        const icon = this.scene.add.image(size / 2, size / 2, 'refreshBtn').setOrigin(0.5);
        icon.setDisplaySize(size, size);
        const nearest = Phaser?.Textures?.FilterMode?.NEAREST;
        if (nearest !== undefined) {
            icon.texture?.setFilter?.(nearest);
        }

        const costTxt = makeText(this.scene, size - 3, size - 2, String(balance.rerollCost), "number", {
            fontSize: isTouch ? "13px" : "11px",
            fontStyle: "bold",
            color: colors.highlight,
            strokeThickness: 3
        }).setOrigin(1, 1);

        const hit = this.scene.add.zone(size / 2, size / 2, Math.max(44, size), Math.max(44, size))
            .setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => {
            if (this.rerollShop(rowType)) {
                this.pulseIconClick(c);
            }
        });

        c.add([icon, costTxt, hit]);
        c.icon = icon;
        c.costTxt = costTxt;
        c.hitZone = hit;
        c.btnW = size;
        c.btnH = size;
        return c;
    }

    buildUI() {
        const L = this.getStripLayout();

        // Bottom strip frame
        this.consolePanel = makePanel(
            this.scene,
            L.W * 0.5,
            L.stripY + L.stripH * 0.5,
            L.W - 8,
            L.stripH - 2,
            { alpha: 0.96 }
        );

        this.stripDecorGfx = this.scene.add.graphics();
        this.drawStripDecor(L);

        // Reserved far-left Legacy slot
        this.legacySlotLabel = makeText(
            this.scene,
            L.legacyX + L.legacyW * 0.5,
            L.legacyY + 8,
            "LEGACY",
            "clean",
            { fontSize: isTouch ? "13px" : "9px", fontStyle: "bold", color: colors.muted }
        ).setOrigin(0.5);

        this.legacyIconsContainer = this.scene.add.container(L.legacyX, L.legacyY + (isTouch ? 18 : 15));
        this.legacyHitZone = this.scene.add.zone(
            L.legacyX + L.legacyW * 0.5,
            L.legacyY + L.legacyH * 0.5,
            L.legacyW,
            L.legacyH
        ).setInteractive({ useHandCursor: true });
        this.legacyHitZone.setData('tooltipKey', 'legacy');

        this.legacyTooltip = makeText(this.scene, L.legacyX, L.stripY - 8, "", "clean", {
            fontSize: isTouch ? "13px" : "12px",
            color: colors.text,
            backgroundColor: "#141a2bee",
            padding: { x: 8, y: 5 }
        }).setOrigin(0, 1);
        this.legacyTooltip.setDepth(25);
        this.legacyTooltip.setVisible(false);

        this.legacyHitZone.on('pointerover', (pointer) => {
            if (isTouch || pointer?.wasTouch) return;
            this.updateLegacyTooltip();
            this.legacyTooltip?.setVisible(true);
        });
        this.legacyHitZone.on('pointerout', (pointer) => {
            if (isTouch || pointer?.wasTouch) return;
            this.legacyTooltip?.setVisible(false);
        });
        this.legacyHitZone.on('pointerdown', (pointer, _lx, _ly, event) => {
            if (!isTouch && !pointer?.wasTouch) return;
            event?.stopPropagation?.();
            audioManager.playSfx(this.scene, "ui_click");
            const next = !this.legacyTooltip?.visible;
            this.scene.closeAllTooltips?.(next ? 'legacy' : null);
            if (next) {
                this.updateLegacyTooltip();
                this.legacyTooltip?.setVisible(true);
            } else {
                this.legacyTooltip?.setVisible(false);
            }
        });

        // Tray socket small clean labels
        this.coreSocketLabel = makeText(
            this.scene,
            L.coreSocketX,
            L.socketY + Math.round(L.socketSize * 0.5) + (isTouch ? 10 : 8),
            "Core",
            "clean",
            { fontSize: isTouch ? "13px" : "10px", fontStyle: "bold", color: colors.muted }
        ).setOrigin(0.5);

        this.particleSocketLabel = makeText(
            this.scene,
            L.particleSocketX,
            L.socketY + Math.round(L.socketSize * 0.5) + (isTouch ? 10 : 8),
            "Particle",
            "clean",
            { fontSize: isTouch ? "13px" : "10px", fontStyle: "bold", color: colors.muted }
        ).setOrigin(0.5);

        this.midContainer = this.scene.add.container(0, 0);

        // Small Estimated-Damage Chip (clean font, dimmed/blank when no core)
        this.damageReadout = this.scene.add.container(L.estX, L.estY);
        this.drBg = this.scene.add.graphics();
        this.drBg.fillStyle(0x090d16, 0.94);
        this.drBg.fillRect(-L.estW / 2, -L.estH / 2, L.estW, L.estH);
        this.drBg.lineStyle(1, hexToInt(colors.panelEdge), 0.55);
        this.drBg.strokeRect(-L.estW / 2, -L.estH / 2, L.estW, L.estH);

        this.drTitle = makeText(this.scene, 0, isTouch ? -20 : -15, "DMG", "clean", {
            fontSize: isTouch ? "13px" : "10px",
            fontStyle: "bold",
            color: colors.muted
        }).setOrigin(0.5);

        this.dmgValueNum = 0;
        this.dmgValueText = makeText(this.scene, 0, isTouch ? 0 : 2, "", "number", {
            fontSize: "16px",
            fontStyle: "bold",
            color: colors.highlight
        }).setOrigin(0.5);

        this.dmgEffectText = makeText(this.scene, 0, isTouch ? 20 : 18, "", "clean", {
            fontSize: isTouch ? "13px" : "10px",
            fontStyle: "bold",
            color: colors.muted
        }).setOrigin(0.5);
        this.dmgEffectText.setVisible(false);

        this.damageReadout.add([this.drBg, this.drTitle, this.dmgValueText, this.dmgEffectText]);

        // Reaction preview pill shown right above the damage readout before firing
        this.reactionPreview = this.scene.add.container(L.estX, L.stripY - 8);
        this.reactionPreview.setDepth(20);
        this.reactionPreviewBg = this.scene.add.graphics();
        this.reactionPreviewTitle = makeText(this.scene, 0, -22, "", "clean", {
            fontSize: isTouch ? "12px" : "11px",
            fontStyle: "bold",
            color: colors.highlight
        }).setOrigin(0.5);
        this.reactionPreviewDesc = makeText(this.scene, 0, -9, "", "clean", {
            fontSize: isTouch ? "11px" : "10px",
            color: colors.text
        }).setOrigin(0.5);
        this.reactionPreview.add([
            this.reactionPreviewBg,
            this.reactionPreviewTitle,
            this.reactionPreviewDesc
        ]);
        this.reactionPreview.setVisible(false);

        // Fire & Charge Buttons (pixel headline style, standard makeButton frame)
        this.fireBeamBtn = makeButton(this.scene, L.fireX, L.actionY, "FIRE", {
            w: L.fireW,
            h: L.actionH,
            variant: "primary",
            fontSize: "15px",
            onClick: () => {
                if (this.scene?.tutorial && !this.scene.tutorial.canInteract('fire')) return;
                if (!this.beam.core) {
                    this.textBubbleVfx.showText(
                        "Select a Core first",
                        this.fireBeamBtn.x,
                        L.stripY - 22,
                        1200,
                        undefined,
                        "14px",
                        colors.panelFill,
                        colors.highlight
                    );
                    return;
                }
                this.scene?.tutorial?.onActionStart?.();
                this.selectionSystem.clearSelection();
                this.beamAnimation();
            }
        });

        this.chargeBtn = makeButton(this.scene, L.chargeX, L.actionY, "CHARGE", {
            w: L.chargeW,
            h: L.actionH,
            variant: "secondary",
            fontSize: "13px",
            clickSfx: null,
            onClick: () => this.triggerCharge()
        });

        // Right Selection Rows: Top = Core, Bottom = Particle, each starting with Reroll(1)
        this.refreshCoreBtn = this.createRerollButton('core', L.rerollX, L.row1Y, L.rerollW);
        this.refreshParticleBtn = this.createRerollButton('particle', L.rerollX, L.row2Y, L.rerollW);
        this.updateRefreshButtons();

        this.coreContainer = this.scene.add.container(L.selStartX, L.row1Y);
        this.particleContainer = this.scene.add.container(L.selStartX, L.row2Y);
        this.parts = [this.coreContainer, this.particleContainer];

        this.partRender.refreshCore(this.cores, true);
        this.partRender.refreshParticle(this.particles, true);

        this.container.add([
            this.consolePanel,
            this.stripDecorGfx,
            this.legacySlotLabel,
            this.legacyIconsContainer,
            this.legacyHitZone,
            this.legacyTooltip,
            this.coreSocketLabel,
            this.particleSocketLabel,
            this.midContainer,
            this.damageReadout,
            this.reactionPreview,
            this.fireBeamBtn,
            this.chargeBtn,
            this.shop.container,
            this.refreshCoreBtn,
            this.refreshParticleBtn,
            this.coreContainer,
            this.particleContainer
        ]);
    }

    syncAllowedPools() {
        this.cores = getAllowedCores(gameState.rules);
        this.particles = getAllowedParticles(gameState.rules);
        const showLegacy = gameState.rules?.allowLegacy !== false;
        this.legacySlotLabel?.setVisible(showLegacy);
        this.legacyIconsContainer?.setVisible(showLegacy);
        this.legacyHitZone?.setVisible(showLegacy);
        if (this.legacyHitZone) {
            if (showLegacy) this.legacyHitZone.setInteractive({ useHandCursor: true });
            else this.legacyHitZone.disableInteractive();
        }
        if (!showLegacy) {
            this.legacyTooltip?.setVisible(false);
        }
    }

    drawStripDecor(L) {
        const g = this.stripDecorGfx;
        if (!g) return;
        g.clear();
        // Reserved Legacy socket box at far left (only shown when Legacy is unlocked)
        if (gameState.rules?.allowLegacy !== false) {
            g.fillStyle(0x0b101d, 0.85);
            g.fillRect(L.legacyX, L.legacyY, L.legacyW, L.legacyH);
            g.lineStyle(1, hexToInt(colors.panelEdge), 0.35);
            g.strokeRect(L.legacyX, L.legacyY, L.legacyW, L.legacyH);
        }

        // Two beam sockets (Core + Particle) matching tileSize
        this.drawSocket(g, L.coreSocketX, L.socketY, L.socketSize);
        this.drawSocket(g, L.particleSocketX, L.socketY, L.socketSize);
    }

    relayout() {
        const L = this.getStripLayout();
        if (this.consolePanel) {
            this.consolePanel.setPosition(L.W * 0.5, L.stripY + L.stripH * 0.5);
            this.consolePanel.bg?.setSize?.(L.W - 8, L.stripH - 2);
        }
        this.drawStripDecor(L);
        this.legacySlotLabel?.setPosition(L.legacyX + L.legacyW * 0.5, L.legacyY + 8);
        this.legacyIconsContainer?.setPosition(L.legacyX, L.legacyY + (isTouch ? 18 : 15));
        this.legacyHitZone?.setPosition(L.legacyX + L.legacyW * 0.5, L.legacyY + L.legacyH * 0.5).setSize(L.legacyW, L.legacyH);
        this.legacyTooltip?.setPosition(L.legacyX, L.stripY - 8);
        this.updateLegacyIcons();
        this.coreSocketLabel?.setPosition(L.coreSocketX, L.socketY + Math.round(L.socketSize * 0.5) + (isTouch ? 10 : 8));
        this.particleSocketLabel?.setPosition(L.particleSocketX, L.socketY + Math.round(L.socketSize * 0.5) + (isTouch ? 10 : 8));
        this.damageReadout?.setPosition(L.estX, L.estY);
        this.reactionPreview?.setPosition(L.estX, L.stripY - 8);
        this.fireBeamBtn?.setPosition(L.fireX, L.actionY);
        this.chargeBtn?.setPosition(L.chargeX, L.actionY);
        this.refreshCoreBtn?.setPosition(L.rerollX, L.row1Y);
        this.refreshParticleBtn?.setPosition(L.rerollX, L.row2Y);
        this.coreContainer?.setPosition(L.selStartX, L.row1Y);
        this.particleContainer?.setPosition(L.selStartX, L.row2Y);

        this.midContainer?.list?.forEach(child => {
            const type = child.getData?.('slotType');
            if (type === 'core') child.setPosition(L.coreSocketX, L.socketY).setDisplaySize(L.socketSize, L.socketSize);
            else if (type === 'particle') child.setPosition(L.particleSocketX, L.socketY).setDisplaySize(L.socketSize, L.socketSize);
        });

        this.shop?.reposition?.();
    }

    pulseIconClick(target) {
        if (!target || getSetting("reduceFlashing")) return;
        this.scene.tweens.add({
            targets: target,
            scaleX: target.scaleX * 0.94,
            scaleY: target.scaleY * 0.94,
            duration: 60,
            yoyo: true,
            ease: "Sine.easeOut"
        });
    }

    getRowGen(type) {
        if (type === 'core') return this.coreShopGen;
        if (type === 'particle') return this.particleShopGen;
        return 0;
    }

    updateReactionPreview(reaction) {
        if (!this.reactionPreview) return;
        if (!reaction) {
            this.reactionPreview.setVisible(false);
            return;
        }
        const shortEffects = {
            wildfire: `Burn >=${reaction.minBurnValue ?? 8} (${reaction.minBurnDuration ?? 2}t) & 2x tick`,
            sandstorm: `${reaction.shieldDamageMult ?? 2}x shield DMG • Exposed`,
            mire: `Next hit ${Math.round((reaction.miredMult ?? 0.5) * 100)}% DMG`,
            steam: `Cleanse • Scalded (${reaction.scaldedDuration ?? 2}t)`
        };
        const title = reaction.label || String(reaction.id || "").toUpperCase();
        const desc = shortEffects[reaction.id] || "";
        const colHex = reaction.color || colors.highlight;
        this.reactionPreviewTitle.setText(title).setColor(colHex);
        this.reactionPreviewDesc.setText(desc);

        const padX = 10;
        const w = Math.max(128, Math.ceil(Math.max(this.reactionPreviewTitle.width, this.reactionPreviewDesc.width) + padX * 2));
        const h = 34;
        this.reactionPreviewBg.clear();
        this.reactionPreviewBg.fillStyle(0x0b101d, 0.96);
        this.reactionPreviewBg.fillRoundedRect(-w / 2, -h, w, h, 5);
        this.reactionPreviewBg.lineStyle(1.5, hexToInt(colHex), 0.95);
        this.reactionPreviewBg.strokeRoundedRect(-w / 2, -h, w, h, 5);

        const L = this.getStripLayout?.();
        if (L) {
            const clampedX = Math.max(w / 2 + 6, Math.min(L.W - w / 2 - 6, L.estX));
            this.reactionPreview.setPosition(Math.round(clampedX), L.stripY - 6);
        }
        this.reactionPreview.setVisible(true);
    }

    updateBeamPreview() {
        if (!this.dmgValueText) return;
        if (this.dmgCountTween) {
            this.dmgCountTween.stop();
            this.dmgCountTween = null;
        }
        if (!this.beam.core) {
            this.dmgValueNum = 0;
            this.dmgValueText.setText("");
            this.dmgEffectText?.setVisible(false);
            this.updateReactionPreview(null);
            this.damageReadout?.setAlpha(0.35);
            this.updateFireBeamButtonState();
            return;
        }
        this.damageReadout?.setAlpha(1);
        const reaction = getReaction(this.beam.core, this.beam.particle, gameState.rules);
        const previewStatus = reaction?.id === "steam"
            ? (gameState.player.status || []).filter(e => !(reaction.cleanses || ["burn", "poison", "weaken"]).includes(e.type))
            : gameState.player.status;
        const preview = calculateBeamDamage({
            core: this.beam.core,
            particle: this.beam.particle,
            playerStatus: previewStatus,
            enemy: gameState.enemy,
            charged: Boolean(gameState.player.charged),
            stanceCounter: gameState.player.stanceCounter,
            specialTurn: gameState.specialTurn,
            legacy: gameState.legacy,
            rules: gameState.rules
        });
        this.updateReactionPreview(preview.reaction);

        const startVal = this.dmgValueNum ?? 0;
        const targetVal = preview.final;
        this.dmgValueText.setColor(preview.resonance ? colors.success : colors.highlight);
        if (startVal === targetVal || getSetting("reduceFlashing")) {
            this.dmgValueNum = targetVal;
            this.dmgValueText.setText(String(targetVal));
        } else {
            this.dmgCountTween = this.scene.tweens.addCounter({
                from: startVal,
                to: targetVal,
                duration: 200,
                ease: "Sine.easeOut",
                onUpdate: (tw) => {
                    const v = Math.round(tw.getValue());
                    this.dmgValueNum = v;
                    if (this.dmgValueText?.active) {
                        this.dmgValueText.setText(String(v));
                    }
                },
                onComplete: () => {
                    this.dmgValueNum = targetVal;
                    if (this.dmgValueText?.active) {
                        this.dmgValueText.setText(String(targetVal));
                    }
                    this.dmgCountTween = null;
                }
            });
        }

        if (this.dmgEffectText) {
            const tags = [];
            if (preview.resonance) tags.push(`RES`);
            if (preview.resistMult < 1) {
                tags.push(`RES-`);
                this.dmgEffectText.setColor(colors.fire);
            } else if (preview.elementMult > 1) {
                tags.push(`x${preview.elementMult}`);
                this.dmgEffectText.setColor(colors.success);
            } else if (preview.elementMult < 1) {
                tags.push(`x${preview.elementMult}`);
                this.dmgEffectText.setColor(colors.fire);
            } else {
                this.dmgEffectText.setColor(preview.resonance ? colors.success : colors.muted);
            }
            this.dmgEffectText.setText(tags.join(" "));
            this.dmgEffectText.setVisible(tags.length > 0);
        }

        this.updateFireBeamButtonState();
    }

    updateSelectionStates() {
        const disabled = this.beamAnimationRunning || this.menuEnabled === false;
        this.parts?.forEach(container => {
            container?.list?.forEach(btn => {
                const type = btn.getData?.('partType');
                const name = btn.getData?.('partName');
                const cost = btn.getData?.('partCost') ?? 0;
                if (!type || !name) return;

                const isSlotted = this.beam[type] === name;
                const existingCost = this.beam[type] ? (this.shop?.getItemCost?.(this.beam[type]) ?? this.coinMap?.[this.beam[type]] ?? 0) : 0;
                const affordable = cost <= (this.coinCount + existingCost);

                if (disabled) {
                    btn.hitZone?.disableInteractive();
                    btn.setAlpha(0.4);
                    if (btn.sparkleEmitter) {
                        btn.sparkleEmitter.setVisible(false);
                        btn.sparkleEmitter.stop?.();
                    }
                } else {
                    btn.hitZone?.setInteractive({ useHandCursor: true });
                    btn.setAlpha(isSlotted ? 0.55 : (affordable ? 1 : 0.45));
                    if (btn.sparkleEmitter) {
                        if (getSetting("reduceFlashing")) {
                            btn.sparkleEmitter.setVisible(false);
                            btn.sparkleEmitter.stop?.();
                        } else {
                            btn.sparkleEmitter.setVisible(true);
                            btn.sparkleEmitter.setAlpha((isSlotted || !affordable) ? 0.35 : 1);
                            btn.sparkleEmitter.start?.();
                        }
                    }
                }
                btn.costTxt?.setColor(affordable ? colors.highlight : colors.fire);
            });
        });
    }

    refundSlottedParts() {
        if (!this.coinMap) {
            this.clearBeam();
            return;
        }
        let refunded = 0;
        for (const key of Object.keys(this.beam)) {
            const partName = this.beam[key];
            if (partName && this.coinMap[partName]) {
                refunded += this.coinMap[partName];
            }
        }
        if (refunded > 0) {
            this.coinCount += refunded;
            this.scene.coinText?.setText(String(this.coinCount));
        }
        this.clearBeam();
    }

    getEffectiveRerollCost() {
        return (gameState.player.stanceCounter > 0 && balance.lastStance.freeRerolls)
            ? 0
            : balance.rerollCost;
    }

    rerollShop(row = 'all') {
        if (this.beamAnimationRunning || this.menuEnabled === false) return false;
        if (this.scene?.tutorial && !this.scene.tutorial.canInteract('reroll', { row })) return false;
        const L = this.getStripLayout();
        if (gameState.rerollsUsed >= balance.maxRerollsPerTurn) {
            audioManager.playSfx(this.scene, "ui_error");
            this.textBubbleVfx.showText('Max re-rolls reached', L.W * 0.6, L.stripY - 22, 900, undefined, '14px', colors.panelFill, colors.fire);
            return false;
        }
        const cost = this.getEffectiveRerollCost();
        if (this.coinCount < cost) {
            audioManager.playSfx(this.scene, "ui_error");
            return false;
        }

        if (cost > 0) {
            this.coinCount -= cost;
            this.scene.coinText.setText(String(this.coinCount));
            this.textBubbleVfx.showText(`-${cost}`, L.rerollX + 20, L.stripY - 20, 750, undefined, "15px", colors.panelFill, colors.fire);
        }
        gameState.rerollsUsed += 1;
        audioManager.playSfx(this.scene, "option_buy");

        this.selectionSystem.clearSelection();
        this.syncAllowedPools();
        if (row === 'core') {
            this.partRender.refreshCore(this.cores, false);
        } else if (row === 'particle') {
            this.partRender.refreshParticle(this.particles, false);
        } else {
            this.partRender.refreshCore(this.cores, false);
            this.partRender.refreshParticle(this.particles, false);
        }
        this.setMenuOptionsMuted(false);
        this.scene?.tutorial?.onReroll?.(row);
        return true;
    }

    triggerCharge() {
        if (this.beamAnimationRunning || this.menuEnabled === false) return;
        if (this.scene?.tutorial && !this.scene.tutorial.canInteract('charge')) return;
        if (gameState.player.charged || (gameState.player.stanceCounter ?? 0) > 0) return;

        this.scene?.tutorial?.onActionStart?.();
        audioManager.playSfx(this.scene, "charge");
        this.selectionSystem.clearSelection();
        this.disable();
        this.refundSlottedParts();

        gameState.player.charged = true;
        gameState.player.chargeTurn = true;
        this.scene.heroFeed?.AddHealing("CHARGED!");
        this.scene.refreshCombatHUD?.();
        this.scene.events.emit('Enemy-turn');
    }

    updateLegacyTooltip() {
        if (!this.legacyTooltip) return;
        const legacy = gameState.legacy || {};
        const enemyEl = gameState.enemy?.element;
        const lines = [];
        for (const el of Object.keys(balance.elementMatrix)) {
            const count = legacy[el] ?? 0;
            const tier = getLegacyTier(count);
            if (tier <= 0) continue;
            const mult = getBeamLegacyMultiplier(el, enemyEl, legacy, gameState.enemy?.tier);
            const capEl = el.charAt(0).toUpperCase() + el.slice(1);
            lines.push(`${capEl} T${tier} (${count}): x${Number(mult.toFixed(2))}`);
        }
        this.legacyTooltip.setText(lines.length ? lines.join("\n") : "No active Legacy bonus.");
    }

    updateLegacyIcons() {
        if (!this.legacyIconsContainer || !this.scene?.sys?.isActive?.()) return;
        this.legacyIconsContainer.removeAll(true);

        const L = this.getStripLayout();
        const legacy = gameState.legacy || {};
        const elements = Object.keys(balance.elementMatrix);
        const active = [];
        for (const el of elements) {
            const tier = getLegacyTier(legacy[el] ?? 0);
            if (tier > 0) {
                active.push({ el, tier });
            }
        }

        const availH = Math.max(36, L.legacyH - (isTouch ? 21 : 18));
        const rows = active.length;
        const iconSize = rows <= 2 ? 15 : rows === 3 ? 13 : 10;
        const rowGap = rows <= 2 ? 4 : 2;
        const totalH = rows * iconSize + Math.max(0, rows - 1) * rowGap;
        const startY = Math.max(0, Math.floor((availH - totalH) * 0.5));
        const iconGap = 3;
        const reduceFlashing = Boolean(getSetting("reduceFlashing"));

        active.forEach(({ el, tier }, rowIdx) => {
            const prevTier = this.prevLegacyTiers[el] ?? 0;
            const rowW = tier * iconSize + Math.max(0, tier - 1) * iconGap;
            const rowStartX = Math.round((L.legacyW - rowW) * 0.5);
            const cy = startY + rowIdx * (iconSize + rowGap) + Math.round(iconSize * 0.5);
            const iconKey = `icon_${el}`;

            for (let t = 0; t < tier; t++) {
                const cx = rowStartX + t * (iconSize + iconGap) + Math.round(iconSize * 0.5);
                let node;
                if (this.scene.textures?.exists(iconKey)) {
                    node = this.scene.add.image(cx, cy, iconKey).setOrigin(0.5);
                    node.setDisplaySize(iconSize, iconSize);
                } else {
                    node = makeText(this.scene, cx, cy, el[0].toUpperCase(), "clean", {
                        fontSize: `${iconSize}px`,
                        color: colors[el] || colors.text
                    }).setOrigin(0.5);
                }
                this.legacyIconsContainer.add(node);

                if (t >= prevTier && !reduceFlashing && this.scene.tweens) {
                    const baseSX = node.scaleX;
                    const baseSY = node.scaleY;
                    node.setScale(baseSX * 1.4, baseSY * 1.4);
                    this.scene.tweens.add({
                        targets: node,
                        scaleX: baseSX,
                        scaleY: baseSY,
                        duration: 240,
                        ease: "Back.easeOut"
                    });
                }
            }
        });

        for (const el of elements) {
            this.prevLegacyTiers[el] = getLegacyTier(legacy[el] ?? 0);
        }
        if (this.legacyTooltip?.visible) {
            this.updateLegacyTooltip();
        }
    }

    open() {
        this.syncAllowedPools();
        this.drawStripDecor(this.getStripLayout());
        this.setVisible(true);
        this.enable(true);
        this.updateLegacyIcons();
        this.updateBeamPreview();
    }

    close() {
        this.setVisible(false);
        this.disable();
        this.selectionSystem?.clearSelection();
    }

    updateRefreshButtons() {
        const cost = this.getEffectiveRerollCost();
        const isTurnInteractive = !this.beamAnimationRunning && this.menuEnabled !== false;
        const canReroll = isTurnInteractive
            && gameState.rerollsUsed < balance.maxRerollsPerTurn
            && this.coinCount >= cost;

        [this.refreshCoreBtn, this.refreshParticleBtn].forEach(btn => {
            if (!btn) return;
            if (isTurnInteractive) {
                btn.hitZone?.setInteractive({ useHandCursor: canReroll });
            } else {
                btn.hitZone?.disableInteractive();
            }
            if (canReroll) {
                btn.setAlpha(1);
                btn.icon?.clearTint?.();
            } else {
                btn.setAlpha(0.4);
                btn.icon?.setTint?.(0x777777);
            }
            if (btn.costTxt) {
                btn.costTxt.setText(String(cost));
                if (cost === 0) {
                    btn.costTxt.setColor(colors.success);
                } else {
                    btn.costTxt.setColor(this.coinCount >= cost ? colors.highlight : colors.fire);
                }
            }
        });
    }

    updateFireBeamButtonState() {
        if (!this.fireBeamBtn) return;
        const canFire = !this.beamAnimationRunning && this.menuEnabled !== false;
        const hasCore = Boolean(this.beam?.core);
        this.fireBeamBtn.setEnabled(canFire);

        if (this.firePulseTween) {
            this.firePulseTween.stop();
            this.firePulseTween = null;
        }
        this.fireBeamBtn.setScale(1);

        if (canFire && hasCore && !getSetting("reduceFlashing")) {
            this.firePulseTween = this.scene.tweens.add({
                targets: this.fireBeamBtn,
                scale: { from: 1, to: 1.04 },
                duration: 650,
                yoyo: true,
                repeat: -1,
                ease: "Sine.easeInOut"
            });
        }
    }

    updateChargeButton() {
        if (!this.chargeBtn) return;
        const canCharge = !this.beamAnimationRunning
            && this.menuEnabled !== false
            && !gameState.player.charged
            && (gameState.player.stanceCounter ?? 0) <= 0;

        if (this.chargeGlowTween) {
            this.chargeGlowTween.stop();
            this.chargeGlowTween = null;
        }
        this.chargeBtn.setScale(1);
        this.chargeBtn.setEnabled(canCharge);

        if (canCharge) {
            this.chargeBtn.labelText?.setColor(colors.text);
            if (!getSetting("reduceFlashing")) {
                this.chargeGlowTween = this.scene.tweens.add({
                    targets: this.chargeBtn,
                    scale: { from: 1, to: 1.03 },
                    duration: 850,
                    yoyo: true,
                    repeat: -1,
                    ease: "Sine.easeInOut"
                });
            }
        } else {
            this.chargeBtn.labelText?.setColor(colors.muted);
        }
    }

    setMenuOptionsMuted(muted) {
        if (this.fireBeamBtn) {
            this.fireBeamBtn.setEnabled(!muted);
        }
        this.updateFireBeamButtonState();
        this.updateSelectionStates();
        this.updateRefreshButtons();
        this.updateChargeButton();
    }

    enable(isFirstDraw = true) {
        this.syncAllowedPools();
        this.menuEnabled = true;
        this.partRender.refresh(isFirstDraw);
        this.setMenuOptionsMuted(false);
    }

    disable() {
        this.menuEnabled = false;
        this.setMenuOptionsMuted(true);
        this.selectionSystem?.clearSelection();
    }

    setVisible(visible) {
        this.container.setVisible(visible);
    }

    clearBeam() {
        Object.keys(this.beam).forEach(key => this.beam[key] = null);
        this.midContainer.removeAll(true);
        this.beamAnimationRunning = false;
        this.updateBeamPreview();
        this.updateSelectionStates();
    }

    get playerStatus() {
        return gameState.player;
    }
    get enemyStatus() {
        return gameState.enemy;
    }

    async damageHandler() {
        const GameScene = this.scene.scene.get('GameScene');
        const shieldBefore = gameState.enemy.shield;
        const wasCharged = Boolean(gameState.player.charged);
        const reaction = getReaction(this.beam.core, this.beam.particle, gameState.rules);
        const isPreDamageHeroEffect = (e) => e.for === "hero" && (e.type === "cleanse" || e.type === "attack_up");

        const preApplied = await updateStatus(gameState.player, gameState.enemy, this.beam, {
            charged: wasCharged,
            rules: gameState.rules,
            filter: isPreDamageHeroEffect
        });
        const steamPre = applyReactionPreDamage(gameState.player, reaction);
        const preImmediate = await applyImmediateEffects(gameState.player, null, this.scene.heroFeed, null, { rules: gameState.rules });

        const cleansedTypes = new Set(steamPre?.cleansed || []);
        for (const ev of (preImmediate?.heroEvents || [])) {
            if (ev.type === "cleanse" && Array.isArray(ev.cleansed)) {
                ev.cleansed.forEach(t => cleansedTypes.add(t));
            }
        }
        for (const t of cleansedTypes) {
            GameScene?.particles?.playStatusExpired?.(GameScene.hero, t, "cleansed");
        }
        if (reaction?.id === "steam" && cleansedTypes.size > 0) {
            this.scene.heroFeed?.AddHealing("CLEANSED!");
        }
        for (const item of (preApplied || [])) {
            if (item.target === "hero" && item.type === "attack_up") {
                GameScene?.particles?.playStatusApplied?.(GameScene.hero, "attack_up", { yOffset: -20 });
            }
        }

        const result = calculateBeamDamage({
            core: this.beam.core,
            particle: this.beam.particle,
            playerStatus: gameState.player.status,
            enemy: gameState.enemy,
            charged: wasCharged,
            stanceCounter: gameState.player.stanceCounter,
            specialTurn: gameState.specialTurn,
            legacy: gameState.legacy,
            rules: gameState.rules
        });

        if (balance.DEBUG_BALANCE) {
            console.table([{
                core: result.core,
                particle: result.particle,
                reaction: result.reaction?.id ?? "none",
                exposed: result.exposed,
                base: result.base,
                particleBonus: result.particleBonus,
                resonance: result.resonance,
                attackUp: result.attackUp,
                weakened: result.weakened,
                charged: result.charged,
                stance: result.stance,
                special: result.special,
                legacyN: result.legacyN,
                legacyMult: Number(result.legacyMult.toFixed(4)),
                resistMult: result.resistMult,
                elementMult: result.elementMult,
                absorbFraction: Number(result.absorbFraction.toFixed(3)),
                final: result.final,
                shieldDmg: result.shieldDmg,
                hpDmg: result.hpDmg
            }]);
        }

        const enemyHpBefore = gameState.enemy.health;
        gameState.enemy.shield = Math.max(0, gameState.enemy.shield - result.shieldDmg);
        gameState.enemy.health = Math.max(0, gameState.enemy.health - result.hpDmg);
        gameState.recordHealthLoss(
            gameState.enemy,
            "general",
            Math.max(0, enemyHpBefore - gameState.enemy.health)
        );

        const hadWardBefore = Boolean(gameState.player.status?.some(e => e.type === "ward"));
        const postApplied = await updateStatus(gameState.player, gameState.enemy, this.beam, {
            charged: wasCharged,
            rules: gameState.rules,
            filter: (e) => !isPreDamageHeroEffect(e)
        });
        const reactionResult = applyReactionPostDamage(gameState.player, gameState.enemy, reaction, {
            charged: wasCharged
        });
        const pendingBreakShield = (gameState.enemy.status || [])
            .filter(e => e.type === "break_shield")
            .reduce((sum, e) => sum + (e.value ?? 0), 0);
        const predictedEnemyShieldAfter = Math.max(0, gameState.enemy.shield - pendingBreakShield);
        if (shieldBefore > 0 && predictedEnemyShieldAfter < shieldBefore) {
            audioManager.playSfx(this.scene, predictedEnemyShieldAfter <= 0 ? "shield_break" : "shield_hit");
        }
        const postImmediate = await applyImmediateEffects(gameState.player, gameState.enemy, this.scene.heroFeed, this.scene.enemyFeed, { rules: gameState.rules });
        const hasWardAfter = Boolean(gameState.player.status?.some(e => e.type === "ward"));

        if (reaction) {
            GameScene?.particles?.playReactionBurst?.(reaction, GameScene.enemySprite, GameScene.hero);
        }

        // Visual feedback for newly applied / stacked statuses on hero and enemy
        const TIMED_VISUAL_TYPES = new Set(["burn", "poison", "attack_down", "regen", "exposed", "mired", "scalded", "attack_up"]);
        let heroApplyIdx = 0;
        let enemyApplyIdx = 0;
        for (const item of (postApplied || [])) {
            if (!TIMED_VISUAL_TYPES.has(item.type)) continue;
            if (item.target === "hero") {
                GameScene?.particles?.playStatusApplied?.(GameScene.hero, item.type, {
                    yOffset: -14 - heroApplyIdx * 18
                });
                heroApplyIdx += 1;
            } else {
                if (reaction?.id === "wildfire" && item.type === "burn") {
                    continue;
                }
                const labelOverride = item.type === "poison" && (item.stacks ?? 1) > 1
                    ? `POISON x${item.stacks}`
                    : null;
                GameScene?.particles?.playStatusApplied?.(GameScene.enemySprite, item.type, {
                    labelOverride,
                    yOffset: -14 - enemyApplyIdx * 18
                });
                enemyApplyIdx += 1;
            }
        }
        if (reaction?.id === "wildfire" && reactionResult?.applied?.includes("burn")) {
            const label = reactionResult.doubled
                ? `BURN 2x (${reactionResult.value}/t)`
                : `BURN (${reactionResult.value}/t)`;
            GameScene?.particles?.playStatusApplied?.(GameScene.enemySprite, "burn", {
                labelOverride: label,
                yOffset: -14 - enemyApplyIdx * 18
            });
            enemyApplyIdx += 1;
        } else if (Array.isArray(reactionResult?.applied)) {
            for (const type of reactionResult.applied) {
                GameScene?.particles?.playStatusApplied?.(GameScene.enemySprite, type, {
                    yOffset: -14 - enemyApplyIdx * 18
                });
                enemyApplyIdx += 1;
            }
        }
        if (!hadWardBefore && hasWardAfter) {
            GameScene?.particles?.playStatusApplied?.(GameScene.hero, "ward", {
                yOffset: -14 - heroApplyIdx * 18
            });
        }
        if (postImmediate?.heroEvents?.some(e => e.type === "heal" && e.reducedByPoison)) {
            GameScene?.particles?.playStatusTick?.(GameScene.hero, "poison", "PSN -50% HEAL", {
                flash: false,
                yOffset: -36
            });
        }

        if (gameState.enemy.charging && shieldBefore > 0 && gameState.enemy.shield <= 0) {
            gameState.enemy.charging = false;
            gameState.enemy.weakNext = true;
            GameScene?.variantFx?.showStaggered(GameScene.enemySprite);
        }

        const coreElement = this.beam.core ? this.data.core[this.beam.core]?.element : null;
        if (coreElement && gameState.enemy.resistSet?.has(coreElement)) {
            GameScene?.variantFx?.showResistFeedback(this.scene, "resist");
        } else if (result.elementMult >= 1.5) {
            GameScene?.variantFx?.showResistFeedback(this.scene, "weak");
        }
        if (!wasCharged) {
            gameState.updateLegacy(coreElement);
        }
        gameState.player.charged = false;

        gameState.notifyAll();
        this.scene.refreshCombatHUD?.();

        if (result.hpDmg > 0) this.scene.enemyFeed.AddDamage("HP -" + result.hpDmg);
        if (result.shieldDmg > 0) this.scene.enemyFeed.AddDamage("SP -" + result.shieldDmg);
    }

    handleEnemyDefeated() {
        if (gameState.enemy && !gameState.enemy._deathSfxPlayed) {
            gameState.enemy._deathSfxPlayed = true;
            audioManager.playSfx(this.scene, "enemy_death");
        }
        const GameScene = this.scene.scene.get('GameScene');
        GameScene?.variantFx?.cleanup();
        GameScene?.particles?.clearSide?.("enemy", true);
        if (GameScene?.enemySprite?.active) {
            GameScene.enemySprite.destroy();
        }
        const tier = gameState.enemy?.tier || "fodder";
        const tierRule = balance.killRewardByTier?.[tier];
        const rawReward = gameState.enemy?.reward ?? 0;
        let reward = 0;
        if (typeof tierRule === "number") {
            reward = tierRule;
        } else if (tierRule && typeof tierRule === "object") {
            reward = rawReward > 0
                ? Math.max(tierRule.min ?? 1, Math.round(rawReward * (tierRule.mult ?? 1)))
                : 0;
        } else {
            reward = rawReward;
        }
        this.scene.coinCount = Math.max(
            this.scene.coinCount,
            Math.min(balance.coinCap, this.scene.coinCount + reward)
        );
        this.scene.coinText?.setText(String(this.scene.coinCount));

        const maxShield = gameState.player.maxShield ?? balance.playerMaxShield;
        const maxHP = gameState.player.maxHP ?? balance.playerMaxHealth;

        if (GameScene?.isEndless) {
            const pct = getEndlessRecoveryPct(tier, GameScene.endlessKills ?? 0);
            const spGain = Math.round(maxShield * pct);
            const hpGain = Math.round(maxHP * pct);
            gameState.player.shield = Math.min(maxShield, gameState.player.shield + spGain);
            gameState.player.health = Math.min(maxHP, gameState.player.health + hpGain);
            if (tier === "boss") {
                gameState.player.stanceUsed = false;
            }
            gameState.notifyPlayerUpdated();

            GameScene.endlessKills = (GameScene.endlessKills ?? 0) + 1;
            const updatedSave = endlessSync.recordLocalKill({
                baseSave: GameScene.endlessSave,
                gameState,
                coins: this.scene.coinCount
            });
            GameScene.endlessSave = updatedSave;
            this.scene.updateEndlessHUD?.({
                kills: GameScene.endlessKills,
                ranked: endlessSync.isRanked()
            });
        } else {
            gameState.player.shield = Math.min(maxShield, gameState.player.shield + balance.recovery.shield);
            gameState.player.health = Math.min(maxHP, gameState.player.health + balance.recovery.health);
            gameState.notifyPlayerUpdated();
        }

        this.scene.events.emit('scene-over', this.scene.coinCount);
        this.close();
    }

    async beamAnimation() {
        if (this.beamAnimationRunning) return;
        if (!this.scene?.sys?.isActive() || this.scene.isGameEnding) return;
        this.scene?.tutorial?.onActionStart?.();
        this.beamAnimationRunning = true;
        this.disable();
        const GameScene = this.scene.scene.get('GameScene');
        if (!GameScene || !GameScene.sys?.isActive()) {
            this.beamAnimationRunning = false;
            return;
        }

        await GameScene.beamFire({ ...this.beam });
        if (!this.scene?.sys?.isActive() || !GameScene?.sys?.isActive()) {
            this.beamAnimationRunning = false;
            return;
        }

        await this.damageHandler();
        if (!this.scene?.sys?.isActive() || !GameScene?.sys?.isActive()) {
            this.beamAnimationRunning = false;
            return;
        }

        await delay(this.scene, 1300);
        if (!this.scene?.sys?.isActive() || !GameScene?.sys?.isActive()) {
            this.beamAnimationRunning = false;
            return;
        }

        GameScene.clearBeam();
        this.clearBeam();

        if (gameState.player.health <= 0 || this.scene.isGameEnding) {
            this.close();
            return;
        }

        if (gameState.enemy.health <= 0) {
            this.handleEnemyDefeated();
        } else {
            await delay(this.scene, 500);
            if (!this.scene?.sys?.isActive() || !GameScene?.sys?.isActive() || gameState.player.health <= 0 || this.scene.isGameEnding) {
                return;
            }
            this.scene.events.emit('Enemy-turn');
        }
    }

    update(_time, _delta) {}
}
