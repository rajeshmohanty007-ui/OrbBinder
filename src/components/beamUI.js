import Phaser from "phaser";
import { calculateBeamDamage } from "../data/logics/damageCalculator";
import { updateStatus, applyImmediateEffects } from "../data/logics/status";
import { coinMapping } from "../data/coinMapping";
import { delay } from "../utils/delay";
import { gameState } from "../data/gameState";
import balance from "../data/balance.json";
import SelectionSystem from "../systems/SelectionSytem";
import Shop from "./Shop";
import PartRender from "../systems/partRender";
import MessageSystem from "../utils/MessegeSystem";
import TextBubbleVfx from "../vfx/TextBubbleVfx";
import Timer from "./timer";
import { makePanel, makeButton } from "../ui/uiKit.js";
import { colors, hexToInt, textStyles } from "../ui/theme.js";
import { getSetting } from "../ui/settings.js";

export default class BeamUI {
    constructor(scene) {
        this.scene = scene; // uiScene
        this.add = scene.add;
        this.events = scene.events;
        this.container = this.scene.add.container(0, 0);
        this.beam = {
            core: null,
            particle: null,
            ring: null
        };
        this.coreShopGen = 0;
        this.particleShopGen = 0;
        this.ringShopGen = 0;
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

    init() {
        this.coinLoad();

        this.data = this.scene.cache.json.get('db');
        this.cores = ["pyro", "blaze", "magma", "litho", "stone", "flora", "gale", "cyclone", "tornado", "flood", "aqua", "hydro"];
        this.particles = ["amber", "cinder", "ash", "waves", "foam", "rain", "zephyr", "gust", "draft", "leaves", "sand", "fossil"];
        this.rings = ["yellow", "purple", "black"];

        this.textBubbleVfx = new TextBubbleVfx(this.scene);
        this.selectionSystem = new SelectionSystem(this);
        this.shop = new Shop(this);
        this.partRender = new PartRender(this);
        this.messageSystem = new MessageSystem(this.scene);
        this.timer = new Timer(this.scene, 368, 506, 264, 12, balance.turnTimerSeconds * 1000, 0xffd27a, () => {
            this.timer.hide();
            if (!this.scene?.sys?.isActive() || this.scene.isGameEnding) return;
            if (this.beam.core) {
                this.beamAnimation();
            } else {
                this.refundSlottedParts();
                this.scene.events.emit('Enemy-turn');
            }
        });

        this.buildUI();
    }

    buildUI() {
        // Console Frame (bottom band y=340..540, 3 zones on 8px grid)
        this.consolePanel = makePanel(this.scene, 480, 440, 960, 200);
        const zonesG = this.scene.add.graphics();
        // Left zone: Legacy (x=8..92)
        zonesG.fillStyle(0x0d1220, 0.72);
        zonesG.fillRoundedRect(-472, -92, 84, 184, 4);
        zonesG.lineStyle(1, 0x2b3654, 0.9);
        zonesG.strokeRoundedRect(-472, -92, 84, 184, 4);
        // Center zone: Beam Builder (x=96..644)
        zonesG.fillStyle(0x0d1220, 0.45);
        zonesG.fillRoundedRect(-384, -92, 548, 184, 4);
        zonesG.lineStyle(1, 0x2b3654, 0.8);
        zonesG.strokeRoundedRect(-384, -92, 548, 184, 4);
        // Right zone: Inspector/Shop (x=648..952)
        zonesG.fillStyle(0x0d1220, 0.72);
        zonesG.fillRoundedRect(168, -92, 304, 184, 4);
        zonesG.lineStyle(1, 0x2b3654, 0.9);
        zonesG.strokeRoundedRect(168, -92, 304, 184, 4);
        // Amber accent ticks on zone dividers
        zonesG.lineStyle(1, hexToInt(colors.panelEdge), 0.35);
        zonesG.lineBetween(-384, -84, -384, 84);
        zonesG.lineBetween(168, -84, 168, 84);
        this.consolePanel.add(zonesG);

        // Beam maker logic
        this.beamMakerBG = this.scene.add.rectangle(9.6, 10.8, 124.8, 124.8, 0x000000, 1).setOrigin(0, 0);
        this.beamMaker = this.scene.add.image(0, 0, 'beamMaker');
        this.beamMaker.setDisplaySize(144, 144);
        this.beamMaker.setOrigin(0, 0);
        this.beamMakerContainer = this.scene.add.container(96, 344);
        this.midContainer = this.scene.add.container(0, 0);
        this.beamMakerContainer.add(this.beamMakerBG);
        this.beamMakerContainer.add(this.midContainer);
        this.beamMakerContainer.add(this.beamMaker);

        // Adding Row Reroll Buttons + cost label
        this.refreshBtn = this.scene.add.container(336, 351);
        this.refreshCoreBtn = this.scene.add.image(0, 0, 'refreshBtn');
        this.refreshCoreBtn.setOrigin(0, 0);
        this.refreshCoreBtn.setDisplaySize(48, 48);
        this.refreshCoreBtn.on('pointerdown', () => {
            this.pulseIconClick(this.refreshCoreBtn);
            this.rerollShop('core');
        });

        this.refreshParticleBtn = this.scene.add.image(0, 48, 'refreshBtn');
        this.refreshParticleBtn.setOrigin(0, 0);
        this.refreshParticleBtn.setDisplaySize(48, 48);
        this.refreshParticleBtn.on('pointerdown', () => {
            this.pulseIconClick(this.refreshParticleBtn);
            this.rerollShop('particle');
        });

        // Step 6: Clear cost chip near reroll buttons
        this.rerollChipBg = this.scene.add.graphics();
        this.rerollChipBg.fillStyle(0x111829, 0.95);
        this.rerollChipBg.fillRoundedRect(2, 102, 44, 28, 4);
        this.rerollChipBg.lineStyle(1, hexToInt(colors.panelEdge), 0.65);
        this.rerollChipBg.strokeRoundedRect(2, 102, 44, 28, 4);

        this.rerollCoinIcon = this.scene.add.image(14, 116, 'pauseCoin', 1).setOrigin(0.5);
        this.rerollCoinIcon.setDisplaySize(16, 16);

        this.rerollCostText = this.scene.add.text(31, 116, String(balance.rerollCost), {
            ...textStyles.SMALL,
            fontStyle: 'bold',
            color: colors.highlight
        }).setOrigin(0.5);

        this.refreshBtn.add([this.refreshCoreBtn, this.refreshParticleBtn, this.rerollChipBg, this.rerollCoinIcon, this.rerollCostText]);
        this.updateRefreshButtons();

        // Adding UI elements
        this.coreContainer = this.scene.add.container(384, 351);
        this.particleContainer = this.scene.add.container(384, 399);
        this.ringContainer = this.scene.add.container(384, 447);
        this.parts = [this.coreContainer, this.particleContainer, this.ringContainer];

        // Step 2: Row headers (CORE / PARTICLE / RING)
        this.rowLabels = this.scene.add.container(580, 0);
        [
            { text: "CORE", y: 375 },
            { text: "PARTICLE", y: 423 },
            { text: "RING", y: 471 }
        ].forEach(({ text, y }) => {
            const lbl = this.scene.add.text(0, y, text, {
                ...textStyles.SMALL,
                color: colors.muted
            }).setOrigin(0, 0.5);
            this.rowLabels.add(lbl);
        });
        this.partRender.refreshCore(this.cores, true);
        this.partRender.refreshParticle(this.particles);
        this.partRender.refreshRing();

        // Step 4: Damage Readout card attached next to beamMaker (x=244..332)
        this.damageReadout = this.scene.add.container(288, 416);
        const drBg = this.scene.add.graphics();
        drBg.fillStyle(0x111829, 0.95);
        drBg.fillRoundedRect(-44, -68, 88, 136, 4);
        drBg.lineStyle(1.5, hexToInt(colors.panelEdge), 0.55);
        drBg.strokeRoundedRect(-44, -68, 88, 136, 4);
        this.damageReadout.add(drBg);

        const drTitle = this.scene.add.text(0, -52, "EST. DMG", {
            ...textStyles.SMALL,
            color: colors.muted
        }).setOrigin(0.5);

        this.dmgValueNum = 0;
        this.dmgValueText = this.scene.add.text(0, -18, "--", {
            ...textStyles.TITLE,
            fontSize: "28px",
            color: colors.muted
        }).setOrigin(0.5);

        this.dmgEffectText = this.scene.add.text(0, 18, "", {
            ...textStyles.SMALL,
            color: colors.muted
        }).setOrigin(0.5);
        this.dmgEffectText.setVisible(false);

        this.resBadge = this.scene.add.container(0, 46);
        const resBg = this.scene.add.graphics();
        resBg.fillStyle(0x102e1f, 0.95);
        resBg.fillRoundedRect(-38, -12, 76, 24, 4);
        resBg.lineStyle(1, hexToInt(colors.success), 0.9);
        resBg.strokeRoundedRect(-38, -12, 76, 24, 4);
        const resTxt = this.scene.add.text(0, 0, `RES x${balance.resonanceMultiplier}`, {
            ...textStyles.SMALL,
            color: colors.success
        }).setOrigin(0.5);
        this.resBadge.add([resBg, resTxt]);
        this.resBadge.setVisible(false);

        this.damageReadout.add([drTitle, this.dmgValueText, this.dmgEffectText, this.resBadge]);

        this.fireBeamBtn = makeButton(this.scene, 168, 512, "Fire Beam", {
            w: 144,
            h: 44,
            variant: "primary",
            onClick: () => {
                if (!this.beam.core) {
                    this.textBubbleVfx.showText(
                        "You cannot fire beam without core",
                        this.fireBeamBtn.x,
                        this.fireBeamBtn.y - 28,
                        2000,
                        textStyles.LABEL.fontFamily,
                        "16px",
                        colors.panelFill,
                        colors.highlight
                    );
                    return;
                }
                this.timer.hide();
                this.beamAnimation();
            }
        });

        this.chargeBtn = makeButton(this.scene, 296, 512, "CHARGE", {
            w: 104,
            h: 44,
            variant: "secondary",
            onClick: () => this.triggerCharge()
        });

        // Add all sub-elements to master container for clean show/hide
        this.container.add([this.consolePanel, this.beamMakerContainer, this.damageReadout, this.refreshBtn, this.coreContainer, this.particleContainer, this.ringContainer, this.rowLabels, this.fireBeamBtn, this.chargeBtn]);
    }

    pulseIconClick(target) {
        if (!target || getSetting("reduceFlashing")) return;
        this.scene.tweens.add({
            targets: target,
            scaleX: target.scaleX * 0.9,
            scaleY: target.scaleY * 0.9,
            duration: 70,
            yoyo: true,
            ease: "Sine.easeOut"
        });
    }

    getRowGen(type) {
        if (type === 'core') return this.coreShopGen;
        if (type === 'particle') return this.particleShopGen;
        if (type === 'ring') return this.ringShopGen;
        return 0;
    }

    updateBeamPreview() {
        if (!this.dmgValueText) return;
        if (this.dmgCountTween) {
            this.dmgCountTween.stop();
            this.dmgCountTween = null;
        }
        if (!this.beam.core) {
            this.dmgValueNum = 0;
            this.dmgValueText.setText("--");
            this.dmgValueText.setColor(colors.muted);
            this.dmgEffectText?.setVisible(false);
            this.resBadge?.setVisible(false);
            this.updateFireBeamButtonState();
            return;
        }
        const preview = calculateBeamDamage({
            core: this.beam.core,
            particle: this.beam.particle,
            ring: this.beam.ring,
            playerStatus: gameState.player.status,
            enemy: gameState.enemy,
            charged: Boolean(gameState.player.charged),
            stanceCounter: gameState.player.stanceCounter,
            specialTurn: gameState.specialTurn,
            legacy: gameState.legacy
        });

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
                duration: 240,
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
            if (preview.resistMult < 1) {
                this.dmgEffectText.setText(`▼ RESIST`);
                this.dmgEffectText.setColor(colors.danger);
            } else if (preview.elementMult > 1) {
                this.dmgEffectText.setText(`▲ x${preview.elementMult}`);
                this.dmgEffectText.setColor(colors.success);
            } else if (preview.elementMult < 1) {
                this.dmgEffectText.setText(`▼ x${preview.elementMult}`);
                this.dmgEffectText.setColor(colors.danger);
            } else {
                this.dmgEffectText.setText(`• x1`);
                this.dmgEffectText.setColor(colors.muted);
            }
            this.dmgEffectText.setVisible(true);
        }

        if (this.resBadge) {
            this.resBadge.setVisible(Boolean(preview.resonance));
        }
        this.updateFireBeamButtonState();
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
            this.scene.coinText?.setText(this.coinCount);
        }
        this.clearBeam();
    }

    getEffectiveRerollCost() {
        return (gameState.player.stanceCounter > 0 && balance.lastStance.freeRerolls)
            ? 0
            : balance.rerollCost;
    }

    rerollShop(row = 'all') {
        if (this.beamAnimationRunning || this.menuEnabled === false) return;
        if (gameState.rerollsUsed >= balance.maxRerollsPerTurn) {
            this.textBubbleVfx.showText('Max re-rolls reached', 360, 335, 1000, textStyles.LABEL.fontFamily, '16px', colors.panelFill, colors.danger);
            return;
        }
        const cost = this.getEffectiveRerollCost();
        if (this.coinCount < cost) return;

        if (cost > 0) {
            this.coinCount -= cost;
            this.scene.coinText.setText(this.coinCount);
            this.textBubbleVfx.showText(`-${cost}`, 360, 456, 800, textStyles.LABEL.fontFamily, "18px", colors.panelFill, colors.danger);
        }
        gameState.rerollsUsed += 1;

        if (row === 'core') {
            this.partRender.refreshCore(this.cores, false);
        } else if (row === 'particle') {
            this.partRender.refreshParticle(this.particles);
        } else {
            this.partRender.refreshCore(this.cores, false);
            this.partRender.refreshParticle(this.particles);
        }
        this.selectionSystem.clearSelection();
        this.shop.hideShop();
        this.setMenuOptionsMuted(false);
    }

    triggerCharge() {
        if (this.beamAnimationRunning || this.menuEnabled === false) return;
        if (gameState.player.charged || (gameState.player.stanceCounter ?? 0) > 0) return;

        this.timer.hide();
        this.disable();
        this.refundSlottedParts();

        gameState.player.charged = true;
        gameState.player.chargeTurn = true;
        this.scene.heroFeed?.AddHealing("CHARGED!");
        this.scene.refreshCombatHUD?.();
        this.scene.events.emit('Enemy-turn');
    }

    open() {
        this.setVisible(true);
        this.enable(true);
        this.updateBeamPreview();
        this.timer.restart();
    }

    close() {
        this.setVisible(false);
        this.disable();
        this.timer?.hide();
        this.shop?.hideShop();
        this.selectionSystem?.clearSelection();
    }

    updateRefreshButtons() {
        const cost = this.getEffectiveRerollCost();
        const canReroll = !this.beamAnimationRunning
            && this.menuEnabled !== false
            && gameState.rerollsUsed < balance.maxRerollsPerTurn
            && this.coinCount >= cost;

        [this.refreshCoreBtn, this.refreshParticleBtn].forEach(btn => {
            if (!btn) return;
            if (canReroll) {
                btn.setInteractive({ useHandCursor: true });
                btn.setAlpha(1);
                btn.clearTint();
            } else {
                btn.disableInteractive();
                btn.setAlpha(0.4);
                btn.setTint(0x777777);
            }
        });

        if (this.rerollCostText && this.rerollCoinIcon) {
            this.rerollCostText.setText(String(cost));
            this.rerollCoinIcon.setVisible(true);
            if (cost === 0) {
                this.rerollCostText.setColor(colors.success);
            } else {
                this.rerollCostText.setColor(this.coinCount >= cost ? colors.highlight : colors.danger);
            }
            const chipAlpha = canReroll ? 1 : 0.4;
            this.rerollCostText.setAlpha(chipAlpha);
            this.rerollCoinIcon.setAlpha(chipAlpha);
            this.rerollChipBg?.setAlpha(chipAlpha);
            if (canReroll) {
                this.rerollCoinIcon.clearTint?.();
            } else {
                this.rerollCoinIcon.setTint?.(0x777777);
            }
        }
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
            this.chargeBtn.labelText?.setColor("#8fe3ff");
            this.chargeBtn.bg?.setTint(0x9edbff);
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

        this.parts?.forEach(container => {
            container?.list?.forEach(child => {
                if (child === this.selectionSystem?.highLighter) return;
                if (child.getData?.('isOverlayBadge')) return;
                if (muted) {
                    child.disableInteractive();
                    child.setAlpha(0.4);
                    child.setTint?.(0x777777);
                } else {
                    child.setInteractive({ useHandCursor: true });
                    child.setAlpha(1);
                    const baseTint = child.getData?.('baseTint');
                    if (baseTint !== null && baseTint !== undefined) {
                        child.setTint?.(baseTint);
                    } else {
                        child.clearTint?.();
                    }
                }
            });
        });

        this.updateRefreshButtons();
        this.updateChargeButton();
    }

    enable(isFirstDraw = true) {
        this.menuEnabled = true;
        this.partRender.refresh(isFirstDraw);
        this.setMenuOptionsMuted(false);
    }

    disable() {
        this.menuEnabled = false;
        this.setMenuOptionsMuted(true);
        this.shop?.hideShop();
        this.selectionSystem?.clearSelection();
        this.timer?.hide();
    }

    setVisible(visible) {
        this.container.setVisible(visible);
        if (!visible) {
            this.timer?.hide();
        }
    }

    clearBeam() {
        Object.keys(this.beam).forEach(key => this.beam[key] = null);
        this.midContainer.removeAll(true);
        this.beamAnimationRunning = false;
        this.updateBeamPreview();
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
        const isPreDamageHeroEffect = (e) => e.for === "hero" && (e.type === "cleanse" || e.type === "attack_up");

        await updateStatus(gameState.player, gameState.enemy, this.beam, {
            charged: wasCharged,
            filter: isPreDamageHeroEffect
        });
        await applyImmediateEffects(gameState.player, null, this.scene.heroFeed, null);

        const result = calculateBeamDamage({
            core: this.beam.core,
            particle: this.beam.particle,
            ring: this.beam.ring,
            playerStatus: gameState.player.status,
            enemy: gameState.enemy,
            charged: wasCharged,
            stanceCounter: gameState.player.stanceCounter,
            specialTurn: gameState.specialTurn,
            legacy: gameState.legacy
        });

        if (balance.DEBUG_BALANCE) {
            console.table([{
                core: result.core,
                particle: result.particle,
                ring: result.ring,
                base: result.base,
                particleBonus: result.particleBonus,
                ringDmg: result.ringDmg,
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

        gameState.enemy.shield = Math.max(0, gameState.enemy.shield - result.shieldDmg);
        gameState.enemy.health = Math.max(0, gameState.enemy.health - result.hpDmg);

        await updateStatus(gameState.player, gameState.enemy, this.beam, {
            charged: wasCharged,
            filter: (e) => !isPreDamageHeroEffect(e)
        });
        await applyImmediateEffects(gameState.player, gameState.enemy, this.scene.heroFeed, this.scene.enemyFeed);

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
        const GameScene = this.scene.scene.get('GameScene');
        GameScene?.variantFx?.cleanup();
        if (GameScene?.enemySprite?.active) {
            GameScene.enemySprite.destroy();
        }
        const reward = gameState.enemy?.reward ?? 0;
        this.scene.coinCount = Math.max(
            this.scene.coinCount,
            Math.min(balance.coinCap, this.scene.coinCount + reward)
        );
        this.scene.coinText?.setText(this.scene.coinCount);

        const maxShield = gameState.player.maxShield ?? balance.playerMaxShield;
        const maxHP = gameState.player.maxHP ?? balance.playerMaxHealth;
        gameState.player.shield = Math.min(maxShield, gameState.player.shield + balance.recovery.shield);
        gameState.player.health = Math.min(maxHP, gameState.player.health + balance.recovery.health);
        gameState.notifyPlayerUpdated();

        this.scene.events.emit('scene-over', this.scene.coinCount);
        this.close();
    }

    async beamAnimation() {
        if (this.beamAnimationRunning) return;
        if (!this.scene?.sys?.isActive() || this.scene.isGameEnding) return;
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

        await delay(1300);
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
            await delay(500);
            if (!this.scene?.sys?.isActive() || !GameScene?.sys?.isActive() || gameState.player.health <= 0 || this.scene.isGameEnding) {
                return;
            }
            this.scene.events.emit('Enemy-turn');
        }
    }

    update(time, delta) {
        this.timer.update(time, delta);
    }
}