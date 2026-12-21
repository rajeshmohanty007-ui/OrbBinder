import Phaser from "phaser";
import visuals from "../data/visuals.json";
import { hexToInt } from "../ui/theme.js";
import { getSetting } from "../ui/settings.js";

export default class Particles {
    constructor(scene) {
        this.scene = scene;
    }
    Explosion(x, y) {
        const emitter = this.scene.add.particles(x, y, 'particles', {
            frame: 0,
            speed: 100,
            scale: 0.2,
            lifespan: 500,
            quantity: 20,
            blendMode: 'ADD',
        });
        emitter.emitParticle(10);
        this.scene.time.delayedCall(500, () => {
            if (emitter.active) {
                emitter.destroy();
            }
        });
    }
    Smoke(x, y) {
        const emitter = this.scene.add.particles(x, y, 'particles', {
            frame: 1,
            speed: 100,
            scale: 0.2,
            lifespan: 500,
            quantity: 20,
            blendMode: 'ADD',
        });
        emitter.emitParticle(10);
        this.scene.time.delayedCall(500, () => {
            if (emitter.active) {
                emitter.destroy();
            }
        });
    }
    AmbientParticles(x, y) {

        const ambientParticles = this.scene.add.particles(0, 0, 'particles', {
            frame: [0, 1, 2, 3], // Randomly picks from the 4 frames
            emitZone: {
                type: 'random',
                source: new Phaser.Geom.Rectangle(0, 150, 2880, 250) // Floating area above ground
            },
            speedY: { min: -20, max: -5 },      // Gentle upward drift
            speedX: { min: -10, max: 10 },
            scale: { start: 1.5, end: 0 },
            alpha: { start: 0.8, end: 0 },
            lifespan: { min: 2500, max: 4000 },
            frequency: 150,                     // Spawns every 150ms
            blendMode: 'ADD'                    // Glowing effect
        });
        ambientParticles.setDepth(3);           // Set depth between background and hero

    }
    startBurn(target) {
        if (this.burnEmitter && this.burnEmitter.active) {
            return this.burnEmitter;
        }
        const x = target?.x ?? 0;
        const y = target?.y ?? 0;

        this.burnEmitter = this.scene.add.particles(x, y + 15, 'particles2', {
            frame: 0,
            anim: 'fire_particle',
            lifespan: { min: 400, max: 700 },
            speedX: { min: -25, max: 25 },
            speedY: { min: -60, max: -20 },
            scale: { start: 2.2, end: 0.6 },
            alpha: { start: 0.9, end: 0 },
            frequency: 90,
            quantity: 1,
            blendMode: 'ADD'
        });
        this.burnEmitter.setDepth(15);
        this.burnTarget = target;
        return this.burnEmitter;
    }

    stopBurn(immediate = false) {
        if (!this.burnEmitter) return;
        const emitter = this.burnEmitter;
        this.burnEmitter = null;
        this.burnTarget = null;

        if (emitter.active) {
            if (immediate) {
                emitter.destroy();
                return;
            }
            emitter.stop();
            this.scene.time.delayedCall(750, () => {
                if (emitter.active) {
                    emitter.destroy();
                }
            });
        }
    }

    startPoison(target) {
        if (this.poisonEmitter && this.poisonEmitter.active) {
            return this.poisonEmitter;
        }
        const x = target?.x ?? 0;
        const y = target?.y ?? 0;

        this.poisonEmitter = this.scene.add.particles(x, y + 15, 'particles2', {
            frame: 8,
            anim: 'poison',
            lifespan: { min: 400, max: 700 },
            speedX: { min: -25, max: 25 },
            speedY: { min: -60, max: -20 },
            scale: { start: 2.2, end: 0.6 },
            alpha: { start: 0.9, end: 0 },
            frequency: 90,
            quantity: 1,
            blendMode: 'ADD'
        });
        this.poisonEmitter.setDepth(15);
        this.poisonTarget = target;
        return this.poisonEmitter;
    }

