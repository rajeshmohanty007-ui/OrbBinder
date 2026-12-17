import Phaser from "phaser";
import { registerAtmosphereShaders } from "../shaders/AtmosphereShaders";

export function registerMenuBackdropAnimations(scene) {
    if (!scene.anims.exists('menu-fire-loop')) {
        scene.anims.create({
            key: 'menu-fire-loop',
            frames: scene.anims.generateFrameNumbers('menu_fire', { start: 0, end: 5 }),
            frameRate: 9,
            repeat: -1
        });
    }
    if (!scene.anims.exists('menu-lamp-flicker')) {
        scene.anims.create({
            key: 'menu-lamp-flicker',
            frames: scene.anims.generateFrameNumbers('lamp', { start: 0, end: 3 }),
            frameRate: 6,
            repeat: -1
        });
    }
    if (!scene.anims.exists('menu-plant-top')) {
        scene.anims.create({
            key: 'menu-plant-top',
            frames: scene.anims.generateFrameNumbers('plant_top', { start: 0, end: 3 }),
            frameRate: 4,
            repeat: -1
        });
    }
    if (!scene.anims.exists('menu-plant-bot')) {
        scene.anims.create({
            key: 'menu-plant-bot',
            frames: scene.anims.generateFrameNumbers('plant_bot', { start: 0, end: 3 }),
            frameRate: 4,
            repeat: -1
        });
    }
}

export default class LevelsBackdrop {
    /**
     * Renders the nocturnal stone-ruin courtyard for the Levels view at `offsetX`
     * using existing game assets and dynamic elements matching StartScene.
     * @param {Phaser.Scene} scene
     * @param {object} [options]
     * @param {number} [options.offsetX=0]
     * @param {boolean} [options.createClouds=true]
     */
    constructor(scene, options = {}) {
        this.scene = scene;
        this.offsetX = options.offsetX ?? 0;
        this.createClouds = options.createClouds ?? true;
        this.hasWebGL = registerAtmosphereShaders(scene);
        registerMenuBackdropAnimations(scene);

        this.build();
    }

    ensureSkyGradientTexture() {
        const key = 'levels_sky_grad';
        if (this.scene.textures.exists(key) || !this.scene.textures.exists('sky')) {
            return key;
        }
        const img = this.scene.textures.get('sky').getSourceImage();
        const cropX = Math.min(260, Math.max(0, img.width - 100));
        const cropW = img.width - cropX;
        const canvasTex = this.scene.textures.createCanvas(key, cropW, img.height);
        const ctx = canvasTex.getContext();
        ctx.drawImage(img, cropX, 0, cropW, img.height, 0, 0, cropW, img.height);
        canvasTex.refresh();
        return key;
    }

