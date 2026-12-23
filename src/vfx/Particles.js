import Phaser from "phaser";
import visuals from "../data/visuals.json";
import { hexToInt } from "../ui/theme.js";
import { getSetting } from "../ui/settings.js";

const STATUS_VFX_META = {
    burn:        { color: "#ff6a2b", tint: 0xff6a2b, label: "BURN",     tex: "vfx_dot",     mode: "rise" },
    poison:      { color: "#9b5de5", tint: 0x9b5de5, label: "POISON",   tex: "vfx_dot",     mode: "rise" },
    exposed:     { color: "#e5a93b", tint: 0xe5a93b, label: "EXPOSED",  tex: "vfx_diamond", mode: "orbit" },
    mired:       { color: "#6aa872", tint: 0x6aa872, label: "MIRED",    tex: "vfx_drop",    mode: "sink" },
    scalded:     { color: "#a8d8ff", tint: 0xa8d8ff, label: "SCALDED",  tex: "vfx_wisp",    mode: "rise" },
    regen:       { color: "#5be37d", tint: 0x5be37d, label: "REGEN",    tex: "vfx_plus",    mode: "rise" },
    attack_up:   { color: "#ffd166", tint: 0xffd166, label: "ATK UP",   tex: "vfx_diamond", mode: "rise" },
    attack_down: { color: "#8d99ae", tint: 0x8d99ae, label: "ATK DOWN", tex: "vfx_drop",    mode: "sink" },
    weaken:      { color: "#66ccff", tint: 0x66ccff, label: "WEAKEN",   tex: "vfx_drop",    mode: "sink" },
    ward:        { color: "#66ffaa", tint: 0x66ffaa, label: "WARD",     tex: "vfx_diamond", mode: "ring" }
};

export function getStatusVfxMeta(type) {
    return STATUS_VFX_META[type] || {
        color: "#ffd27a",
        tint: 0xffd27a,
        label: String(type || "STATUS").toUpperCase(),
        tex: "vfx_dot",
        mode: "rise"
    };
}

export default class Particles {
    constructor(scene) {
        this.scene = scene;
        this.activeEffects = new Map();
        this.transientObjects = new Set();
        this.activeTweens = new Set();
        this.activeTimers = new Set();
        this.flashTimers = new WeakMap();
        this.ambientParticles = null;
        this.burnEmitter = null;
        this.burnTarget = null;
        this.poisonEmitter = null;
        this.poisonTarget = null;
    }

    ensureStatusTextures() {
        const s = this.scene;
        if (!s?.textures || !s?.make?.graphics) return;

        const make = (key, w, h, drawFn) => {
            if (s.textures.exists(key)) return;
            const g = s.make.graphics({ x: 0, y: 0, add: false });
            drawFn(g);
            g.generateTexture(key, w, h);
            g.destroy();
        };

        make("vfx_dot", 8, 8, (g) => {
            g.fillStyle(0xffffff, 1);
            g.fillCircle(4, 4, 3);
        });
        make("vfx_diamond", 10, 10, (g) => {
            g.fillStyle(0xffffff, 1);
            g.fillTriangle(5, 0, 10, 5, 5, 10);
            g.fillTriangle(5, 0, 0, 5, 5, 10);
        });
        make("vfx_plus", 10, 10, (g) => {
            g.fillStyle(0xffffff, 1);
            g.fillRect(4, 1, 2, 8);
            g.fillRect(1, 4, 8, 2);
        });
        make("vfx_wisp", 12, 12, (g) => {
            g.fillStyle(0xffffff, 0.55);
            g.fillCircle(6, 6, 5);
            g.fillStyle(0xffffff, 0.9);
            g.fillCircle(5, 5, 3);
        });
        make("vfx_drop", 8, 10, (g) => {
            g.fillStyle(0xffffff, 1);
            g.fillTriangle(4, 0, 8, 6, 0, 6);
            g.fillCircle(4, 6, 3.5);
        });
    }

    _schedule(ms, fn) {
        if (!this.scene?.time?.delayedCall) return null;
        let handle = null;
        handle = this.scene.time.delayedCall(ms, () => {
            if (handle) this.activeTimers.delete(handle);
            if (!this.scene?.sys?.isActive?.()) return;
            fn();
        });
        if (handle) this.activeTimers.add(handle);
        return handle;
    }