    stopPoison(immediate = false) {
        if (!this.poisonEmitter) return;
        const emitter = this.poisonEmitter;
        this.poisonEmitter = null;
        this.poisonTarget = null;

        if (emitter.active) {
            if (immediate) {
                emitter.destroy();
                return;
            }
            emitter.stop();
            this.scene.time.delayedCall(750, () => {
                if (emitter.active) {
                    emitter.destroy();
                }
            });
        }
    }

    update() {
        if (this.burnEmitter?.active && this.burnTarget?.active) {
            this.burnEmitter.setPosition(this.burnTarget.x, this.burnTarget.y + 15);
        }
        if (this.poisonEmitter?.active && this.poisonTarget?.active) {
            this.poisonEmitter.setPosition(this.poisonTarget.x, this.poisonTarget.y + 15);
        }
    }

    burnfx(x, y) {
        const emitter = this.scene.add.particles(x, y, 'particles2', {
            anim: 'fire_particle',
            lifespan: { min: 450, max: 750 },
            speedX: { min: -40, max: 40 },
            speedY: { min: -75, max: -20 },
            scale: { start: 2.2, end: 0.6 },
            alpha: { start: 1, end: 0 },
            emitting: false,
            blendMode: 'ADD'
        });
        emitter.setDepth(15);
        emitter.explode(16);
        this.scene.time.delayedCall(850, () => {
            if (emitter.active) {
                emitter.destroy();
            }
        });
    }
    firefx(x, y) {
        return this.burnfx(x, y);
    }
    poisonfx(x, y) {
        const emitter = this.scene.add.particles(x, y, 'particles2', {
            anim: 'poison',
            lifespan: { min: 450, max: 750 },
            speedX: { min: -40, max: 40 },
            speedY: { min: -75, max: -20 },
            scale: { start: 2.2, end: 0.6 },
            alpha: { start: 1, end: 0 },
            emitting: false,
            blendMode: 'ADD'
        });
        emitter.setDepth(15);
        emitter.explode(16);
        this.scene.time.delayedCall(850, () => {
            if (emitter.active) {
                emitter.destroy();
            }
        });
    }

    /**
     * Placeholder elemental burst around the hero when a Legacy tier activates.
     * Uses existing 'particles' / 'particles2' spritesheets tinted by element color.
     */
    playLegacyActivation(target, element, tier = 1) {
        if (!this.scene?.sys?.isActive() || !target?.active) return;
        const elHex = visuals.elementColors?.[element] || "#ffd27a";
        const elTint = hexToInt(elHex);
        const reduceFlashing = Boolean(getSetting("reduceFlashing"));
        const x = target.x;
        const y = target.y;
        const count = reduceFlashing ? 8 : (tier >= 2 ? 22 : 14);

        const cfg = element === "fire"
            ? {
                key: 'particles2',
                opts: {
                    anim: 'fire_particle',
                    tint: elTint,
                    lifespan: { min: 350, max: 650 },
                    speedX: { min: -55, max: 55 },
                    speedY: { min: -85, max: -20 },
                    scale: { start: tier >= 2 ? 2.4 : 1.9, end: 0.4 },
                    alpha: { start: 0.95, end: 0 },
                    emitting: false,
                    blendMode: 'ADD'
                }
            }
            : {
                key: 'particles',
                opts: {
                    frame: [0, 1, 2, 3],
                    tint: elTint,
                    lifespan: { min: 380, max: 680 },
                    speed: { min: 35, max: tier >= 2 ? 110 : 80 },
                    angle: element === "earth" ? { min: 210, max: 330 } : { min: 0, max: 360 },
                    gravityY: element === "earth" ? 120 : (element === "water" ? 60 : -30),
                    scale: { start: tier >= 2 ? 2.2 : 1.7, end: 0.3 },
                    alpha: { start: 0.95, end: 0 },
                    emitting: false,
                    blendMode: 'ADD'
                }
            };

        const emitter = this.scene.add.particles(x, y, cfg.key, cfg.opts);
        emitter.setDepth(14);
        emitter.explode(count);
        this.scene.time.delayedCall(750, () => {
            if (emitter.active) emitter.destroy();
        });
    }
}