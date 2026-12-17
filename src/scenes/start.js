import Phaser from "phaser";
import { registerAtmosphereShaders } from "../shaders/AtmosphereShaders";
import LevelsBackdrop from "../systems/LevelsBackdrop";

export default class StartScene extends Phaser.Scene {
    constructor() {
        super('StartScene');
    }

    init(data) {
        this.startAtLevels = Boolean(data?.startAtLevels);
        this.initCloudsFarX = data?.cloudsFarX ?? 0;
        this.initCloudsNearX = data?.cloudsNearX ?? 0;
        this.isTransitioning = false;
    }

    isPortrait() {
        return window.innerHeight > window.innerWidth;
    }

    rotateMsg() {
        this.add.text(
            480,
            270,
            'Rotate your device',
            { color: '#ffffffff' }
        ).setOrigin(0.5);
    }

    registerMenuAnimations() {
        if (!this.anims.exists('menu-hero-idle')) {
            this.anims.create({
                key: 'menu-hero-idle',
                frames: this.anims.generateFrameNumbers('hero_menu_idle', { start: 0, end: 7 }),
                frameRate: 7,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-fire-loop')) {
            this.anims.create({
                key: 'menu-fire-loop',
                frames: this.anims.generateFrameNumbers('menu_fire', { start: 0, end: 5 }),
                frameRate: 9,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-water-loop')) {
            this.anims.create({
                key: 'menu-water-loop',
                frames: this.anims.generateFrameNumbers('menu_water', { start: 0, end: 5 }),
                frameRate: 7,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-lamp-flicker')) {
            this.anims.create({
                key: 'menu-lamp-flicker',
                frames: this.anims.generateFrameNumbers('lamp', { start: 0, end: 3 }),
                frameRate: 6,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-plant-top')) {
            this.anims.create({
                key: 'menu-plant-top',
                frames: this.anims.generateFrameNumbers('plant_top', { start: 0, end: 3 }),
                frameRate: 4,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-plant-bot')) {
            this.anims.create({
                key: 'menu-plant-bot',
                frames: this.anims.generateFrameNumbers('plant_bot', { start: 0, end: 3 }),
                frameRate: 4,
                repeat: -1
            });
        }
    }

    createAnimatedBackdrop() {
        const hasWebGL = registerAtmosphereShaders(this);
        this.registerMenuAnimations();

        // 1. Static aligned stage (sky, moon, far ruins, stone structures, ground terrace, foreground frame)
        const startBG = this.add.image(480, 270, 'menuBg');
        startBG.setOrigin(0.5);
        startBG.setDisplaySize(960, 540);
        startBG.setDepth(0);

        // 2. Twinkling pixel stars & moon scatter in open upper sky
        if (hasWebGL && this.cache.shader.exists('star-sky')) {
            this.starSky = this.add.shader('star-sky', 480, 62, 960, 124);
            this.starSky.setDepth(0.1);
        }

        // 3. Gently drifting upper-sky cloud strips spanning Start + Levels panorama
        this.cloudsFar = this.add.tileSprite(960, 0, 1920, 112, 'clouds_far');
        this.cloudsFar.setOrigin(0.5, 0);
        this.cloudsFar.setTileScale(2, 2);
        this.cloudsFar.tilePositionX = this.initCloudsFarX;
        this.cloudsFar.tilePositionY = 16;
        this.cloudsFar.setDepth(0.2);

        this.cloudsNear = this.add.tileSprite(960, 0, 1920, 112, 'clouds_near');
        this.cloudsNear.setOrigin(0.5, 0);
        this.cloudsNear.setTileScale(2, 2);
        this.cloudsNear.tilePositionX = this.initCloudsNearX;
        this.cloudsNear.tilePositionY = 32;
        this.cloudsNear.setDepth(0.3);

        // 4. Subtle drifting nocturnal horizon mist across ground plane
        if (hasWebGL && this.cache.shader.exists('night-mist')) {
            this.groundMist = this.add.shader('night-mist', 480, 392, 960, 110);
            this.groundMist.setOrigin(0.5, 1);
            this.groundMist.setDepth(1.2);
        }

        // 5. Looping Spritesheets: Hanging lantern, swaying plants, water spring, fire brazier
        const lamp = this.add.sprite(172, 188, 'lamp', 0);
        lamp.setOrigin(0.5, 0);
        lamp.setScale(2);
        lamp.setDepth(2);
        lamp.play('menu-lamp-flicker');

        const lampGlow = this.add.circle(172, 204, 34, 0xffaa33, 0.16);
        lampGlow.setBlendMode(Phaser.BlendModes.ADD);
        lampGlow.setDepth(1.8);
        this.tweens.add({
            targets: lampGlow,
            alpha: { from: 0.12, to: 0.24 },
            scale: { from: 0.94, to: 1.08 },
            duration: 900,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        [76, 336, 612, 904].forEach((px, idx) => {
            const pBot = this.add.sprite(px, 388, 'plant_bot', idx % 4);
            pBot.setOrigin(0.5, 1);
            pBot.setScale(2);
            pBot.setDepth(2.2);
            pBot.play({ key: 'menu-plant-bot', startFrame: idx % 4 });

            const pTop = this.add.sprite(px, 356, 'plant_top', idx % 4);
            pTop.setOrigin(0.5, 1);
            pTop.setScale(2);
            pTop.setDepth(2.2);
            pTop.play({ key: 'menu-plant-top', startFrame: idx % 4 });
        });

        // Water spring spout + rippling basin aligned to ground surface
        const water = this.add.sprite(772, 414, 'menu_water', 0);
        water.setOrigin(0.5, 1);
        water.setDepth(2.5);
        water.play('menu-water-loop');

        // Fire brazier seated flush on broken pillar cap
        const brazier = this.add.sprite(796, 228, 'menu_fire', 0);
        brazier.setOrigin(0.5, 1);
        brazier.setDepth(2.8);
        brazier.play('menu-fire-loop');

        const brazierGlow = this.add.circle(796, 188, 52, 0xff7722, 0.22);
        brazierGlow.setBlendMode(Phaser.BlendModes.ADD);
        brazierGlow.setDepth(2.7);
        this.tweens.add({
            targets: brazierGlow,
            alpha: { from: 0.16, to: 0.28 },
            scale: { from: 0.92, to: 1.1 },
            duration: 550,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        // 6. Seated Hero channeling animated Fire Orb on left stone dais
        const hero = this.add.sprite(220, 394, 'hero_menu_idle', 0);
        hero.setOrigin(0.5, 1);
        hero.setDepth(4);
        hero.play('menu-hero-idle');

        const orbGlow = this.add.circle(264, 226, 36, 0xff8828, 0.2);
        orbGlow.setBlendMode(Phaser.BlendModes.ADD);
        orbGlow.setDepth(4.2);
        this.tweens.add({
            targets: orbGlow,
            alpha: { from: 0.14, to: 0.28 },
            scale: { from: 0.9, to: 1.12 },
            y: 222,
            duration: 620,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        // 7. Ambient rising embers (brazier + hero's fire orb) and nocturnal wind motes
        const brazierEmbers = this.add.particles(796, 184, 'particles2', {
            frame: [0, 1, 2],
            speedX: { min: -10, max: 18 },
            speedY: { min: -42, max: -18 },
            scale: { start: 1.1, end: 0.2 },
            alpha: { start: 0.85, end: 0 },
            lifespan: { min: 900, max: 1600 },
            frequency: 220,
            blendMode: 'ADD'
        });
        brazierEmbers.setDepth(3);

        const orbEmbers = this.add.particles(264, 226, 'particles2', {
            frame: [0, 1, 2],
            speedX: { min: -8, max: 14 },
            speedY: { min: -30, max: -12 },
            scale: { start: 0.9, end: 0.15 },
            alpha: { start: 0.8, end: 0 },
            lifespan: { min: 700, max: 1300 },
            frequency: 280,
            blendMode: 'ADD'
        });
        orbEmbers.setDepth(4.5);

        const windMotes = this.add.particles(0, 0, 'particles', {
            frame: [0, 1, 2, 3],
            emitZone: {
                type: 'random',
                source: new Phaser.Geom.Rectangle(0, 90, 960, 290)
            },
            speedX: { min: 18, max: 46 },
            speedY: { min: -6, max: 5 },
            scale: { start: 1.2, end: 0 },
            alpha: { start: 0.6, end: 0 },
            lifespan: { min: 2400, max: 4200 },
            frequency: 220,
            blendMode: 'ADD'
        });
        windMotes.setDepth(5);

        // 8. Extend nocturnal ruin environment to the right (x=960..1920) for camera pan
        this.levelsBackdrop = new LevelsBackdrop(this, { offsetX: 960, createClouds: false });
    }

    startUI() {
        this.createAnimatedBackdrop();

        const shade = this.add.rectangle(480, 270, 960, 540, 0x000000, 0.16);
        shade.setDepth(6);

        const start = this.add.image(480, 265, 'start');
        start.setOrigin(0.5);
        start.setDisplaySize(192, 80);
        start.setDepth(10);
        start.setInteractive({ useHandCursor: true });

        const char = this.add.image(390, 358, 'char');
        const re = this.add.image(450, 358, 'resume');
        const set = this.add.image(510, 358, 'settings');
        const tr = this.add.image(570, 358, 'trophy');

        this.startButtons = [start, char, re, set, tr];
        this.startUiElements = [shade, start, char, re, set, tr];

        start.on('pointerdown', () => {
            if (this.isTransitioning) return;
            this.isTransitioning = true;
            this.menu?.setVisible(false);
            this.startButtons.forEach(b => b.disableInteractive());
            this.tweens.add({
                targets: this.startUiElements,
                alpha: 0,
                duration: 240,
                ease: 'Sine.easeOut'
            });
            this.cameras.main.once('camerapancomplete', () => {
                this.scene.start('LevelsScene', {
                    fromPan: true,
                    cloudsFarX: this.cloudsFar?.tilePositionX ?? 0,
                    cloudsNearX: this.cloudsNear?.tilePositionX ?? 0
                });
            });
            this.cameras.main.pan(1440, 270, 850, 'Cubic.easeInOut');
        });
        start.on('pointerover', () => {
            if (this.isTransitioning) return;
            start.setScale(1.05);
            start.setTint(0xe8f6ff);
        });
        start.on('pointerout', () => {
            start.setScale(1);
            start.clearTint();
        });

        [
            [char, 'char'],
            [re, 're'],
            [set, 'set'],
            [tr, 'tr']
        ].forEach(([btn, key]) => {
            btn.setOrigin(0.5);
            btn.setDisplaySize(48, 54);
            btn.setDepth(10);
            btn.on('pointerover', () => {
                if (this.isTransitioning) return;
                btn.setScale(1.08);
                btn.setTint(0xe8f6ff);
            });
            btn.on('pointerout', () => {
                btn.setScale(1);
                btn.clearTint();
            });
            this.linkBtn(btn, key);
        });
    }

    open(key) {
        this.mAr.forEach(e => {
            e.setVisible(false);
        });
        this.menuList[key].setVisible(true);
        this.menu.setVisible(true);
    }

    linkBtn(btn, key) {
        btn.setInteractive({ useHandCursor: true });
        btn.on('pointerdown', () => {
            this.open(key);
        });
    }

    create() {
        this.cameras.main.setBounds(0, 0, 1920, 540);
        if (this.isPortrait()) {
            this.rotateMsg();
        } else {
            this.startUI();
        }
        this.menu = this.add.container(0, 0);
        this.menu.setDepth(20);
        this.menu.setVisible(false);

        const leaderBoardMenu = this.add.rectangle(480, 270, 768, 432, 0x0319c3ff, 0.9);
        const settingsMenu = this.add.rectangle(480, 270, 768, 432, 0x0310c3ff, 0.9);
        const resumeMenu = this.add.rectangle(480, 270, 768, 432, 0x0319e3ff, 0.9);
        const charactersMenu = this.add.rectangle(480, 270, 768, 432, 0x0e19c3ff, 0.9);
        const closeBtn = this.add.image(50, 50, 'back');
        closeBtn.setDisplaySize(48, 54);
        closeBtn.setOrigin(0.5);
        closeBtn.setInteractive({ useHandCursor: true });
        closeBtn.on('pointerdown', () => {
            this.menu.setVisible(false);
        });
        this.menuList = { tr: leaderBoardMenu, set: settingsMenu, re: resumeMenu, char: charactersMenu };
        this.mAr = [leaderBoardMenu, settingsMenu, resumeMenu, charactersMenu];
        this.menu.add([...this.mAr, closeBtn]);

        if (this.startAtLevels && !this.isPortrait()) {
            this.isTransitioning = true;
            this.cameras.main.scrollX = 960;
            this.startUiElements?.forEach(el => el.setAlpha(0));
            this.startButtons?.forEach(b => b.disableInteractive());
            this.tweens.add({
                targets: this.startUiElements,
                alpha: 1,
                delay: 320,
                duration: 320,
                ease: 'Sine.easeIn'
            });
            this.cameras.main.once('camerapancomplete', () => {
                this.isTransitioning = false;
                this.startButtons?.forEach(b => b.setInteractive({ useHandCursor: true }));
            });
            this.cameras.main.pan(480, 270, 800, 'Cubic.easeInOut');
        }
    }

    update(time, delta) {
        const dt = Math.min(delta, 100) * 0.001;
        if (this.cloudsFar) {
            this.cloudsFar.tilePositionX += 3.5 * dt;
        }
        if (this.cloudsNear) {
            this.cloudsNear.tilePositionX += 7.0 * dt;
        }
        if (this.groundMist) {
            this.groundMist.setUniform('scrollOffset.value', time * 0.015);
        }
        this.levelsBackdrop?.update(time, delta);
    }
}