    _trackTween(cfg) {
        if (!this.scene?.tweens?.add) return null;
        const origComplete = cfg.onComplete;
        const origStop = cfg.onStop;
        let tw = null;
        tw = this.scene.tweens.add({
            ...cfg,
            onComplete: (...args) => {
                if (tw) this.activeTweens.delete(tw);
                origComplete?.(...args);
            },
            onStop: (...args) => {
                if (tw) this.activeTweens.delete(tw);
                origStop?.(...args);
            }
        });
        if (tw) this.activeTweens.add(tw);
        return tw;
    }

    _trackObj(obj) {
        if (obj) this.transientObjects.add(obj);
        return obj;
    }

    _destroyObj(obj) {
        if (!obj) return;
        this.transientObjects.delete(obj);
        try {
            if (obj.active !== false) obj.destroy();
        } catch {
            // Ignore already-destroyed objects
        }
    }

    _getSpriteBounds(target) {
        if (!target || !target.active) {
            return { x: 0, y: 0, topY: 0, bottomY: 0, w: 48, h: 56 };
        }
        const top = target.getTopCenter ? target.getTopCenter() : { x: target.x, y: target.y - 28 };
        const bot = target.getBottomCenter ? target.getBottomCenter() : { x: target.x, y: target.y + 28 };
        const h = Math.max(36, bot.y - top.y);
        const w = Math.max(32, Math.abs(target.displayWidth || 48));
        return { x: target.x, y: (top.y + bot.y) * 0.5, topY: top.y, bottomY: bot.y, w, h };
    }

    _spawnLabel(target, text, color, { fontSize = "15px", yOffset = -10, duration = 950, rise = 34 } = {}) {
        if (!this.scene?.sys?.isActive?.() || !target?.active) return null;
        const b = this._getSpriteBounds(target);
        const txt = this._trackObj(this.scene.add.text(b.x, b.topY + yOffset, text, {
            fontFamily: "Inter, 'Segoe UI', Arial, sans-serif",
            fontSize,
            fontStyle: "bold",
            color,
            stroke: "#090d16",
            strokeThickness: 4
        }).setOrigin(0.5));
        txt.setDepth(32);

        this._trackTween({
            targets: txt,
            y: txt.y - rise,
            alpha: { from: 1, to: 0 },
            duration,
            ease: "Sine.easeOut",
            onComplete: () => this._destroyObj(txt)
        });
        return txt;
    }

    _flashSprite(target, tint, durationMs = 160) {
        if (!target?.active || getSetting("reduceFlashing")) return;
        const prev = this.flashTimers.get(target);
        if (prev) {
            prev.remove(false);
            this.activeTimers.delete(prev);
        }
        target.setTint(tint);
        const handle = this._schedule(durationMs, () => {
            this.flashTimers.delete(target);
            if (target?.active) {
                target.clearTint();
            }
        });
        if (handle) this.flashTimers.set(target, handle);
    }

    Explosion(x, y) {
        const emitter = this._trackObj(this.scene.add.particles(x, y, 'particles', {
            frame: 0,
            speed: 100,
            scale: 0.2,
            lifespan: 500,
            quantity: 20,
            blendMode: 'ADD',
        }));
        emitter.emitParticle(10);
        this._schedule(520, () => this._destroyObj(emitter));
    }

    Smoke(x, y) {
        const emitter = this._trackObj(this.scene.add.particles(x, y, 'particles', {
            frame: 1,
            speed: 100,
            scale: 0.2,
            lifespan: 500,
            quantity: 20,
            blendMode: 'ADD',
        }));
        emitter.emitParticle(10);
        this._schedule(520, () => this._destroyObj(emitter));
    }

    AmbientParticles() {
        if (this.ambientParticles?.active) return;
        this.ambientParticles = this.scene.add.particles(0, 0, 'particles', {
            frame: [0, 1, 2, 3],
            emitZone: {
                type: 'random',
                source: new Phaser.Geom.Rectangle(0, 150, 2880, 250)
            },
            speedY: { min: -20, max: -5 },
            speedX: { min: -10, max: 10 },
            scale: { start: 1.5, end: 0 },
            alpha: { start: 0.8, end: 0 },
            lifespan: { min: 2500, max: 4000 },
            frequency: 150,
            blendMode: 'ADD'
        });
        this.ambientParticles.setDepth(3);
    }

