import Phaser from "phaser";
import { calculateBeamDamage } from "../data/logics/damageCalculator";
import { updateStatus, applyStatus } from "../data/logics/status";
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
        this.timer = new Timer(this.scene, 250, 530, 500, 10, balance.turnTimerSeconds * 1000, 0xfff000, () => {
            this.timer.hide();
            if (!this.scene?.sys?.isActive() || this.scene.isGameEnding) return;
            if (this.beam.core) {
                this.beamAnimation();
            } else {
                this.scene.events.emit('Enemy-turn');
            }
        });

        this.buildUI();
    }

    buildUI() {
        // Beam maker logic
        this.beamMakerBG = this.scene.add.rectangle(9.6, 10.8, 124.8, 124.8, 0x000000, 1).setOrigin(0, 0);
        this.beamMaker = this.scene.add.image(0, 0, 'beamMaker');
        this.beamMaker.setDisplaySize(144, 144);
        this.beamMaker.setOrigin(0, 0);
        this.beamMakerContainer = this.scene.add.container(96, 351);
        this.midContainer = this.scene.add.container(0, 0);
        this.beamMakerContainer.add(this.beamMakerBG);
        this.beamMakerContainer.add(this.midContainer);
        this.beamMakerContainer.add(this.beamMaker);

        // Adding Refresh Buttons
        this.refreshBtn = this.scene.add.container(336, 351);
        this.refreshCoreBtn = this.scene.add.image(0, 0, 'refreshBtn');
        this.refreshCoreBtn.setOrigin(0, 0);
        this.refreshCoreBtn.setDisplaySize(48, 48);
        this.refreshParticleBtn = this.scene.add.image(0, 48, 'refreshBtn');
        this.refreshParticleBtn.setOrigin(0, 0);
        this.refreshParticleBtn.setDisplaySize(48, 48);
        this.refreshCoreBtn.on('pointerdown', () => {
            if (this.beamAnimationRunning || this.coinCount < balance.rerollCost) return;
            this.coinCount -= balance.rerollCost;
            this.scene.coinText.setText(this.coinCount);
            this.partRender.refreshCore(this.cores);
            this.selectionSystem.clearSelection();
            this.shop.hideShop();
            this.updateRefreshButtons();
        });
        this.refreshParticleBtn.on('pointerdown', () => {
            if (this.beamAnimationRunning || this.coinCount < balance.rerollCost) return;
            this.coinCount -= balance.rerollCost;
            this.scene.coinText.setText(this.coinCount);
            this.partRender.refreshParticle(this.particles);
            this.selectionSystem.clearSelection();
            this.shop.hideShop();
            this.updateRefreshButtons();
        });
        this.refreshBtn.add([this.refreshCoreBtn, this.refreshParticleBtn]);
        this.updateRefreshButtons();

        // Adding UI elements
        this.coreContainer = this.scene.add.container(384, 351);
        this.particleContainer = this.scene.add.container(384, 399);
        this.ringContainer = this.scene.add.container(384, 447);
        this.parts = [this.coreContainer, this.particleContainer, this.ringContainer];
        this.partRender.refreshCore(this.cores);
        this.partRender.refreshParticle(this.particles);
        this.partRender.refreshRing();

        this.fireBeamBtn = this.scene.add.text(120, 500, "Fire Beam", { fontSize: 20, color: '#ffffff', fontFamily: 'ariel', backgroundColor: '#ef6363ff', padding: { x: 10, y: 5 } });
        this.fireBeamBtn.setInteractive({ useHandCursor: true });
        this.fireBeamBtn.on('pointerdown', () => {
            if (!this.beam.core) {
                this.textBubbleVfx.showText('You cannot fire beam without core', this.fireBeamBtn.x, this.fireBeamBtn.y, 2000, 'ariel', "16px");
                return;
            }
            this.timer.hide();
            this.beamAnimation();
        });

        // Add all sub-elements to master container for clean show/hide
        this.container.add([this.beamMakerContainer, this.refreshBtn, this.coreContainer, this.particleContainer, this.ringContainer, this.fireBeamBtn]);
    }

    open() {
        this.setVisible(true);
        this.enable();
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
        const canReroll = !this.beamAnimationRunning && this.menuEnabled !== false && this.coinCount >= balance.rerollCost;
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
    }

    setMenuOptionsMuted(muted) {
        if (this.fireBeamBtn) {
            if (muted) {
                this.fireBeamBtn.disableInteractive();
                this.fireBeamBtn.setAlpha(0.4);
            } else {
                this.fireBeamBtn.setInteractive({ useHandCursor: true });
                this.fireBeamBtn.setAlpha(1);
            }
        }

        this.parts?.forEach(container => {
            container?.list?.forEach(child => {
                if (child === this.selectionSystem?.highLighter) return;
                if (muted) {
                    child.disableInteractive();
                    child.setAlpha(0.4);
                    child.setTint?.(0x777777);
                } else {
                    child.setInteractive({ useHandCursor: true });
                    child.setAlpha(1);
                    child.clearTint?.();
                }
            });
        });

        this.updateRefreshButtons();
    }

    enable() {
        this.menuEnabled = true;
        this.partRender.refresh();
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
    }

    get playerStatus() {
        return gameState.player;
    }
    get enemyStatus() {
        return gameState.enemy;
    }

    async damageHandler() {
        const result = calculateBeamDamage({
            core: this.beam.core,
            particle: this.beam.particle,
            ring: this.beam.ring,
            playerStatus: gameState.player.status,
            enemy: gameState.enemy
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
                elementMult: result.elementMult,
                final: result.final,
                shieldDmg: result.shieldDmg,
                hpDmg: result.hpDmg
            }]);
        }

        gameState.enemy.shield = Math.max(0, gameState.enemy.shield - result.shieldDmg);
        gameState.enemy.health = Math.max(0, gameState.enemy.health - result.hpDmg);

        await updateStatus(gameState.player, gameState.enemy, this.beam);
        await applyStatus(gameState.player, gameState.enemy, this.scene.heroFeed, this.scene.enemyFeed);

        gameState.notifyAll();

        if (result.hpDmg > 0) this.scene.enemyFeed.AddDamage("HP -" + result.hpDmg);
        if (result.shieldDmg > 0) this.scene.enemyFeed.AddDamage("SP -" + result.shieldDmg);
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

        GameScene.beamFire({ ...this.beam });

        await this.damageHandler();
        if (!this.scene?.sys?.isActive() || !GameScene?.sys?.isActive()) {
            this.beamAnimationRunning = false;
            return;
        }

        await delay(2000);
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
            if (GameScene.enemySprite?.active) {
                GameScene.enemySprite.destroy();
            }
            const reward = gameState.enemy?.reward ?? 0;
            this.scene.coinCount = Math.min(balance.coinCap, this.scene.coinCount + reward);
            this.scene.coinText.setText(this.scene.coinCount);
            this.scene.events.emit('scene-over', this.scene.coinCount);
            this.close();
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