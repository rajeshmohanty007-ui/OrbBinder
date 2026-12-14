import Phaser from "phaser";
import { BEAM_ASSET_MAP } from "../data/beamMapping";

export default class BootScene extends Phaser.Scene {
    constructor() {
        super('BootScene');
    }

    preload() {
        const width = this.cameras.main.width;
        const height = this.cameras.main.height;

        const loadingText = this.add.text(width / 2, height / 2 - 20, 'Loading...', {
            fontFamily: 'Arial',
            fontSize: '24px',
            color: '#ffffff'
        }).setOrigin(0.5);

        const progressBar = this.add.graphics();
        const progressBox = this.add.graphics();
        progressBox.fillStyle(0x222222, 0.8);
        progressBox.fillRect(width / 2 - 160, height / 2 + 10, 320, 20);

        this.load.on('progress', (value) => {
            progressBar.clear();
            progressBar.fillStyle(0xffd700, 1);
            progressBar.fillRect(width / 2 - 155, height / 2 + 15, 310 * value, 10);
        });

        this.load.on('complete', () => {
            progressBar.destroy();
            progressBox.destroy();
            loadingText.destroy();
        });

        // --- Start Scene Assets ---
        this.load.image("start", '/src/assets/UI/st.png');
        this.load.image("char", '/src/assets/UI/ch.png');
        this.load.image("settings", '/src/assets/UI/se.png');
        this.load.image("trophy", '/src/assets/UI/tr.png');
        this.load.image("resume", '/src/assets/UI/pl.png');
        this.load.image("back", '/src/assets/UI/Back.png');
        this.load.image('bg', '/src/assets/UI/bg.png');

        // --- Game Scene Assets ---
        this.load.image('dun-gr', '/src/assets/tiles/dun-ground.png');
        this.load.image('dun-bg', '/src/assets/tiles/bg2.png');
        this.load.spritesheet('hero', '/src/assets/sprites/warrior-sps.png', { frameWidth: 69, frameHeight: 44 });
        this.load.spritesheet('creeper', '/src/assets/sprites/creeper_sps.png', { frameWidth: 64, frameHeight: 64 });
        this.load.image('sky', '/src/assets/tiles/sky.png');
        this.load.spritesheet('ground', '/src/assets/tiles/OB_gr.png', { frameWidth: 64, frameHeight: 64 });
        this.load.spritesheet('lamp', '/src/assets/sprites/lamp.png', { frameWidth: 16, frameHeight: 16 });
        this.load.spritesheet('plant_top', '/src/assets/sprites/TallPlantTop.png', { frameWidth: 16, frameHeight: 8 });
        this.load.spritesheet('plant_bot', '/src/assets/sprites/TallPlantBottom.png', { frameWidth: 16, frameHeight: 16 });
        this.load.spritesheet('particles', '/src/assets/sprites/ParticlesSpritesheet.png', { frameWidth: 8, frameHeight: 8 });
        Object.values(BEAM_ASSET_MAP).forEach(({ textures, paths }) => {
            this.load.spritesheet(textures.start, paths.start, { frameWidth: 64, frameHeight: 64 });
            this.load.spritesheet(textures.mid, paths.mid, { frameWidth: 64, frameHeight: 64 });
            this.load.spritesheet(textures.end, paths.end, { frameWidth: 64, frameHeight: 64 });
        });
        this.load.spritesheet('poisonBall', '/src/assets/sprites/PoisonBall.png', { frameWidth: 32, frameHeight: 32 });
        this.load.spritesheet('particles2', '/src/assets/sprites/Particles.png', { frameWidth: 8, frameHeight: 8 });

        // --- UI Scene Assets ---
        this.load.spritesheet('pauseCoin', '/src/assets/UI/pauseCoin.png', { frameWidth: 32, frameHeight: 32 });
        this.load.spritesheet('AoE', '/src/assets/UI/AoE.png', { frameWidth: 64, frameHeight: 64 });
        this.load.spritesheet('ringUI', '/src/assets/UI/Rings.png', { frameWidth: 64, frameHeight: 64 });
        this.load.image('highlighter', '/src/assets/UI/highlighter.png');

        this.load.image('beamMaker', '/src/assets/UI/BeamMaker.png');
        this.load.image('refreshBtn', '/src/assets/UI/RefreshBtn.png');
        this.load.atlas('beamSheet', '/src/assets/UI/beamSheet.png', '/src/assets/UI/beamSheet.json');
        this.load.json('db', '/src/data/db.json');

        // --- Pause Scene Assets ---
        this.load.image('exit', '/src/assets/UI/exit.png');
        this.load.image('potion', '/src/assets/UI/potion.png');
        this.load.image('resume2', '/src/assets/UI/forW.png');
    }

    create() {
        this.scene.start('StartScene');
    }
}