    startBurn(target) {
        if (this.burnEmitter && this.burnEmitter.active) {
            this.burnTarget = target;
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
            this._schedule(750, () => {
                if (emitter.active) emitter.destroy();
            });
        }
    }

    startPoison(target) {
        if (this.poisonEmitter && this.poisonEmitter.active) {
            this.poisonTarget = target;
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
            this._schedule(750, () => {
                if (emitter.active) emitter.destroy();
            });
        }
    }

    /**
     * Reconcile subtle looping effects attached to a sprite (hero or enemy) for every active status.
     */
    syncEntityStatuses(side, target, statusList = []) {
        if (!this.scene?.sys?.isActive?.()) return;
        this.ensureStatusTextures();

        if (!target || !target.active) {
            this.clearSide(side, true);
            return;
        }

        const reduceFlashing = Boolean(getSetting("reduceFlashing"));
        const activeMap = new Map();
        for (const s of (Array.isArray(statusList) ? statusList : [])) {
            if (s?.type && STATUS_VFX_META[s.type]) {
                activeMap.set(s.type, s);
            }
        }

        // Remove effects that are no longer active or whose mode changed (e.g. reduceFlashing toggled)
        for (const [key, entry] of [...this.activeEffects.entries()]) {
            if (entry.side !== side) continue;
            const live = activeMap.get(entry.type);
            if (!live || entry.reduceFlashing !== reduceFlashing || entry.target !== target) {
                this._stopEffectEntry(key, entry, Boolean(!target?.active));
            }
        }

        // Start any newly active effects
        for (const [type, statusObj] of activeMap.entries()) {
            const key = `${side}:${type}`;
            if (this.activeEffects.has(key)) {
                const entry = this.activeEffects.get(key);
                entry.doubled = Boolean(statusObj.doubled);
                entry.stacks = statusObj.stacks ?? 1;
                continue;
            }
            const entry = this._createLoopEffect(side, target, type, statusObj, reduceFlashing);
            if (entry) {
                this.activeEffects.set(key, entry);
            }
        }
    }

