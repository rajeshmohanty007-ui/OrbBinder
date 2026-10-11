import Phaser from "phaser";
import Calc from "../data/logics/damageCalculator";
import { updateStatus, applyStatus } from "../data/logics/status";
import { coinMapping } from "../data/coinMapping";
import { delay } from "../utils/delay";
import { gameState } from "../data/gameState";
import SelectionSystem from "../systems/SelectionSytem";
import { loadData } from "../data/coinMapping";
import Shop from "../components/Shop";
import PartRender from "../systems/partRender";
import MessageSystem from "../utils/MessegeSystem";
import TextBubbleVfx from "../vfx/TextBubbleVfx";
import Timer from "../components/timer";


export default class BeamScene extends Phaser.Scene {
    constructor() {
        super('BeamScene');
    }

    preload() {
        this.load.spritesheet('ringUI', '/src/assets/UI/Rings.png', { frameWidth: 64, frameHeight: 64 });
        this.load.image('highlighter', '/src/assets/UI/highlighter.png');

        this.load.image('beamMaker', '/src/assets/UI/BeamMaker.png');
        this.load.image('refreshBtn', '/src/assets/UI/RefreshBtn.png');
        this.load.atlas('beamSheet', '/src/assets/UI/beamSheet.png', '/src/assets/UI/beamSheet.json');
        this.load.json('db', '/src/data/db.json');
    }
    async coinLoad() {
        this.coinMap = await coinMapping();
    }

    clearBeam() {
        Object.keys(this.beam).forEach(key => this.beam[key] = null);
        this.midContainer.removeAll(true);
    }
    get playerStatus() {
        return gameState.player;
    }
    get enemyStatus() {
        return gameState.enemy;
    }

    async damageHandler() {
        let damage = await Calc(this.beam.core, this.beam.particle, this.beam.ring);
        if (gameState.player.status.some(e => e.type === "attack_up")) damage *= 1.2;
        if (gameState.player.status.some(e => e.type === "attack_down")) damage *= 0.8;
        const shDamage = Math.min(gameState.enemy.shield, damage * 0.7);

        gameState.enemy.shield = Math.max(0, gameState.enemy.shield - shDamage);
        gameState.enemy.health = Math.max(0, gameState.enemy.health - (damage - shDamage));
        const uiScene = this.scene.get('uiScene');

        await updateStatus(gameState.player, gameState.enemy, this.beam);
        await applyStatus(gameState.player, gameState.enemy, uiScene.heroFeed, uiScene.enemyFeed);

        gameState.notifyAll();
        this.events.emit('enemy-damaged', { ...gameState.enemy });
        const feedLog = {
            hpdamage: Math.round(damage - shDamage),
            spdamage: Math.round(shDamage),
        }
        this.events.emit('enemy-feed', feedLog);
    }

    async beamAnimation() {
        this.fireBeamBtn.disableInteractive();
        const GameScene = this.scene.get('GameScene');
        if (!GameScene) return;

        GameScene.beamFire();

        await this.damageHandler();

        await delay(2000);

        GameScene.clearBeam();
        this.clearBeam()

        if (gameState.enemy.health <= 0) {
            const gameScene = this.scene.get('GameScene');
            gameScene.enemy1.destroy();
            this.coinCount += 60;
            if (this.coinCount >= 100) {
                this.scene.pause('GameScene');
                this.scene.pause('uiScene');
                this.scene.start('EndScene', "win");
                return;
            }
            this.events.emit('scene-over', this.coinCount);
            this.scene.stop('BeamScene');
        }
        else {
            await delay(500);
            this.events.emit('Enemy-turn');
        }

    }
    create() {
        this.data = this.cache.json.get('db');
        this.cores = ["pyro", "blaze", "magma", "litho", "stone", "flora", "gale", "cyclone", "tornado", "flood", "aqua", "hydro"];
        this.particles = ["amber", "cinder", "ash", "waves", "foam", "rain", "zephyr", "gust", "draft", "leaves", "sand", "fossil"];
        this.rings = ["yellow", "purple", "black"];

        this.selectionSystem = new SelectionSystem(this);
        this.partRender = new PartRender(this);
        this.shop = new Shop(this);
        this.messageSystem = new MessageSystem(this);
        this.textBubbleVfx = new TextBubbleVfx(this);
        this.timer = new Timer(this, 200, 530, 100, 10, 8000, 0xff0000, () => {
            if (this.beam.core) {
                this.beamAnimation();
            } else {
                this.events.emit('Enemy-turn');
            }
        });

        gameState.setEnemy({
            maxHP: 300,
            health: 300,
            shield: 200,
            status: [],
            element: "earth"
        });
        this.events.emit('enemy-arrived', { ...gameState.enemy });

        //Initial State
        this.coinLoad();
        this.coinCount = this.scene.get('uiScene').coinCount;
        this.beam = {
            core: null,
            particle: null,
            ring: null
        }

        // Beam maker logic
        this.beamMakerBG = this.add.rectangle(9.6, 10.8, 124.8, 124.8, 0x000000, 1).setOrigin(0, 0);
        this.beamMaker = this.add.image(0, 0, 'beamMaker');
        this.beamMaker.setDisplaySize(144, 144);
        this.beamMaker.setOrigin(0, 0);
        this.beamMakerContainer = this.add.container(96, 351);
        this.midContainer = this.add.container(0, 0);
        this.beamMakerContainer.add(this.beamMakerBG);
        this.beamMakerContainer.add(this.midContainer);
        this.beamMakerContainer.add(this.beamMaker);

        // Adding Refresh Buttons
        this.refreshBtn = this.add.container(336, 351);
        const refreshCore = this.add.image(0, 0, 'refreshBtn');
        refreshCore.setOrigin(0, 0);
        refreshCore.setDisplaySize(48, 48);
        const refreshParticle = this.add.image(0, 48, 'refreshBtn');
        refreshParticle.setOrigin(0, 0);
        refreshParticle.setDisplaySize(48, 48);
        refreshCore.setInteractive({ useHandCursor: true });
        refreshCore.on('pointerdown', () => {
            this.partRender.refreshCore(this.cores);
        })
        refreshParticle.setInteractive({ useHandCursor: true });
        refreshParticle.on('pointerdown', () => {
            this.partRender.refreshParticle(this.particles);
        })
        this.refreshBtn.add([refreshCore, refreshParticle]);

        // Adding UI elements
        this.coreContainer = this.add.container(384, 351);
        this.particleContainer = this.add.container(384, 399);
        this.ringContainer = this.add.container(384, 447);
        this.parts = [this.coreContainer, this.particleContainer, this.ringContainer];
        this.partRender.refreshCore(this.cores);
        this.partRender.refreshParticle(this.particles);
        this.partRender.refreshRing();

        this.fireBeamBtn = this.add.text(120, 500, "Fire Beam", { fontSize: 20, color: '#ffffff', fontFamily: 'ariel', backgroundColor: '#ef6363ff', padding: { x: 10, y: 5 } });
        this.fireBeamBtn.setInteractive({ useHandCursor: true });
        this.fireBeamBtn.on('pointerdown', () => {
            if (!this.beam.core) {
                this.textBubbleVfx.showText('You cannot fire beam without core', this.fireBeamBtn.x, this.fireBeamBtn.y, 2000, 'ariel', "16px");
                return;
            }
            this.timer.stop();
            this.beamAnimation();
        })

        this.timer.start();

    }
    update(time, delta) {
        this.timer.update(time, delta);
    }
}