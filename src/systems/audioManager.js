import { getSetting } from "../ui/settings.js";

const FADE_DURATION_MS = 400;
const SFX_DEBOUNCE_MS = 60;
const PAUSE_DUCK_FACTOR = 0.35;

function clamp01(val, fallback) {
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(1, num));
}

class AudioManager {
    constructor() {
        this.soundManager = null;
        this.currentMusic = null;
        this.currentKey = null;
        this.currentFadeGain = 1;
        this.currentFade = null; // { from, to, startTime, duration }
        this.fadingOut = []; // Array<{ sound, fromGain, startTime, duration }>
        this.rafId = null;

        this.isDucked = false;
        this.pendingMusicKey = null;
        this.pendingScene = null;
        this.unlockBoundTo = null;

        this.lastSfxPlayedAt = new Map();
        this.activeSfx = new Set();

        this._onUnlocked = () => {
            const key = this.pendingMusicKey;
            const scene = this.pendingScene;
            this.pendingMusicKey = null;
            this.pendingScene = null;
            this.unlockBoundTo = null;
            if (key && scene) {
                this.playMusic(scene, key);
            }
        };
    }

    _getMusicVolume() {
        const base = clamp01(getSetting("musicVolume"), 0.7);
        return this.isDucked ? base * PAUSE_DUCK_FACTOR : base;
    }

    _getSfxVolume() {
        return clamp01(getSetting("sfxVolume"), 0.8);
    }

    _bindSoundManager(scene) {
        const sound = scene?.sound || this.soundManager;
        if (sound) {
            this.soundManager = sound;
        }
        return sound;
    }

    _ensureUnlockListener(sound) {
        if (!sound || this.unlockBoundTo === sound) return;
        this.unlockBoundTo = sound;
        sound.once("unlocked", this._onUnlocked);
    }

    _applyCurrentMusicVolume() {
        if (!this.currentMusic) return;
        const vol = this._getMusicVolume() * this.currentFadeGain;
        try {
            this.currentMusic.setVolume?.(vol);
        } catch {
            // Ignore audio errors on destroyed sound objects
        }
    }

    _stopFadeLoopIfIdle() {
        if (!this.currentFade && this.fadingOut.length === 0 && this.rafId !== null) {
            if (typeof cancelAnimationFrame === "function") {
                cancelAnimationFrame(this.rafId);
            }
            this.rafId = null;
        }
    }

    _startFadeLoop() {
        if (this.rafId !== null) return;
        const tick = () => {
            this.rafId = null;
            const now = typeof performance !== "undefined" ? performance.now() : Date.now();
            const targetVol = this._getMusicVolume();

            if (this.currentFade && this.currentMusic) {
                const elapsed = now - this.currentFade.startTime;
                const t = this.currentFade.duration > 0
                    ? Math.min(1, Math.max(0, elapsed / this.currentFade.duration))
                    : 1;
                this.currentFadeGain = this.currentFade.from + (this.currentFade.to - this.currentFade.from) * t;
                try {
                    this.currentMusic.setVolume?.(targetVol * this.currentFadeGain);
                } catch {
                    // Ignore
                }
                if (t >= 1) {
                    this.currentFade = null;
                }
            }

            if (this.fadingOut.length > 0) {
                const remaining = [];
                for (const item of this.fadingOut) {
                    const elapsed = now - item.startTime;
                    const t = item.duration > 0
                        ? Math.min(1, Math.max(0, elapsed / item.duration))
                        : 1;
                    const gain = item.fromGain * (1 - t);
                    if (t >= 1) {
                        this._disposeSound(item.sound);
                    } else {
                        try {
                            item.sound.setVolume?.(targetVol * gain);
                        } catch {
                            // Ignore
                        }
                        remaining.push(item);
                    }
                }
                this.fadingOut = remaining;
            }

            if (this.currentFade || this.fadingOut.length > 0) {
                if (typeof requestAnimationFrame === "function") {
                    this.rafId = requestAnimationFrame(tick);
                }
            }
        };

        if (typeof requestAnimationFrame === "function") {
            this.rafId = requestAnimationFrame(tick);
        } else {
            // Non-browser fallback: snap immediately
            if (this.currentFade) {
                this.currentFadeGain = this.currentFade.to;
                this.currentFade = null;
                this._applyCurrentMusicVolume();
            }
            while (this.fadingOut.length > 0) {
                this._disposeSound(this.fadingOut.pop().sound);
            }
        }
    }

    _disposeSound(sound) {
        if (!sound) return;
        try {
            sound.stop?.();
        } catch {
            // Ignore
        }
        try {
            sound.destroy?.();
        } catch {
            // Ignore
        }
    }