    _createLoopEffect(side, target, type, statusObj, reduceFlashing) {
        const meta = getStatusVfxMeta(type);
        const b = this._getSpriteBounds(target);
        const entry = {
            side,
            type,
            target,
            emitter: null,
            ring: null,
            ringTween: null,
            reduceFlashing,
            doubled: Boolean(statusObj?.doubled),
            stacks: statusObj?.stacks ?? 1,
            anchorOffsetY: 0
        };

        if (reduceFlashing) {
            // Calm static subtle indicator ring (no pulsing, no particle flash)
            const ring = this.scene.add.graphics({ x: b.x, y: b.y });
            ring.setDepth(type === "ward" ? 13 : 11);
            ring.lineStyle(2, meta.tint, 0.38);
            const ry = meta.mode === "sink" ? b.h * 0.12 : (meta.mode === "rise" ? -b.h * 0.05 : 0);
            ring.strokeEllipse(0, ry, Math.max(36, b.w * 0.72), Math.max(14, b.h * 0.24));
            entry.ring = ring;
            entry.anchorOffsetY = b.y - target.y;
            return entry;
        }

        if (meta.mode === "ring") {
            const ring = this.scene.add.graphics({ x: b.x, y: b.y });
            ring.setDepth(13);
            ring.lineStyle(2, meta.tint, 0.55);
            ring.strokeEllipse(0, 0, Math.max(44, b.w * 0.85), Math.max(50, b.h * 0.88));
            ring.setAlpha(0.28);
            entry.ring = ring;
            entry.anchorOffsetY = b.y - target.y;
            entry.ringTween = this._trackTween({
                targets: ring,
                alpha: { from: 0.22, to: 0.58 },
                duration: 950,
                yoyo: true,
                repeat: -1,
                ease: "Sine.easeInOut"
            });
            return entry;
        }

        if (type === "burn" && this.scene.textures?.exists("particles2")) {
            const isDoubled = Boolean(statusObj?.doubled);
            entry.emitter = this.scene.add.particles(b.x, b.bottomY - 8, "particles2", {
                frame: 0,
                anim: "fire_particle",
                tint: isDoubled ? 0xffaa33 : 0xffffff,
                lifespan: { min: 360, max: 620 },
                speedX: { min: -20, max: 20 },
                speedY: { min: isDoubled ? -78 : -54, max: -20 },
                scale: { start: isDoubled ? 2.4 : 1.7, end: 0.45 },
                alpha: { start: isDoubled ? 0.88 : 0.7, end: 0 },
                frequency: isDoubled ? 85 : 130,
                quantity: 1,
                blendMode: "ADD"
            });
            entry.emitter.setDepth(14);
            entry.anchorOffsetY = (b.bottomY - 8) - target.y;
            return entry;
        }

        if (type === "poison" && this.scene.textures?.exists("particles2")) {
            const stacks = statusObj?.stacks ?? 1;
            entry.emitter = this.scene.add.particles(b.x, b.bottomY - 10, "particles2", {
                frame: 8,
                anim: "poison",
                lifespan: { min: 420, max: 720 },
                speedX: { min: -20, max: 20 },
                speedY: { min: -52, max: -18 },
                scale: { start: 1.5 + stacks * 0.2, end: 0.45 },
                alpha: { start: 0.72, end: 0 },
                frequency: Math.max(90, 175 - stacks * 25),
                quantity: 1,
                blendMode: "ADD"
            });
            entry.emitter.setDepth(14);
            entry.anchorOffsetY = (b.bottomY - 10) - target.y;
            return entry;
        }

        // Code-drawn procedural texture loops for exposed, mired, scalded, regen, attack_up, attack_down, weaken
        const halfW = Math.max(12, b.w * 0.36);
        let emitOpts;
        if (meta.mode === "orbit") {
            entry.anchorOffsetY = b.y - target.y;
            emitOpts = {
                x: { min: -halfW, max: halfW },
                y: { min: -b.h * 0.28, max: b.h * 0.22 },
                tint: meta.tint,
                lifespan: { min: 520, max: 820 },
                speedX: { min: -14, max: 14 },
                speedY: { min: -10, max: 10 },
                scale: { values: [0, 0.9, 0], interpolation: "linear" },
                alpha: { values: [0, 0.75, 0], interpolation: "linear" },
                frequency: 240,
                quantity: 1,
                blendMode: "ADD"
            };
        } else if (meta.mode === "sink") {
            entry.anchorOffsetY = type === "mired" ? (b.bottomY - 14 - target.y) : (b.y - target.y - 8);
            emitOpts = {
                x: { min: -halfW * 0.85, max: halfW * 0.85 },
                y: { min: -10, max: 6 },
                tint: meta.tint,
                lifespan: { min: 520, max: 820 },
                speedX: { min: -6, max: 6 },
                speedY: { min: 14, max: 32 },
                scale: { start: type === "mired" ? 1.0 : 0.78, end: 0.35 },
                alpha: { start: 0.68, end: 0 },
                frequency: type === "mired" ? 210 : 280,
                quantity: 1
            };
            if (type === "mired") {
                const ring = this.scene.add.graphics({ x: b.x, y: b.bottomY - 4 });
                ring.setDepth(2.6);
                ring.fillStyle(meta.tint, 0.28);
                ring.fillEllipse(0, 0, Math.max(44, b.w * 0.9), 14);
                ring.lineStyle(1.5, meta.tint, 0.55);
                ring.strokeEllipse(0, 0, Math.max(44, b.w * 0.9), 14);
                entry.ring = ring;
                entry.ringOffsetY = (b.bottomY - 4) - target.y;
            }
        } else {
            // rise (scalded, regen, attack_up)
            entry.anchorOffsetY = b.y - target.y + b.h * 0.14;
            emitOpts = {
                x: { min: -halfW * 0.9, max: halfW * 0.9 },
                y: { min: -12, max: 10 },
                tint: meta.tint,
                lifespan: { min: 650, max: 980 },
                speedX: { min: -10, max: 10 },
                speedY: { min: type === "scalded" ? -42 : -32, max: -16 },
                scale: type === "scalded"
                    ? { start: 0.95, end: 1.5 }
                    : { start: 0.95, end: 0.2 },
                alpha: { start: type === "scalded" ? 0.52 : 0.75, end: 0 },
                frequency: type === "scalded" ? 190 : 240,
                quantity: 1,
                blendMode: type === "scalded" ? "NORMAL" : "ADD"
            };
        }

        const texKey = this.scene.textures?.exists(meta.tex) ? meta.tex : "vfx_dot";
        entry.emitter = this.scene.add.particles(b.x, target.y + entry.anchorOffsetY, texKey, emitOpts);
        entry.emitter.setDepth(14);
        return entry;
    }

