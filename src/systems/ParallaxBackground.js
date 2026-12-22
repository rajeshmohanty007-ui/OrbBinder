import Phaser from "phaser";
import {
    ATMOSPHERE_PIPELINE_KEY,
    registerAtmosphereShaders
} from "../shaders/AtmosphereShaders";

const BG_COMPOSITE_KEY = "bg_ruins_composite";
const COMPOSITE_W = 1024;
const COMPOSITE_H = 256;

export default class ParallaxBackground {
    /**
     * Manages the static sky, drifting clouds, farground, background stone structures,
     * foreground silhouettes, and optional WebGL atmosphere shaders.
     * @param {Phaser.Scene} scene
     */
    constructor(scene) {
        this.scene = scene;
        this.hasWebGL = registerAtmosphereShaders(scene);
        this.fgPillars = [];
        this.spawnedWaves = new Set();

        this.createSkyAndClouds();
        this.createFarGround();
        this.createBackgroundRuins();
        this.createGroundMist();
        this.createForeground();
        this.syncWave(0);
    }

    applyAtmosphere(gameObject, config) {
        if (!this.hasWebGL || !gameObject?.setPostPipeline) return;
        gameObject.setPostPipeline(ATMOSPHERE_PIPELINE_KEY, config);
    }

    createSkyAndClouds() {
        // Static sky backdrop (never scrolls)
        this.sky = this.scene.add.image(0, 0, "sky");
        this.sky.setDisplaySize(960, 400);
        this.sky.setOrigin(0, 0);
        this.sky.setDepth(0);
        this.sky.setScrollFactor(0);

        // Subtle pixel starfield & moon glow behind clouds
        if (this.hasWebGL && this.scene.cache.shader.exists("star-sky")) {
            this.starSky = this.scene.add.shader("star-sky", 480, 175, 960, 350);
            this.starSky.setDepth(0.05);
            this.starSky.setScrollFactor(0);
        }

        // Drifting pixel-art clouds over the static sky
        this.cloudsFar = this.scene.add.tileSprite(480, 20, 960, 256, "clouds_far");
        this.cloudsFar.setOrigin(0.5, 0);
        this.cloudsFar.setTileScale(2, 2);
        this.cloudsFar.setDepth(0.15);
        this.cloudsFar.setScrollFactor(0);

        this.cloudsNear = this.scene.add.tileSprite(480, 38, 960, 256, "clouds_near");
        this.cloudsNear.setOrigin(0.5, 0);
        this.cloudsNear.setTileScale(2, 2);
        this.cloudsNear.setDepth(0.25);
        this.cloudsNear.setScrollFactor(0);
    }

    createFarGround() {
        this.farGround = this.scene.add.tileSprite(480, 372, 960, 256, "far_ruins");
        this.farGround.setOrigin(0.5, 1);
        this.farGround.setTileScale(2, 2);
        this.farGround.setDepth(0.45);
        this.farGround.setScrollFactor(0, 1);

        this.applyAtmosphere(this.farGround, {
            fogColor: [0.122, 0.255, 0.525],
            fogAmount: 0.42,
            mistStrength: 0.34,
            rimStrength: 0.16,
            darken: 1.0
        });
    }

    ensureCompositeBackgroundTexture() {
        if (this.scene.textures.exists(BG_COMPOSITE_KEY)) {
            return;
        }

        const canvasTex = this.scene.textures.createCanvas(BG_COMPOSITE_KEY, COMPOSITE_W, COMPOSITE_H);
        const ctx = canvasTex.getContext();
        ctx.imageSmoothingEnabled = false;

        // Curated panoramic composition of pillar.png-matched stone structures (1024px @ 1x -> 2048px @ 2x)
        const placements = [
            { key: "stone_wall", x: 18 },
            { key: "pillar", x: 132 },
            { key: "stone_arch", x: 224 },
            { key: "pillar_broken", x: 374 },
            { key: "stone_shrine", x: 468 },
            { key: "stone_wall", x: 564 },
            { key: "pillar", x: 678 },
            { key: "pillar_broken", x: 760 },
            { key: "stone_arch", x: 842 },
            { key: "pillar_broken", x: 974 }
        ];

        placements.forEach(({ key, x }) => {
            if (!this.scene.textures.exists(key)) return;
            const img = this.scene.textures.get(key).getSourceImage();
            const dy = COMPOSITE_H - img.height;
            ctx.drawImage(img, x, dy);
            // Wrap any overhang at right edge back to x=0 for seamless tiling
            if (x + img.width > COMPOSITE_W) {
                ctx.drawImage(img, x - COMPOSITE_W, dy);
            }
        });

        canvasTex.refresh();
    }