    build() {
        const ox = this.offsetX;

        // 1. Nocturnal sky gradient (cropped from sky.png without duplicate moon)
        const skyKey = this.ensureSkyGradientTexture();
        const sky = this.scene.add.image(ox, 0, skyKey);
        sky.setOrigin(0, 0);
        sky.setDisplaySize(960, 400);
        sky.setTint(0xd8e2f4);
        sky.setDepth(0);

        // 2. Twinkling pixel stars
        if (this.hasWebGL && this.scene.cache.shader.exists('star-sky')) {
            this.starSky = this.scene.add.shader('star-sky', ox + 480, 62, 960, 124);
            this.starSky.setDepth(0.1);
        }

        // 3. Drifting cloud layers (optional when StartScene owns unified 1920px clouds)
        if (this.createClouds) {
            this.cloudsFar = this.scene.add.tileSprite(ox + 480, 0, 960, 112, 'clouds_far');
            this.cloudsFar.setOrigin(0.5, 0);
            this.cloudsFar.setTileScale(2, 2);
            this.cloudsFar.tilePositionY = 16;
            this.cloudsFar.setDepth(0.2);

            this.cloudsNear = this.scene.add.tileSprite(ox + 480, 0, 960, 112, 'clouds_near');
            this.cloudsNear.setOrigin(0.5, 0);
            this.cloudsNear.setTileScale(2, 2);
            this.cloudsNear.tilePositionY = 32;
            this.cloudsNear.setDepth(0.3);
        }

        // 4. Distant ruins silhouette along horizon
        const farRuins = this.scene.add.tileSprite(ox + 480, 392, 960, 256, 'far_ruins');
        farRuins.setOrigin(0.5, 1);
        farRuins.setTileScale(2, 2);
        farRuins.setAlpha(0.72);
        farRuins.setDepth(0.45);

        // 5. Stone terrace ground matching menu_bg.png terrace height (y=378)
        for (let i = 0; i < 15; i++) {
            const gx = ox + i * 64;
            const topTile = this.scene.add.image(gx, 378, 'ground', 0);
            topTile.setOrigin(0, 0);
            topTile.setDepth(1.4);

            const midTile = this.scene.add.image(gx, 442, 'ground', 2);
            midTile.setOrigin(0, 0);
            midTile.setDepth(1.4);

            const botTile = this.scene.add.image(gx, 506, 'ground', 2);
            botTile.setOrigin(0, 0);
            botTile.setDepth(1.4);
        }

        // 6. Stone ruins architecture seated firmly onto the grassy terrace (y=388)
        const structures = [
            { key: 'stone_wall', x: ox + 108, y: 388, scale: 1.6, depth: 1.6 },
            { key: 'stone_arch', x: ox + 216, y: 388, scale: 1.75, depth: 1.65 },
            { key: 'stone_shrine', x: ox + 480, y: 388, scale: 1.7, depth: 1.62 },
            { key: 'pillar', x: ox + 754, y: 388, scale: 1.7, depth: 1.63 },
            { key: 'pillar_broken', x: ox + 862, y: 388, scale: 1.7, depth: 1.65 }
        ];
        structures.forEach(({ key, x, y, scale, depth }) => {
            const img = this.scene.add.image(x, y, key);
            img.setOrigin(0.5, 1);
            img.setScale(scale);
            img.setDepth(depth);
        });

        // 7. Nocturnal horizon mist
        if (this.hasWebGL && this.scene.cache.shader.exists('night-mist')) {
            this.groundMist = this.scene.add.shader('night-mist', ox + 480, 392, 960, 110);
            this.groundMist.setOrigin(0.5, 1);
            this.groundMist.setDepth(1.8);
        }

        // 8. Dynamic hanging lantern anchored under the stone arch keystone & warm glow
        const lamps = [
            { x: ox + 216, y: 204 }
        ];
        lamps.forEach(({ x, y }, idx) => {
            const lamp = this.scene.add.sprite(x, y, 'lamp', 0);
            lamp.setOrigin(0.5, 0);
            lamp.setScale(2);
            lamp.setDepth(2.1);
            lamp.play({ key: 'menu-lamp-flicker', startFrame: idx * 2 });

            const glow = this.scene.add.circle(x, y + 16, 34, 0xffaa33, 0.16);
            glow.setBlendMode(Phaser.BlendModes.ADD);
            glow.setDepth(1.9);
            this.scene.tweens.add({
                targets: glow,
                alpha: { from: 0.12, to: 0.24 },
                scale: { from: 0.94, to: 1.08 },
                duration: 850 + idx * 140,
                yoyo: true,
                repeat: -1,
                ease: 'Sine.easeInOut'
            });
        });

        // 9. Swaying plants along the terrace
        [82, 338, 622, 902].forEach((px, idx) => {
            const pBot = this.scene.add.sprite(ox + px, 390, 'plant_bot', idx % 4);
            pBot.setOrigin(0.5, 1);
            pBot.setScale(2);
            pBot.setDepth(2.2);
            pBot.play({ key: 'menu-plant-bot', startFrame: idx % 4 });

            const pTop = this.scene.add.sprite(ox + px, 358, 'plant_top', idx % 4);
            pTop.setOrigin(0.5, 1);
            pTop.setScale(2);
            pTop.setDepth(2.2);
            pTop.play({ key: 'menu-plant-top', startFrame: idx % 4 });
        });

        // 10. Animated fire braziers seated on ground & broken pillar cap
        const braziers = [
            { x: ox + 114, y: 392 },
            { x: ox + 862, y: 242 }
        ];
        braziers.forEach(({ x, y }, idx) => {
            const brazier = this.scene.add.sprite(x, y, 'menu_fire', 0);
            brazier.setOrigin(0.5, 1);
            brazier.setDepth(2.8);
            brazier.play({ key: 'menu-fire-loop', startFrame: idx * 3 });

            const glow = this.scene.add.circle(x, y - 36, 48, 0xff7722, 0.2);
            glow.setBlendMode(Phaser.BlendModes.ADD);
            glow.setDepth(2.7);
            this.scene.tweens.add({
                targets: glow,
                alpha: { from: 0.14, to: 0.26 },
                scale: { from: 0.92, to: 1.08 },
                duration: 560 + idx * 90,
                yoyo: true,
                repeat: -1,
                ease: 'Sine.easeInOut'
            });

            const embers = this.scene.add.particles(x, y - 38, 'particles2', {
                frame: [0, 1, 2],
                speedX: { min: -10, max: 18 },
                speedY: { min: -40, max: -16 },
                scale: { start: 1.0, end: 0.2 },
                alpha: { start: 0.85, end: 0 },
                lifespan: { min: 900, max: 1500 },
                frequency: 240,
                blendMode: 'ADD'
            });
            embers.setDepth(3);
        });

        // 11. Floating nocturnal wind motes
        const windMotes = this.scene.add.particles(0, 0, 'particles', {
            frame: [0, 1, 2, 3],
            emitZone: {
                type: 'random',
                source: new Phaser.Geom.Rectangle(ox, 90, 960, 290)
            },
            speedX: { min: 18, max: 44 },
            speedY: { min: -6, max: 5 },
            scale: { start: 1.15, end: 0 },
            alpha: { start: 0.55, end: 0 },
            lifespan: { min: 2400, max: 4000 },
            frequency: 240,
            blendMode: 'ADD'
        });
        windMotes.setDepth(3.2);

        // 12. Foreground ruins & framing stone pillars
        const fgRuins = this.scene.add.tileSprite(ox + 480, 540, 960, 128, 'fg_ruins');
        fgRuins.setOrigin(0.5, 1);
        fgRuins.setTileScale(2, 2);
        fgRuins.setDepth(3.5);

        const rightPillar = this.scene.add.image(ox + 934, 540, 'fg_pillar');
        rightPillar.setOrigin(0.5, 1);
        rightPillar.setScale(1.6, 1.85);
        rightPillar.setFlipX(true);
        rightPillar.setDepth(3.6);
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
    }
}