    /**
     * Play looping background music with a ~400ms crossfade between tracks.
     * Asking for the already-playing track will not restart it.
     * @param {Phaser.Scene} scene
     * @param {string} key
     */
    playMusic(scene, key) {
        if (!key) return;
        const sound = this._bindSoundManager(scene);
        if (!sound) return;

        const cache = scene?.cache || sound.game?.cache;
        if (!cache?.audio?.exists?.(key)) return;

        if (sound.locked) {
            this.pendingMusicKey = key;
            this.pendingScene = scene;
            this._ensureUnlockListener(sound);
            return;
        }

        if (this.currentKey === key && this.currentMusic) {
            if (this.currentMusic.isPlaying) {
                this._applyCurrentMusicVolume();
                return;
            }
            if (this.currentMusic.isPaused) {
                try {
                    this.currentMusic.resume();
                    this._applyCurrentMusicVolume();
                    return;
                } catch {
                    // Fall through to recreate if resume fails
                }
            }
        }

        const now = typeof performance !== "undefined" ? performance.now() : Date.now();

        if (this.currentMusic) {
            this.fadingOut.push({
                sound: this.currentMusic,
                fromGain: this.currentFadeGain,
                startTime: now,
                duration: FADE_DURATION_MS
            });
            this.currentMusic = null;
            this.currentKey = null;
            this.currentFade = null;
        }

        try {
            const track = sound.add(key, {
                loop: true,
                volume: 0
            });
            if (!track) return;
            this.currentMusic = track;
            this.currentKey = key;
            this.currentFadeGain = 0;
            this.currentFade = {
                from: 0,
                to: 1,
                startTime: now,
                duration: FADE_DURATION_MS
            };
            track.play();
            this._startFadeLoop();
        } catch {
            this.currentMusic = null;
            this.currentKey = null;
            this.currentFade = null;
        }
    }

    /**
     * Stop any active or pending music immediately.
     */
    stopMusic() {
        this.pendingMusicKey = null;
        this.pendingScene = null;
        if (this.unlockBoundTo) {
            this.unlockBoundTo.off?.("unlocked", this._onUnlocked);
            this.unlockBoundTo = null;
        }
        this.currentFade = null;
        this.currentFadeGain = 1;

        if (this.currentMusic) {
            this._disposeSound(this.currentMusic);
            this.currentMusic = null;
        }
        this.currentKey = null;

        while (this.fadingOut.length > 0) {
            this._disposeSound(this.fadingOut.pop().sound);
        }
        this._stopFadeLoopIfIdle();
    }

    /**
     * Play a one-shot sound effect, skipping repeats of the same key within 60ms.
     * Never throws if the key is missing or audio is unavailable.
     * @param {Phaser.Scene} scene
     * @param {string} key
     * @returns {Phaser.Sound.BaseSound|null}
     */
    playSfx(scene, key) {
        if (!key) return null;
        const sound = this._bindSoundManager(scene);
        if (!sound || sound.locked) return null;

        const cache = scene?.cache || sound.game?.cache;
        if (!cache?.audio?.exists?.(key)) return null;

        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        const lastAt = this.lastSfxPlayedAt.get(key);
        if (lastAt !== undefined && now - lastAt < SFX_DEBOUNCE_MS) {
            return null;
        }
        this.lastSfxPlayedAt.set(key, now);

        try {
            const sfx = sound.add(key, {
                loop: false,
                volume: this._getSfxVolume()
            });
            if (!sfx) return null;
            this.activeSfx.add(sfx);
            const cleanup = () => {
                this.activeSfx.delete(sfx);
                const dispose = () => {
                    try {
                        sfx.destroy?.();
                    } catch {
                        // Ignore
                    }
                };
                if (typeof queueMicrotask === "function") {
                    queueMicrotask(dispose);
                } else {
                    setTimeout(dispose, 0);
                }
            };
            sfx.once("complete", cleanup);
            sfx.once("stop", cleanup);
            sfx.play();
            return sfx;
        } catch {
            return null;
        }
    }

    /**
     * Duck music to 35% of user volume (e.g. while paused) or restore it.
     * @param {boolean} ducked
     */
    setDucked(ducked) {
        this.isDucked = Boolean(ducked);
        this.refreshVolumes();
    }

    /**
     * Re-read musicVolume and sfxVolume from settings and apply immediately.
     */
    refreshVolumes() {
        this._applyCurrentMusicVolume();
        const targetVol = this._getMusicVolume();
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        for (const item of this.fadingOut) {
            const elapsed = now - item.startTime;
            const t = item.duration > 0 ? Math.min(1, Math.max(0, elapsed / item.duration)) : 1;
            const gain = item.fromGain * (1 - t);
            try {
                item.sound.setVolume?.(targetVol * gain);
            } catch {
                // Ignore
            }
        }
        const sfxVol = this._getSfxVolume();
        for (const sfx of this.activeSfx) {
            try {
                sfx.setVolume?.(sfxVol);
            } catch {
                // Ignore
            }
        }
    }
}

export const audioManager = new AudioManager();
export default audioManager;
