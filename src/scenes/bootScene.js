import Phaser from "phaser";
import { BEAM_ASSET_MAP } from "../data/beamMapping";
import enemyAnims from "../data/enemyAnims.json";
import db from "../data/db.json";
import audioManager from "../systems/audioManager.js";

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

        this.hasLoadError = false;
        this.load.on('loaderror', () => {
            this.hasLoadError = true;
        });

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
        this.load.image("start", 'assets/UI/st.png');
        this.load.image("char", 'assets/UI/ch.png');
        this.load.image("settings", 'assets/UI/se.png');
        this.load.image("trophy", 'assets/UI/tr.png');
        this.load.image("feedback", 'assets/UI/fb.png');
        this.load.image("resume", 'assets/UI/pl.png');
        this.load.image("back", 'assets/UI/Back.png');
        this.load.image("levelStone", 'assets/UI/level_stone.png');
        this.load.image("levelLockStone", 'assets/UI/level_lock_stone.png');
        this.load.image('bg', 'assets/UI/bg.png');
        this.load.image('menuBg', 'assets/UI/menu_bg.png');
        this.load.spritesheet('hero_menu_idle', 'assets/sprites/hero_menu_idle.png', { frameWidth: 224, frameHeight: 224 });
        this.load.spritesheet('menu_fire', 'assets/sprites/menu_fire.png', { frameWidth: 56, frameHeight: 72 });
        this.load.spritesheet('menu_water', 'assets/sprites/menu_water.png', { frameWidth: 232, frameHeight: 72 });

        // --- Game Scene Assets ---
        this.load.image('dun-gr', 'assets/tiles/dun-ground.png');
        this.load.image('dun-bg', 'assets/tiles/bg2.png');
        this.load.spritesheet('hero', 'assets/sprites/warrior-sps.png', { frameWidth: 48, frameHeight: 48 });
        ['fire', 'water', 'wind', 'earth'].forEach((el) => {
            this.load.spritesheet(`creeper_${el}`, `assets/sprites/enemies/sprites/creeper_${el}.png`, { frameWidth: 64, frameHeight: 64 });
            this.load.spritesheet(`poisonBall_${el}`, `assets/sprites/enemies/sprites/poisonball_${el}.png`, { frameWidth: 32, frameHeight: 32 });
        });
        Object.keys(enemyAnims.variants).forEach((variant) => {
            enemyAnims.elements.forEach((el) => {
                this.load.spritesheet(`${variant}_${el}`, `assets/sprites/enemies/sprites/${variant}_${el}.png`, { frameWidth: 64, frameHeight: 64 });
                this.load.spritesheet(`${variant}Fx_${el}`, `assets/sprites/enemies/sprites/${variant}Fx_${el}.png`, { frameWidth: 32, frameHeight: 32 });
            });
        });
        this.load.image('sky', 'assets/tiles/sky.png');
        this.load.image('pillar', 'assets/sprites/pillar.png');
        this.load.image('pillar_broken', 'assets/sprites/pillar_broken.png');
        this.load.image('stone_arch', 'assets/sprites/stone_arch.png');
        this.load.image('stone_shrine', 'assets/sprites/stone_shrine.png');
        this.load.image('stone_wall', 'assets/sprites/stone_wall.png');
        this.load.image('far_ruins', 'assets/sprites/far_ruins.png');
        this.load.image('fg_ruins', 'assets/sprites/fg_ruins.png');
        this.load.image('fg_pillar', 'assets/sprites/fg_pillar.png');
        this.load.image('clouds_far', 'assets/sprites/clouds_far.png');
        this.load.image('clouds_near', 'assets/sprites/clouds_near.png');
        this.load.spritesheet('ground', 'assets/tiles/OB_gr.png', { frameWidth: 64, frameHeight: 64 });
        this.load.spritesheet('lamp', 'assets/sprites/lamp.png', { frameWidth: 16, frameHeight: 16 });
        this.load.spritesheet('plant_top', 'assets/sprites/TallPlantTop.png', { frameWidth: 16, frameHeight: 8 });
        this.load.spritesheet('plant_bot', 'assets/sprites/TallPlantBottom.png', { frameWidth: 16, frameHeight: 16 });
        this.load.spritesheet('particles', 'assets/sprites/ParticlesSpritesheet.png', { frameWidth: 8, frameHeight: 8 });
        Object.values(BEAM_ASSET_MAP).forEach(({ textures, paths }) => {
            this.load.spritesheet(textures.start, paths.start, { frameWidth: 64, frameHeight: 64 });
            this.load.spritesheet(textures.mid, paths.mid, { frameWidth: 64, frameHeight: 64 });
            this.load.spritesheet(textures.end, paths.end, { frameWidth: 64, frameHeight: 64 });
        });
        this.load.spritesheet('particles2', 'assets/sprites/Particles.png', { frameWidth: 8, frameHeight: 8 });

        // --- UI Scene Assets ---
        this.load.spritesheet('pauseCoin', 'assets/UI/pauseCoin.png', { frameWidth: 32, frameHeight: 32 });
        this.load.image('coin_new', 'assets/UI/coin_new.png');
        this.load.spritesheet('AoE', 'assets/UI/AoE.png', { frameWidth: 64, frameHeight: 64 });
        this.load.image('highlighter', 'assets/UI/highlighter.png');

        this.load.image('beamMaker', 'assets/UI/BeamMaker.png');
        this.load.image('refreshBtn', 'assets/UI/RefreshBtn.png');
        this.load.atlas('beamSheet', 'assets/UI/beamSheet.png', 'assets/UI/beamSheet.json');
        this.cache.json.add('db', db);

        // --- Pause Scene Assets ---
        this.load.image('exit', 'assets/UI/exit.png');
        this.load.image('potion', 'assets/UI/potion.png');
        this.load.image('resume2', 'assets/UI/forW.png');

        // --- Shared UI Kit Assets ---
        this.load.image('panel_stone', 'assets/UI/kit/panel_stone.png');
        this.load.image('btn_base', 'assets/UI/kit/btn_base.png');
        this.load.image('title_plate', 'assets/UI/kit/title_plate.png');
        this.load.image('divider', 'assets/UI/kit/divider.png');
        this.load.image('icon_fire', 'assets/UI/kit/icon_fire.png');
        this.load.image('icon_water', 'assets/UI/kit/icon_water.png');
        this.load.image('icon_wind', 'assets/UI/kit/icon_wind.png');
        this.load.image('icon_earth', 'assets/UI/kit/icon_earth.png');
        this.load.image('star_on', 'assets/UI/kit/star_on.png');
        this.load.image('star_off', 'assets/UI/kit/star_off.png');

        // --- Audio Assets ---
        [
            'menu_theme',
            'battle_theme',
            'boss_theme'
        ].forEach((key) => {
            this.load.audio(key, `assets/audio/music/${key}.mp3`);
        });

        [
            'ui_click',
            'ui_error',
            'option_select',
            'option_buy',
            'timer_tick',
            'beam_fire',
            'charge',
            'hit_fire',
            'hit_water',
            'hit_wind',
            'hit_earth',
            'enemy_attack',
            'enemy_death',
            'shield_hit',
            'shield_break',
            'heal',
            'victory',
            'defeat'
        ].forEach((key) => {
            this.load.audio(key, `assets/audio/sfx/${key}.mp3`);
        });
    }

    async create() {
        if (this.hasLoadError) {
            const width = this.cameras.main.width;
            const height = this.cameras.main.height;

            this.add.text(width / 2, height / 2 - 28, 'Failed to load game assets.', {
                fontFamily: 'Arial',
                fontSize: '20px',
                color: '#f2e6c9'
            }).setOrigin(0.5);

            const retryBg = this.add.rectangle(width / 2, height / 2 + 24, 160, 48, 0x141a2b, 1)
                .setStrokeStyle(2, 0xe0a030, 1)
                .setInteractive({ useHandCursor: true });

            this.add.text(width / 2, height / 2 + 24, 'Retry', {
                fontFamily: 'Arial',
                fontSize: '18px',
                fontStyle: 'bold',
                color: '#ffd27a'
            }).setOrigin(0.5);

            retryBg.once('pointerup', () => {
                audioManager.playSfx(this, 'ui_click');
                if (this.sys?.isActive()) {
                    this.scene.restart();
                }
            });
            return;
        }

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