    createBackgroundRuins() {
        this.ensureCompositeBackgroundTexture();

        this.bgGround = this.scene.add.tileSprite(480, 368, 960, 512, BG_COMPOSITE_KEY);
        this.bgGround.setOrigin(0.5, 1);
        this.bgGround.setTileScale(2, 2);
        this.bgGround.setDepth(0.65);
        this.bgGround.setScrollFactor(0, 1);

        this.applyAtmosphere(this.bgGround, {
            fogColor: [0.122, 0.255, 0.525],
            fogAmount: 0.16,
            mistStrength: 0.22,
            rimStrength: 0.22,
            darken: 0.94
        });
    }

    createGroundMist() {
        if (!this.hasWebGL || !this.scene.cache.shader.exists("night-mist")) return;

        this.groundMist = this.scene.add.shader("night-mist", 480, 376, 960, 120);
        this.groundMist.setOrigin(0.5, 1);
        this.groundMist.setDepth(0.85);
        this.groundMist.setScrollFactor(0, 1);
    }

    createForeground() {
        this.fgGround = this.scene.add.tileSprite(480, 540, 960, 128, "fg_ruins");
        this.fgGround.setOrigin(0.5, 1);
        this.fgGround.setTileScale(2, 2);
        this.fgGround.setDepth(13);
        this.fgGround.setScrollFactor(0, 1);

        this.applyAtmosphere(this.fgGround, {
            fogColor: [0.06, 0.09, 0.16],
            fogAmount: 0.04,
            mistStrength: 0.06,
            rimStrength: 0.14,
            darken: 0.92
        });
    }

    addForegroundPillar(worldX, flipX = false, scaleY = 2) {
        const pillar = this.scene.add.image(worldX, 540, "fg_pillar");
        pillar.setOrigin(0.5, 1);
        pillar.setScale(2, scaleY);
        pillar.setFlipX(flipX);
        pillar.setDepth(13);
        pillar.setScrollFactor(1.32, 1);

        this.applyAtmosphere(pillar, {
            fogColor: [0.06, 0.09, 0.16],
            fogAmount: 0.04,
            mistStrength: 0.05,
            rimStrength: 0.14,
            darken: 0.92
        });

        this.fgPillars.push(pillar);
    }

    /**
     * Ensures foreground parallax pillars exist for wave `index` without covering combat actors.
     * @param {number} index
     */
    syncWave(index) {
        if (this.spawnedWaves.has(index)) return;
        this.spawnedWaves.add(index);

        const cullBeforeX = 960 * index * 1.32 - 200;
        if (this.fgPillars.length > 0) {
            const kept = [];
            for (const pillar of this.fgPillars) {
                if (!pillar || !pillar.scene) continue;
                if (pillar.x < cullBeforeX) {
                    pillar.destroy();
                } else {
                    kept.push(pillar);
                }
            }
            this.fgPillars = kept;
        }

        if (index === 0) {
            // Sweeps past hero early while walking toward wave 0 combat
            this.addForegroundPillar(740, false, 1.9);
        }

        // Combat camera settles around scrollX = 1152 + 960 * index;
        // place framing foreground pillars at screen edges (x~40 and x~920) during combat
        // so they sweep past during traversal and frame the fight cleanly.
        const combatScrollX = 1152 + 960 * index;
        this.addForegroundPillar(Math.round(combatScrollX * 1.32 + 40), false, 2.0);
        this.addForegroundPillar(Math.round(combatScrollX * 1.32 + 920), true, 1.85);
    }

    update(delta = 16.67) {
        const dt = Math.min(delta, 100) * 0.001;
        const camScrollX = this.scene.cameras.main.scrollX;

        // Clouds drift gently across the static sky
        if (this.cloudsFar) {
            this.cloudsFar.tilePositionX += 3.5 * dt;
        }
        if (this.cloudsNear) {
            this.cloudsNear.tilePositionX += 7.0 * dt;
        }

        // Layered parallax (divided by tileScaleX=2 so screen scroll matches factor)
        if (this.farGround) {
            this.farGround.tilePositionX = (camScrollX * 0.16) / 2;
        }
        if (this.bgGround) {
            this.bgGround.tilePositionX = (camScrollX * 0.45) / 2;
        }
        if (this.fgGround) {
            this.fgGround.tilePositionX = (camScrollX * 1.32) / 2;
        }
        if (this.groundMist) {
            this.groundMist.setUniform("scrollOffset.value", camScrollX * 0.55);
        }
    }

    destroy() {
        this.fgPillars.forEach(p => p?.destroy());
        this.fgPillars = [];
        this.spawnedWaves.clear();
    }
}