    _stopEffectEntry(key, entry, immediate = false) {
        this.activeEffects.delete(key);
        if (!entry) return;
        if (entry.ringTween) {
            entry.ringTween.stop();
            this.activeTweens.delete(entry.ringTween);
            entry.ringTween = null;
        }
        if (entry.ring) {
            if (immediate || !entry.ring.active) {
                if (entry.ring.active) entry.ring.destroy();
            } else {
                const ring = this._trackObj(entry.ring);
                this._trackTween({
                    targets: ring,
                    alpha: 0,
                    duration: 240,
                    onComplete: () => this._destroyObj(ring)
                });
            }
            entry.ring = null;
        }
        if (entry.emitter) {
            const em = entry.emitter;
            entry.emitter = null;
            if (em.active) {
                if (immediate) {
                    em.destroy();
                } else {
                    em.stop();
                    this._schedule(900, () => {
                        if (em.active) em.destroy();
                    });
                }
            }
        }
    }

    playStatusApplied(target, type, { labelOverride = null, yOffset = -12 } = {}) {
        if (!this.scene?.sys?.isActive?.() || !target?.active) return;
        this.ensureStatusTextures();
        const meta = getStatusVfxMeta(type);
        const reduceFlashing = Boolean(getSetting("reduceFlashing"));
        const b = this._getSpriteBounds(target);
        const texKey = this.scene.textures?.exists(meta.tex) ? meta.tex : "vfx_dot";

        if (!reduceFlashing) {
            const emitter = this._trackObj(this.scene.add.particles(b.x, b.y, texKey, {
                tint: meta.tint,
                lifespan: { min: 300, max: 560 },
                speed: { min: 35, max: 110 },
                scale: { start: 1.25, end: 0.2 },
                alpha: { start: 0.95, end: 0 },
                emitting: false,
                blendMode: "ADD"
            }));
            emitter.setDepth(18);
            emitter.explode(14);
            this._schedule(620, () => this._destroyObj(emitter));
        } else {
            // Single calm tinted ring fade
            const ring = this._trackObj(this.scene.add.graphics({ x: b.x, y: b.y }));
            ring.setDepth(18);
            ring.lineStyle(2, meta.tint, 0.7);
            ring.strokeCircle(0, 0, Math.max(22, b.w * 0.48));
            this._trackTween({
                targets: ring,
                alpha: 0,
                duration: 380,
                onComplete: () => this._destroyObj(ring)
            });
        }

        this._spawnLabel(target, labelOverride || meta.label, meta.color, {
            fontSize: "14px",
            yOffset,
            duration: 950,
            rise: 30
        });
    }

    playStatusTick(target, type, textLabel, { flash = true, yOffset = -18 } = {}) {
        if (!this.scene?.sys?.isActive?.() || !target?.active) return;
        const meta = getStatusVfxMeta(type);
        if (flash) {
            this._flashSprite(target, meta.tint, 160);
        }
        if (textLabel) {
            this._spawnLabel(target, textLabel, meta.color, {
                fontSize: "15px",
                yOffset,
                duration: 900,
                rise: 32
            });
        }
    }

    playStatusExpired(target, type, mode = "expired") {
        if (!this.scene?.sys?.isActive?.() || !target?.active) return;
        this.ensureStatusTextures();
        const meta = getStatusVfxMeta(type);
        const b = this._getSpriteBounds(target);

        const puff = this._trackObj(this.scene.add.graphics({ x: b.x, y: b.y }));
        puff.setDepth(16);
        puff.lineStyle(2, meta.tint, 0.65);
        puff.strokeCircle(0, 0, Math.max(18, b.w * 0.35));
        this._trackTween({
            targets: puff,
            scaleX: getSetting("reduceFlashing") ? 1.08 : 1.45,
            scaleY: getSetting("reduceFlashing") ? 1.08 : 1.45,
            alpha: 0,
            duration: 380,
            ease: "Sine.easeOut",
            onComplete: () => this._destroyObj(puff)
        });

        const msg = mode === "cleansed" ? `${meta.label} CLEANSED` : `${meta.label} faded`;
        this._spawnLabel(target, msg, mode === "cleansed" ? "#8ef0c0" : "#b8c0d0", {
            fontSize: "12px",
            yOffset: -6,
            duration: 780,
            rise: 22
        });
    }

