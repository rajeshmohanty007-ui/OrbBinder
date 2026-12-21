import Phaser from "phaser";
import { BEAM_ASSET_MAP } from "../data/beamMapping";
import enemyAnims from "../data/enemyAnims.json";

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
        this.load.image("levelStone", '/src/assets/UI/level_stone.png');
        this.load.image("levelLockStone", '/src/assets/UI/level_lock_stone.png');
        this.load.image('bg', '/src/assets/UI/bg.png');
        this.load.image('menuBg', '/src/assets/UI/menu_bg.png');
        this.load.spritesheet('hero_menu_idle', '/src/assets/sprites/hero_menu_idle.png', { frameWidth: 224, frameHeight: 224 });
        this.load.spritesheet('menu_fire', '/src/assets/sprites/menu_fire.png', { frameWidth: 56, frameHeight: 72 });
        this.load.spritesheet('menu_water', '/src/assets/sprites/menu_water.png', { frameWidth: 232, frameHeight: 72 });

        // --- Game Scene Assets ---
        this.load.image('dun-gr', '/src/assets/tiles/dun-ground.png');
        this.load.image('dun-bg', '/src/assets/tiles/bg2.png');
        this.load.spritesheet('hero', '/src/assets/sprites/warrior-sps.png', { frameWidth: 48, frameHeight: 48 });
        ['fire', 'water', 'wind', 'earth'].forEach((el) => {
            this.load.spritesheet(`creeper_${el}`, `/src/assets/sprites/enemies/sprites/creeper_${el}.png`, { frameWidth: 64, frameHeight: 64 });
            this.load.spritesheet(`poisonBall_${el}`, `/src/assets/sprites/enemies/sprites/poisonball_${el}.png`, { frameWidth: 32, frameHeight: 32 });
        });
        Object.keys(enemyAnims.variants).forEach((variant) => {
            enemyAnims.elements.forEach((el) => {
                this.load.spritesheet(`${variant}_${el}`, `/src/assets/sprites/enemies/sprites/${variant}_${el}.png`, { frameWidth: 64, frameHeight: 64 });
                this.load.spritesheet(`${variant}Fx_${el}`, `/src/assets/sprites/enemies/sprites/${variant}Fx_${el}.png`, { frameWidth: 32, frameHeight: 32 });
            });
        });
        this.load.image('sky', '/src/assets/tiles/sky.png');
        this.load.image('pillar', '/src/assets/sprites/pillar.png');
        this.load.image('pillar_broken', '/src/assets/sprites/pillar_broken.png');
        this.load.image('stone_arch', '/src/assets/sprites/stone_arch.png');
        this.load.image('stone_shrine', '/src/assets/sprites/stone_shrine.png');
        this.load.image('stone_wall', '/src/assets/sprites/stone_wall.png');
        this.load.image('far_ruins', '/src/assets/sprites/far_ruins.png');
        this.load.image('fg_ruins', '/src/assets/sprites/fg_ruins.png');
        this.load.image('fg_pillar', '/src/assets/sprites/fg_pillar.png');
        this.load.image('clouds_far', '/src/assets/sprites/clouds_far.png');
        this.load.image('clouds_near', '/src/assets/sprites/clouds_near.png');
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
        this.load.spritesheet('particles2', '/src/assets/sprites/Particles.png', { frameWidth: 8, frameHeight: 8 });

        // --- UI Scene Assets ---
        this.load.spritesheet('pauseCoin', '/src/assets/UI/pauseCoin.png', { frameWidth: 32, frameHeight: 32 });
        this.load.spritesheet('AoE', '/src/assets/UI/AoE.png', { frameWidth: 64, frameHeight: 64 });
        this.load.image('highlighter', '/src/assets/UI/highlighter.png');

        this.load.image('beamMaker', '/src/assets/UI/BeamMaker.png');
        this.load.image('refreshBtn', '/src/assets/UI/RefreshBtn.png');
        this.load.atlas('beamSheet', '/src/assets/UI/beamSheet.png', '/src/assets/UI/beamSheet.json');
        this.load.json('db', '/src/data/db.json');

        // --- Pause Scene Assets ---
        this.load.image('exit', '/src/assets/UI/exit.png');
        this.load.image('potion', '/src/assets/UI/potion.png');
        this.load.image('resume2', '/src/assets/UI/forW.png');

        // --- Shared UI Kit Assets ---
        this.load.image('panel_stone', '/src/assets/UI/kit/panel_stone.png');
        this.load.image('btn_base', '/src/assets/UI/kit/btn_base.png');
        this.load.image('title_plate', '/src/assets/UI/kit/title_plate.png');
        this.load.image('divider', '/src/assets/UI/kit/divider.png');
        this.load.image('icon_fire', '/src/assets/UI/kit/icon_fire.png');
        this.load.image('icon_water', '/src/assets/UI/kit/icon_water.png');
        this.load.image('icon_wind', '/src/assets/UI/kit/icon_wind.png');
        this.load.image('icon_earth', '/src/assets/UI/kit/icon_earth.png');
        this.load.image('star_on', '/src/assets/UI/kit/star_on.png');
        this.load.image('star_off', '/src/assets/UI/kit/star_off.png');
    }

    async create() {
        try {
            if (document?.fonts?.load) {
                await Promise.race([
                    Promise.all([
                        document.fonts.load('16px "Pixelify Sans"'),
                        document.fonts.load('700 32px "Pixelify Sans"')
                    ]),
                    new Promise((resolve) => setTimeout(resolve, 1500))
                ]);
            }
        } catch {
            // Fall back to Arial if font loading fails
        }
        if (!this.sys?.isActive()) return;
        this.scene.start('StartScene');
    }
}