    playReactionBurst(reaction, enemyTarget, heroTarget = null) {
        if (!reaction || !this.scene?.sys?.isActive?.()) return;
        this.ensureStatusTextures();
        const reduceFlashing = Boolean(getSetting("reduceFlashing"));
        const colorHex = reaction.color || "#ffd27a";
        const tint = hexToInt(colorHex);

        if (enemyTarget?.active) {
            const b = this._getSpriteBounds(enemyTarget);

            // Expanding reaction ring
            const ring = this._trackObj(this.scene.add.graphics({ x: b.x, y: b.y }));
            ring.setDepth(19);
            ring.lineStyle(3.5, tint, 0.9);
            ring.strokeCircle(0, 0, Math.max(20, b.w * 0.35));
            this._trackTween({
                targets: ring,
                scaleX: reduceFlashing ? 1.25 : 2.1,
                scaleY: reduceFlashing ? 1.25 : 2.1,
                alpha: 0,
                duration: 480,
                ease: "Cubic.easeOut",
                onComplete: () => this._destroyObj(ring)
            });

            if (!reduceFlashing) {
                let tex = "vfx_dot";
                let cfg = null;
                if (reaction.id === "wildfire") {
                    tex = this.scene.textures?.exists("particles2") ? "particles2" : "vfx_dot";
                    cfg = tex === "particles2"
                        ? {
                            anim: "fire_particle",
                            tint: 0xffaa33,
                            lifespan: { min: 380, max: 680 },
                            speed: { min: 60, max: 165 },
                            scale: { start: 2.6, end: 0.4 },
                            alpha: { start: 1, end: 0 },
                            emitting: false,
                            blendMode: "ADD"
                        }
                        : {
                            tint,
                            lifespan: { min: 380, max: 680 },
                            speed: { min: 60, max: 165 },
                            scale: { start: 1.7, end: 0.2 },
                            alpha: { start: 1, end: 0 },
                            emitting: false,
                            blendMode: "ADD"
                        };
                } else if (reaction.id === "sandstorm") {
                    tex = "vfx_diamond";
                    cfg = {
                        tint,
                        lifespan: { min: 360, max: 640 },
                        speedX: { min: 90, max: 220 },
                        speedY: { min: -55, max: 55 },
                        angle: { min: -25, max: 25 },
                        scale: { start: 1.4, end: 0.3 },
                        alpha: { start: 0.95, end: 0 },
                        emitting: false
                    };
                } else if (reaction.id === "mire") {
                    tex = "vfx_drop";
                    cfg = {
                        tint,
                        lifespan: { min: 420, max: 720 },
                        speedX: { min: -85, max: 85 },
                        speedY: { min: -40, max: 100 },
                        gravityY: 220,
                        scale: { start: 1.5, end: 0.4 },
                        alpha: { start: 0.95, end: 0 },
                        emitting: false
                    };
                } else {
                    // steam
                    tex = "vfx_wisp";
                    cfg = {
                        tint,
                        lifespan: { min: 480, max: 840 },
                        speedX: { min: -75, max: 75 },
                        speedY: { min: -115, max: -25 },
                        scale: { start: 1.4, end: 2.2 },
                        alpha: { start: 0.85, end: 0 },
                        emitting: false
                    };
                }

                const emitter = this._trackObj(this.scene.add.particles(b.x, b.y, tex, cfg));
                emitter.setDepth(20);
                emitter.explode(reaction.id === "wildfire" ? 24 : 20);
                this._schedule(920, () => this._destroyObj(emitter));
                this._flashSprite(enemyTarget, tint, 200);
            }

            this._spawnLabel(enemyTarget, `${reaction.label || reaction.id.toUpperCase()}!`, colorHex, {
                fontSize: "20px",
                yOffset: -28,
                duration: 1200,
                rise: 38
            });
        }

        if (reaction.id === "steam" && heroTarget?.active && !reduceFlashing) {
            const hb = this._getSpriteBounds(heroTarget);
            const em = this._trackObj(this.scene.add.particles(hb.x, hb.y, "vfx_wisp", {
                tint: 0xa8d8ff,
                lifespan: { min: 380, max: 620 },
                speedY: { min: -60, max: -20 },
                speedX: { min: -35, max: 35 },
                scale: { start: 0.9, end: 1.5 },
                alpha: { start: 0.7, end: 0 },
                emitting: false
            }));
            em.setDepth(18);
            em.explode(10);
            this._schedule(700, () => this._destroyObj(em));
        }
    }

    update() {
        if (this.burnEmitter?.active && this.burnTarget?.active) {
            this.burnEmitter.setPosition(this.burnTarget.x, this.burnTarget.y + 15);
        }
        if (this.poisonEmitter?.active && this.poisonTarget?.active) {
            this.poisonEmitter.setPosition(this.poisonTarget.x, this.poisonTarget.y + 15);
        }
        for (const [key, entry] of [...this.activeEffects.entries()]) {
            if (!entry.target || !entry.target.active) {
                this._stopEffectEntry(key, entry, true);
                continue;
            }
            const x = entry.target.x;
            const y = entry.target.y;
            if (entry.emitter?.active) {
                entry.emitter.setPosition(x, y + (entry.anchorOffsetY ?? 0));
            }
            if (entry.ring?.active) {
                const ry = entry.ringOffsetY !== undefined ? entry.ringOffsetY : (entry.anchorOffsetY ?? 0);
                entry.ring.setPosition(x, y + ry);
            }
        }
    }

    clearSide(side, immediate = true) {
        for (const [key, entry] of [...this.activeEffects.entries()]) {
            if (entry.side === side) {
                this._stopEffectEntry(key, entry, immediate);
            }
        }
    }

    destroyAll() {
        this.stopBurn(true);
        this.stopPoison(true);
        for (const [key, entry] of [...this.activeEffects.entries()]) {
            this._stopEffectEntry(key, entry, true);
        }
        this.activeEffects.clear();

        for (const timer of this.activeTimers) {
            timer?.remove?.(false);
        }
        this.activeTimers.clear();

        for (const tw of this.activeTweens) {
            tw?.stop?.();
        }
        this.activeTweens.clear();

        for (const obj of [...this.transientObjects]) {
            this._destroyObj(obj);
        }
        this.transientObjects.clear();

        if (this.ambientParticles?.active) {
            this.ambientParticles.destroy();
        }
        this.ambientParticles = null;
    }

    burnfx(x, y) {
        const emitter = this._trackObj(this.scene.add.particles(x, y, 'particles2', {
            anim: 'fire_particle',
            lifespan: { min: 450, max: 750 },
            speedX: { min: -40, max: 40 },
            speedY: { min: -75, max: -20 },
            scale: { start: 2.2, end: 0.6 },
            alpha: { start: 1, end: 0 },
            emitting: false,
            blendMode: 'ADD'
        }));
        emitter.setDepth(15);
        emitter.explode(16);
        this._schedule(850, () => this._destroyObj(emitter));
    }

    firefx(x, y) {
        return this.burnfx(x, y);
    }

    poisonfx(x, y) {
        const emitter = this._trackObj(this.scene.add.particles(x, y, 'particles2', {
            anim: 'poison',
            lifespan: { min: 450, max: 750 },
            speedX: { min: -40, max: 40 },
            speedY: { min: -75, max: -20 },
            scale: { start: 2.2, end: 0.6 },
            alpha: { start: 1, end: 0 },
            emitting: false,
            blendMode: 'ADD'
        }));
        emitter.setDepth(15);
        emitter.explode(16);
        this._schedule(850, () => this._destroyObj(emitter));
    }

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

        const emitter = this._trackObj(this.scene.add.particles(x, y, cfg.key, cfg.opts));
        emitter.setDepth(14);
        emitter.explode(count);
        this._schedule(750, () => this._destroyObj(emitter));
    }
}
