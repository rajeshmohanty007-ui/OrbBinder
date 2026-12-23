import Phaser from "phaser";
import { gameState } from "../data/gameState.js";
import { colors, hexToInt, makeText, refreshCleanTexts } from "../ui/theme.js";
import { makePanel, makeButton } from "../ui/uiKit.js";
import { getSetting } from "../ui/settings.js";
import { isTouch } from "../utils/device.js";
import audioManager from "./audioManager.js";

const DIM_COLOR = 0x050811;
const DIM_ALPHA = 0.62;

export default class Tutorial {
    constructor(uiScene) {
        this.scene = uiScene;
        this.active = true;
        this.destroyed = false;

        this.step = null;
        this.suppressTimer = false;
        this.inActionAnimation = false;
        this.timerIntroduced = false;
        this.f2RerollRigged = false;
        this.f4SelectionMade = false;

        this.seenTooltips = {
            lastStance: false,
            healCore: false,
            special: false,
            dormant: false,
            legacy: false
        };

        this.pendingTimers = new Set();
        this.activeTweens = new Set();

        this.dimRects = [];
        this.pauseProxyZone = null;
        this.targetProxyZone = null;
        this.outlineGfx = null;
        this.promptContainer = null;
        this.skipBtn = null;

        this.buildSkipButton();
        this.registerListeners();
    }

    isActive() {
        return Boolean(this.active && !this.destroyed && this.scene?.sys?.isActive?.());
    }

    isForced() {
        return Boolean(this.isActive() && this.step?.forced);
    }

    isInputBlocked() {
        return this.isForced();
    }

    shouldSuppressTimer() {
        if (!this.isActive()) return false;
        return Boolean(this.suppressTimer || this.step?.suppressTimer || this.step?.forced);
    }

    registerListeners() {
        const ui = this.scene;
        this.onCoreSelected = () => this.handlePartSelected("core");
        this.onParticleSelected = () => this.handlePartSelected("particle");
        ui.events.on("core_selected", this.onCoreSelected);
        ui.events.on("particle_selected", this.onParticleSelected);
    }

    buildSkipButton() {
        if (!this.isActive() || this.skipBtn) return;
        const ui = this.scene;
        this.skipBtn = makeButton(ui, 0, 0, "Skip Tutorial", {
            w: isTouch ? 124 : 112,
            h: 44,
            variant: "secondary",
            fontSize: isTouch ? "12px" : "11px",
            onClick: () => this.skip()
        });
        this.skipBtn.setDepth(110);
        this.layoutSkipButton();
    }

    layoutSkipButton() {
        if (!this.skipBtn || !this.skipBtn.active || !this.scene?.sys?.isActive?.()) return;
        const L = this.scene.getTopLayout();
        const pauseOffsetX = -Math.round(L.centerW * 0.27);
        const x = L.centerX + pauseOffsetX;
        const y = L.centerY + L.centerH * 0.5 + 24;
        this.skipBtn.setPosition(x, y);
    }

    getEnemyIndex() {
        const gs = this.scene?.scene?.get?.("GameScene");
        return gs?.enemyIndex ?? 0;
    }

    /**
     * Called inside uiScene.onPlayerTurnStart() before beamUI.enable() and timer.restart().
     * Determines turn overrides (no special turn / no dormant element / no fire dormant in Fight 4)
     * and sets suppressTimer before timer.restart() executes.
     */
    prepareTurn() {
        if (!this.isActive()) return;

        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();
        this.step = null;
        this.suppressTimer = false;
        this.inActionAnimation = false;

        const fight = this.getEnemyIndex();
        const turn = gameState.turnInFight;

        if (fight === 0 && turn === 1) {
            // Fight 1 Turn 1: guided sequence, no special turn, no dormant, timer stopped
            gameState.specialTurn = null;
            gameState.dormantElement = null;
            gameState.nextDormantElement = null;
            this.suppressTimer = true;
            this.step = {
                id: "f1_core",
                forced: true,
                suppressTimer: true,
                targetKind: "tile",
                targetRow: "core",
                targetName: "litho",
                text: "Earth beats Water. Tap, then tap again."
            };
        } else if (fight === 1 && turn === 1) {
            // Fight 2 Turn 1: guided sequence, no special turn, no dormant, timer stopped
            gameState.specialTurn = null;
            gameState.dormantElement = null;
            gameState.nextDormantElement = null;
            this.f2RerollRigged = false;
            this.suppressTimer = true;
            this.step = {
                id: "f2_reroll",
                forced: true,
                suppressTimer: true,
                targetKind: "rerollCore",
                text: "No counter? Reroll."
            };
        } else if (fight === 2 && turn >= 1 && turn <= 3) {
            // Fight 3 guided turns (Turns 1-3): no special turn, no dormant element
            gameState.specialTurn = null;
            gameState.dormantElement = null;
            gameState.nextDormantElement = null;

            if (turn === 1) {
                this.step = {
                    id: "f3_t1_free",
                    forced: false,
                    suppressTimer: false,
                    targetKind: null,
                    text: "Wind beats Earth."
                };
            } else if (turn === 2) {
                const canCharge = !gameState.player.charged && (gameState.player.stanceCounter ?? 0) <= 0;
                if (canCharge) {
                    this.suppressTimer = true;
                    this.step = {
                        id: "f3_bars",
                        forced: true,
                        suppressTimer: true,
                        targetKind: "playerBars",
                        text: "Blue shield absorbs hits before your green HP."
                    };
                } else {
                    this.step = {
                        id: "f3_bars_free",
                        forced: false,
                        suppressTimer: false,
                        targetKind: "playerBars",
                        text: "Blue shield absorbs hits before your green HP."
                    };
                }
            } else if (turn === 3) {
                this.step = {
                    id: "f3_wind_hint",
                    forced: false,
                    suppressTimer: false,
                    targetKind: "tilePredicate",
                    targetRow: "core",
                    predicate: (name, meta) => meta?.element === "wind",
                    text: gameState.player.charged
                        ? "Charged! Pick this Wind core."
                        : "Pick this Wind core to strike!"
                };
            }
        } else if (fight === 3 && turn === 1) {
            // Fight 4 Turn 1: Fire must NOT be dormant
            if (gameState.dormantElement === "fire") {
                const nonFire = ["water", "wind", "earth"];
                gameState.dormantElement = nonFire[Math.floor(Math.random() * nonFire.length)];
                if (gameState.nextDormantElement === gameState.dormantElement) {
                    const nextPool = ["fire", "water", "wind", "earth"].filter(e => e !== gameState.dormantElement);
                    gameState.nextDormantElement = nextPool[Math.floor(Math.random() * nextPool.length)];
                }
            }
            this.f4SelectionMade = false;
            this.step = {
                id: "f4_fire_hint",
                forced: false,
                suppressTimer: false,
                targetKind: null,
                text: "What beats Wind?"
            };
        }
    }

    /**
     * Called by PartRender during refreshCore / refreshParticle to rig guided shops only.
     */
    overrideShopRoll(type, picked, isFirstDraw, pool) {
        if (!this.isActive()) return picked;
        const fight = this.getEnemyIndex();
        const turn = gameState.turnInFight;
        const db = this.scene?.beamUI?.data;
        if (!db) return picked;

        const out = Array.isArray(picked) ? [...picked] : [];

        if (fight === 0 && turn === 1 && isFirstDraw) {
            if (type === "core") {
                this.ensureItemInList(out, "litho", pool);
            } else if (type === "particle") {
                this.ensureItemInList(out, "sand", pool);
            }
            return out;
        }

        if (fight === 1 && turn === 1) {
            if (isFirstDraw && type === "core") {
                // Must have NO Water core
                const nonWaterPool = pool.filter(name => db.core?.[name]?.element !== "water" && !out.includes(name));
                for (let i = 0; i < out.length; i++) {
                    if (db.core?.[out[i]]?.element === "water" && nonWaterPool.length > 0) {
                        const idx = Math.floor(Math.random() * nonWaterPool.length);
                        out[i] = nonWaterPool.splice(idx, 1)[0];
                    }
                }
                return out;
            }
            if (isFirstDraw && type === "particle") {
                this.ensureItemInList(out, "waves", pool);
                return out;
            }
            if (!isFirstDraw && type === "core" && !this.f2RerollRigged) {
                this.f2RerollRigged = true;
                this.ensureItemInList(out, "flood", pool);
                return out;
            }
        }

        if (fight === 2 && turn === 3 && isFirstDraw && type === "core") {
            const coins = this.scene?.coinCount ?? 0;
            const hasWind = out.some(name => db.core?.[name]?.element === "wind" && (db.core[name].cost ?? 0) <= coins);
            if (!hasWind) {
                const windCandidates = pool.filter(name => db.core?.[name]?.element === "wind");
                const affordableWind = windCandidates.filter(name => (db.core?.[name]?.cost ?? 0) <= coins);
                const chosen = affordableWind[0] || windCandidates.find(n => n === "gale") || windCandidates[0];
                if (chosen) {
                    this.ensureItemInList(out, chosen, pool);
                }
            }
            return out;
        }

        if (fight === 3 && turn === 1 && isFirstDraw && type === "core") {
            const coins = this.scene?.coinCount ?? 0;
            const hasFire = out.some(name => db.core?.[name]?.element === "fire" && (db.core[name].cost ?? 0) <= coins);
            if (!hasFire) {
                const fireCandidates = pool.filter(name => db.core?.[name]?.element === "fire");
                const affordableFire = fireCandidates.filter(name => (db.core?.[name]?.cost ?? 0) <= coins);
                const chosen = affordableFire[0] || fireCandidates.find(n => n === "pyro") || fireCandidates[0];
                if (chosen) {
                    this.ensureItemInList(out, chosen, pool);
                }
            }
            return out;
        }

        return picked;
    }

    ensureItemInList(list, targetName, pool) {
        if (!targetName || list.includes(targetName)) return;
        if (pool && !pool.includes(targetName)) return;
        if (list.length === 0) {
            list.push(targetName);
            return;
        }
        const replaceIdx = Math.floor(Math.random() * list.length);
        list[replaceIdx] = targetName;
    }

    /**
     * Called once the turn's shop, enemy UI, and HUD are laid out and ready for player input.
     */
    onTurnStart() {
        if (!this.isActive()) return;
        const fight = this.getEnemyIndex();
        const turn = gameState.turnInFight;
        const beamUI = this.scene.beamUI;

        // Timer introduction at start of Fight 2 Turn 2 OR Fight 3 Turn 1 (if Fight 2 died Turn 1)
        const shouldIntroduceTimer = !this.timerIntroduced && (
            (fight === 1 && turn === 2) ||
            (fight === 2 && turn === 1)
        );

        if (shouldIntroduceTimer) {
            this.timerIntroduced = true;
            const nextStep = this.step; // e.g. f3_t1_free if fight 3 turn 1
            this.step = {
                id: "timer_intro",
                forced: false,
                suppressTimer: false,
                targetKind: "timer",
                text: "15s turn timer. Act before it runs out."
            };
            this.renderCurrentStep();
            this.addDelayedCall(3800, () => {
                if (!this.isActive() || this.inActionAnimation) return;
                if (this.step?.id !== "timer_intro") return;
                if (nextStep) {
                    this.step = nextStep;
                    this.renderCurrentStep();
                    this.scheduleTransientStepEnd();
                } else {
                    this.clearStepAndTryTooltip();
                }
            });
            return;
        }

        // Affordability checks for initial forced steps
        if (this.step?.id === "f1_core") {
            const cost = beamUI?.shop?.getItemCost?.("litho") ?? 6;
            if ((this.scene.coinCount ?? 0) < cost || !this.findTile("core", "litho")) {
                this.dropToFreePlay();
                return;
            }
        } else if (this.step?.id === "f2_reroll") {
            const cost = beamUI?.getEffectiveRerollCost?.() ?? 1;
            if ((this.scene.coinCount ?? 0) < cost) {
                this.dropToFreePlay();
                return;
            }
        }

        if (this.step) {
            this.renderCurrentStep();
            this.scheduleTransientStepEnd();
            return;
        }

        // Free turn (Fight 1 Turn 2+, Fight 2 Turn 3+, Fight 3 Turn 4+, Fight 4 Turn 2+)
        this.tryShowFirstTimeTooltip();
    }

    scheduleTransientStepEnd() {
        if (!this.step) return;

        if (this.step.id === "f3_bars") {
            this.addDelayedCall(3200, () => {
                if (!this.isActive() || this.inActionAnimation) return;
                if (this.step?.id === "f3_bars") {
                    this.advanceToForceCharge();
                }
            });
        } else if (this.step.id === "f3_bars_free" || this.step.id === "f3_t1_free") {
            this.addDelayedCall(3800, () => {
                if (!this.isActive() || this.inActionAnimation) return;
                if (this.step?.id === "f3_bars_free" || this.step?.id === "f3_t1_free") {
                    this.clearStepAndTryTooltip();
                }
            });
        } else if (this.step.id === "f4_fire_hint") {
            this.addDelayedCall(5000, () => {
                if (!this.isActive() || this.inActionAnimation || this.f4SelectionMade) return;
                if (this.step?.id !== "f4_fire_hint") return;
                const fireTile = this.findTileByPredicate("core", (_name, meta) => meta?.element === "fire");
                if (fireTile) {
                    this.step.targetKind = "tilePredicate";
                    this.step.targetRow = "core";
                    this.step.predicate = (_name, meta) => meta?.element === "fire";
                    this.renderCurrentStep();
                }
            });
        }
    }

    advanceToForceCharge() {
        if (!this.isActive()) return;
        const canCharge = !gameState.player.charged && (gameState.player.stanceCounter ?? 0) <= 0;
        if (!canCharge) {
            this.dropToFreePlay();
            return;
        }
        this.suppressTimer = true;
        this.step = {
            id: "f3_charge",
            forced: true,
            suppressTimer: true,
            targetKind: "charge",
            text: "Skip now, hit harder next turn."
        };
        this.renderCurrentStep();
    }

    dropToFreePlay() {
        this.step = null;
        this.suppressTimer = false;
        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();

        const beamUI = this.scene?.beamUI;
        if (beamUI && !this.inActionAnimation && !beamUI.beamAnimationRunning && beamUI.menuEnabled !== false) {
            if (!beamUI.timer?.running) {
                beamUI.timer?.restart?.();
            }
        }
        this.tryShowFirstTimeTooltip();
    }

    clearStepAndTryTooltip() {
        if (!this.isActive()) return;
        this.step = null;
        this.suppressTimer = false;
        this.clearTweens();
        this.clearStepVisuals();
        this.tryShowFirstTimeTooltip();
    }

    tryShowFirstTimeTooltip() {
        if (!this.isActive() || this.inActionAnimation || this.isForced()) return false;
        if (this.step) return false;

        const ui = this.scene;
        const beamUI = ui?.beamUI;
        if (!beamUI || beamUI.beamAnimationRunning || beamUI.menuEnabled === false) return false;

        let nextTooltip = null;

        if (!this.seenTooltips.lastStance && (gameState.player.stanceCounter ?? 0) > 0 && ui.lastStanceBadge?.visible) {
            this.seenTooltips.lastStance = true;
            nextTooltip = {
                id: "tooltip_lastStance",
                forced: false,
                suppressTimer: false,
                targetKind: "lastStanceBadge",
                text: "Last Stance! +50% damage, half damage taken, free rerolls."
            };
        } else if (!this.seenTooltips.healCore && gameState.player.health < (gameState.player.maxHP ?? 100) * 0.5) {
            const healTile = this.findTileByPredicate("core", (_n, meta) =>
                Array.isArray(meta?.effect) && meta.effect.some(e => e.type === "heal")
            );
            if (healTile) {
                this.seenTooltips.healCore = true;
                nextTooltip = {
                    id: "tooltip_healCore",
                    forced: false,
                    suppressTimer: false,
                    targetKind: "tilePredicate",
                    targetRow: "core",
                    predicate: (_n, meta) => Array.isArray(meta?.effect) && meta.effect.some(e => e.type === "heal"),
                    text: "Low HP! Healing cores restore your health."
                };
            }
        } else if (!this.seenTooltips.special && gameState.specialTurn && ui.specialBanner?.visible) {
            this.seenTooltips.special = true;
            const isSurge = gameState.specialTurn.type === "surge";
            nextTooltip = {
                id: "tooltip_special",
                forced: false,
                suppressTimer: false,
                targetKind: "specialBanner",
                text: isSurge
                    ? "Surge doubles this element's damage this turn!"
                    : "Ward halves this element's damage this turn!"
            };
        } else if (!this.seenTooltips.dormant && gameState.dormantElement && ui.dormantBadge?.visible) {
            this.seenTooltips.dormant = true;
            nextTooltip = {
                id: "tooltip_dormant",
                forced: false,
                suppressTimer: false,
                targetKind: "dormantBadge",
                text: "Excluded from first shop, can still reroll."
            };
        } else if (!this.seenTooltips.legacy && (beamUI.legacyIconsContainer?.list?.length ?? 0) > 0) {
            this.seenTooltips.legacy = true;
            nextTooltip = {
                id: "tooltip_legacy",
                forced: false,
                suppressTimer: false,
                targetKind: "legacy",
                text: "Legacy boosts matching beams and weakens opposing elements."
            };
        }

        if (!nextTooltip) return false;

        this.step = nextTooltip;
        this.renderCurrentStep();
        const tipId = nextTooltip.id;
        this.addDelayedCall(4500, () => {
            if (!this.isActive() || this.inActionAnimation) return;
            if (this.step?.id === tipId) {
                this.clearStepAndTryTooltip();
            }
        });
        return true;
    }

    /**
     * Input gate for forced steps.
     */
    canInteract(kind, payload = {}) {
        if (!this.isActive() || !this.isForced()) return true;
        const s = this.step;
        if (!s) return true;

        if (s.targetKind === "tile") {
            return kind === "tile" && payload.type === s.targetRow && payload.name === s.targetName;
        }
        if (s.targetKind === "rerollCore") {
            return kind === "reroll" && payload.row === "core";
        }
        if (s.targetKind === "fire") {
            return kind === "fire";
        }
        if (s.targetKind === "charge") {
            return kind === "charge";
        }
        if (s.targetKind === "playerBars") {
            return false;
        }
        return false;
    }

    canHoverTile(name) {
        if (!this.isActive() || !this.isForced()) return true;
        const s = this.step;
        if (s?.targetKind === "tile") {
            return s.targetName === name;
        }
        return false;
    }

    onTilePreviewed(type, _name, _el) {
        if (!this.isActive()) return;
        if (this.step?.id === "f4_fire_hint" && type === "core") {
            this.f4SelectionMade = true;
        }
    }

    handlePartSelected(type) {
        if (!this.isActive() || !this.step) return;
        const beamUI = this.scene.beamUI;
        const stepId = this.step.id;

        if (stepId === "f1_core" && type === "core" && beamUI?.beam?.core === "litho") {
            this.clearTimers();
            const sandTile = this.findTile("particle", "sand");
            if (sandTile) {
                this.suppressTimer = true;
                this.step = {
                    id: "f1_particle",
                    forced: false,
                    suppressTimer: true,
                    targetKind: "tile",
                    targetRow: "particle",
                    targetName: "sand",
                    text: "Add a particle for extra power."
                };
                this.renderCurrentStep();
            } else {
                this.advanceToForceFire("f1_fire");
            }
            return;
        }

        if (stepId === "f1_particle" && type === "particle") {
            this.clearTimers();
            this.advanceToForceFire("f1_fire");
            return;
        }

        if (stepId === "f2_flood" && type === "core" && beamUI?.beam?.core === "flood") {
            this.clearTimers();
            const wavesCost = beamUI?.shop?.getItemCost?.("waves") ?? 1;
            if ((this.scene.coinCount ?? 0) < wavesCost || !this.findTile("particle", "waves")) {
                this.dropToFreePlay();
                return;
            }
            this.suppressTimer = true;
            this.step = {
                id: "f2_waves",
                forced: true,
                suppressTimer: true,
                targetKind: "tile",
                targetRow: "particle",
                targetName: "waves",
                text: "Matching elements hit harder."
            };
            this.renderCurrentStep();
            return;
        }

        if (stepId === "f2_waves" && type === "particle" && beamUI?.beam?.particle === "waves") {
            this.clearTimers();
            this.advanceToForceFire("f2_fire");
            return;
        }

        if (stepId === "f3_wind_hint" && type === "core") {
            this.clearStepAndTryTooltip();
            return;
        }

        if (stepId === "f4_fire_hint" && type === "core") {
            this.f4SelectionMade = true;
            this.clearStepAndTryTooltip();
            return;
        }

        if (stepId === "tooltip_healCore" && type === "core") {
            this.clearStepAndTryTooltip();
        }
    }

    advanceToForceFire(id) {
        if (!this.isActive()) return;
        const beamUI = this.scene.beamUI;
        if (!beamUI?.beam?.core) {
            this.dropToFreePlay();
            return;
        }
        this.suppressTimer = true;
        this.step = {
            id,
            forced: true,
            suppressTimer: true,
            targetKind: "fire",
            text: "Tap FIRE to launch your beam."
        };
        this.renderCurrentStep();
    }

    onReroll(row) {
        if (!this.isActive() || !this.step) return;

        if (this.step.id === "f2_reroll" && row === "core") {
            this.clearTimers();
            const beamUI = this.scene.beamUI;
            const floodCost = beamUI?.shop?.getItemCost?.("flood") ?? 6;
            if ((this.scene.coinCount ?? 0) < floodCost || !this.findTile("core", "flood")) {
                this.dropToFreePlay();
                return;
            }
            this.suppressTimer = true;
            this.step = {
                id: "f2_flood",
                forced: true,
                suppressTimer: true,
                targetKind: "tile",
                targetRow: "core",
                targetName: "flood",
                text: "Water beats Fire."
            };
            this.renderCurrentStep();
        }
    }

    onShopRefreshed(type) {
        if (!this.isActive()) return;
        if (this.step?.id === "f1_particle" && type === "particle") {
            if (!this.findTile("particle", "sand")) {
                this.step.targetKind = null;
                this.renderCurrentStep();
            } else {
                this.renderCurrentStep();
            }
        } else if (this.step?.id === "f3_wind_hint" && type === "core") {
            const windTile = this.findTileByPredicate("core", (_n, meta) => meta?.element === "wind");
            if (!windTile) {
                this.clearStepAndTryTooltip();
            } else {
                this.renderCurrentStep();
            }
        } else if (this.step?.id === "f4_fire_hint" && type === "core") {
            this.f4SelectionMade = true;
            this.clearStepAndTryTooltip();
        } else if (!this.step && type === "core" && !this.inActionAnimation) {
            this.tryShowFirstTimeTooltip();
        }
    }

    onPartRefunded(type) {
        if (!this.isActive()) return;
        const beamUI = this.scene.beamUI;
        if (this.step?.id === "f1_particle" && type === "core" && !beamUI?.beam?.core) {
            const cost = beamUI?.shop?.getItemCost?.("litho") ?? 6;
            if ((this.scene.coinCount ?? 0) >= cost && this.findTile("core", "litho")) {
                this.suppressTimer = true;
                this.step = {
                    id: "f1_core",
                    forced: true,
                    suppressTimer: true,
                    targetKind: "tile",
                    targetRow: "core",
                    targetName: "litho",
                    text: "Earth beats Water. Tap, then tap again."
                };
                this.renderCurrentStep();
            } else {
                this.dropToFreePlay();
            }
        }
    }

    /**
     * Called when FIRE, CHARGE, or timer expiry starts attack/damage animations.
     */
    onActionStart() {
        if (!this.isActive()) return;
        this.inActionAnimation = true;
        this.step = null;
        this.suppressTimer = false;
        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();
    }

    onCombatEnd() {
        if (!this.isActive()) return;
        this.inActionAnimation = false;
        this.step = null;
        this.suppressTimer = false;
        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();
    }

    onResume() {
        if (!this.isActive()) return;
        if (this.shouldSuppressTimer()) {
            this.scene?.beamUI?.timer?.hide?.();
        }
        this.relayout();
    }

    skip() {
        if (!this.active || this.destroyed) return;
        this.active = false;
        this.step = null;
        this.suppressTimer = false;
        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();

        if (this.skipBtn) {
            this.skipBtn.destroy(true);
            this.skipBtn = null;
        }

        const ui = this.scene;
        if (!ui?.sys?.isActive?.()) return;
        ui.relayoutTopBar?.();

        const beamUI = ui.beamUI;
        if (beamUI) {
            const muted = Boolean(beamUI.beamAnimationRunning || beamUI.menuEnabled === false);
            beamUI.setMenuOptionsMuted?.(muted);
            if (!this.inActionAnimation && !muted && !ui.isGameEnding && !beamUI.timer?.running) {
                beamUI.timer?.restart?.();
            }
        }
    }

    relayout() {
        if (!this.isActive()) return;
        this.layoutSkipButton();
        if (this.step && !this.inActionAnimation) {
            this.renderCurrentStep();
        }
    }

    findTile(row, name) {
        const beamUI = this.scene?.beamUI;
        const container = row === "core" ? beamUI?.coreContainer : beamUI?.particleContainer;
        if (!container?.list) return null;
        return container.list.find(btn => btn?.getData?.("partName") === name) || null;
    }

    findTileByPredicate(row, predicate) {
        const beamUI = this.scene?.beamUI;
        const container = row === "core" ? beamUI?.coreContainer : beamUI?.particleContainer;
        const dbMap = row === "core" ? beamUI?.data?.core : beamUI?.data?.particle;
        if (!container?.list || !dbMap) return null;
        for (const btn of container.list) {
            const name = btn?.getData?.("partName");
            if (name && predicate(name, dbMap[name])) {
                return btn;
            }
        }
        return null;
    }

    getTargetRect(step) {
        if (!step || !step.targetKind) return null;
        const ui = this.scene;
        const beamUI = ui?.beamUI;
        if (!beamUI) return null;
        const L = beamUI.getStripLayout();

        switch (step.targetKind) {
            case "tile": {
                const container = step.targetRow === "core" ? beamUI.coreContainer : beamUI.particleContainer;
                const btn = this.findTile(step.targetRow, step.targetName);
                if (!container || !btn) return null;
                return {
                    x: container.x + btn.x,
                    y: container.y + btn.y,
                    w: btn.btnW || L.tileSize,
                    h: btn.btnH || L.tileSize
                };
            }
            case "tilePredicate": {
                const container = step.targetRow === "core" ? beamUI.coreContainer : beamUI.particleContainer;
                const btn = this.findTileByPredicate(step.targetRow, step.predicate);
                if (!container || !btn) return null;
                return {
                    x: container.x + btn.x,
                    y: container.y + btn.y,
                    w: btn.btnW || L.tileSize,
                    h: btn.btnH || L.tileSize
                };
            }
            case "rerollCore": {
                const btn = beamUI.refreshCoreBtn;
                if (!btn) return null;
                return { x: btn.x, y: btn.y, w: btn.btnW || L.rerollW, h: btn.btnH || L.rerollW };
            }
            case "fire": {
                const btn = beamUI.fireBeamBtn;
                if (!btn) return null;
                return { x: btn.x - L.fireW / 2, y: btn.y - L.actionH / 2, w: L.fireW, h: L.actionH };
            }
            case "charge": {
                const btn = beamUI.chargeBtn;
                if (!btn) return null;
                return { x: btn.x - L.chargeW / 2, y: btn.y - L.actionH / 2, w: L.chargeW, h: L.actionH };
            }
            case "playerBars": {
                const hp = ui.hpBar;
                const sp = ui.spBar;
                if (!hp || !sp) return null;
                return {
                    x: hp.x - 4,
                    y: hp.y - 4,
                    w: hp.width + 8,
                    h: (sp.y + sp.height) - hp.y + 8
                };
            }
            case "timer": {
                const t = beamUI.timer;
                if (!t) return null;
                return {
                    x: t.x - 4,
                    y: t.y - 6,
                    w: t.width + 8,
                    h: t.height + 12
                };
            }
            case "dormantBadge": {
                const b = ui.dormantBadge;
                if (!b || !b.visible) return null;
                const w = isTouch ? 216 : 172;
                const h = isTouch ? 24 : 20;
                return { x: b.x - w / 2, y: b.y - h / 2, w, h };
            }
            case "specialBanner": {
                const b = ui.specialBanner;
                if (!b || !b.visible) return null;
                const w = Math.max(80, b.width || 120);
                const h = Math.max(18, b.height || 20);
                return { x: b.x - w / 2, y: b.y, w, h };
            }
            case "lastStanceBadge": {
                const b = ui.lastStanceBadge;
                if (!b || !b.visible) return null;
                const w = Math.max(80, b.width || 120);
                const h = Math.max(18, b.height || 20);
                return { x: b.x, y: b.y, w, h };
            }
            case "legacy": {
                return { x: L.legacyX, y: L.legacyY, w: L.legacyW, h: L.legacyH };
            }
            default:
                return null;
        }
    }

    renderCurrentStep() {
        if (!this.isActive() || !this.step || this.inActionAnimation) return;
        this.clearTweens();
        this.clearStepVisuals();

        const ui = this.scene;
        const W = ui.scale.width;
        const H = ui.scale.height;
        const rect = this.getTargetRect(this.step);

        if (this.step.forced) {
            this.buildDimCutout(W, H, rect);
            this.buildPauseProxy();
            if (this.step.id === "f3_bars" && rect) {
                this.targetProxyZone = ui.add.zone(
                    rect.x + rect.w / 2,
                    rect.y + rect.h / 2,
                    Math.max(44, rect.w),
                    Math.max(44, rect.h)
                ).setInteractive({ useHandCursor: true }).setDepth(95);
                this.targetProxyZone.on("pointerdown", () => {
                    audioManager.playSfx(ui, "ui_click");
                    this.clearTimers();
                    this.advanceToForceCharge();
                });
            }
        }

        if (rect) {
            this.buildPulsingOutline(rect);
        }

        if (this.step.text) {
            this.buildPromptPanel(W, H, rect, this.step.text);
        }

        refreshCleanTexts(ui);
    }

    buildDimCutout(W, H, rect) {
        const ui = this.scene;
        const pad = 3;
        const cx = rect ? Math.max(0, Math.floor(rect.x - pad)) : 0;
        const cy = rect ? Math.max(0, Math.floor(rect.y - pad)) : 0;
        const cw = rect ? Math.min(W - cx, Math.ceil(rect.w + pad * 2)) : 0;
        const ch = rect ? Math.min(H - cy, Math.ceil(rect.h + pad * 2)) : 0;
        const cr = cx + cw;
        const cb = cy + ch;

        const addBlocker = (x, y, w, h) => {
            if (w <= 0 || h <= 0) return;
            const r = ui.add.rectangle(x, y, w, h, DIM_COLOR, DIM_ALPHA).setOrigin(0, 0);
            r.setDepth(90);
            r.setInteractive();
            r.on("pointerdown", (_p, _lx, _ly, event) => event?.stopPropagation?.());
            r.on("pointerup", (_p, _lx, _ly, event) => event?.stopPropagation?.());
            r.on("pointerover", (_p, _lx, _ly, event) => event?.stopPropagation?.());
            this.dimRects.push(r);
        };

        if (!rect || cw <= 0 || ch <= 0) {
            addBlocker(0, 0, W, H);
            return;
        }

        // Top band
        addBlocker(0, 0, W, cy);
        // Bottom band
        addBlocker(0, cb, W, H - cb);
        // Left band
        addBlocker(0, cy, cx, ch);
        // Right band
        addBlocker(cr, cy, W - cr, ch);
    }

    buildPauseProxy() {
        const ui = this.scene;
        const L = ui.getTopLayout();
        const pauseOffsetX = -Math.round(L.centerW * 0.27);
        const pauseHitSize = isTouch ? 64 : 44;
        const px = L.centerX + pauseOffsetX;
        const py = L.centerY;

        this.pauseProxyZone = ui.add.zone(px, py, pauseHitSize, pauseHitSize)
            .setInteractive({ useHandCursor: true })
            .setDepth(95);
        this.pauseProxyZone.on("pointerdown", (_p, _lx, _ly, event) => {
            event?.stopPropagation?.();
            if (!ui.isGameEnding && ui.sys?.isActive() && !ui.scene.isActive("PauseScene") && !ui.scene.isPaused("uiScene")) {
                audioManager.playSfx(ui, "ui_click");
            }
            ui.openPauseMenu?.();
        });
    }

    buildPulsingOutline(rect) {
        const ui = this.scene;
        const pad = 4;
        const x = rect.x - pad;
        const y = rect.y - pad;
        const w = rect.w + pad * 2;
        const h = rect.h + pad * 2;

        const g = ui.add.graphics().setDepth(105);
        const gold = hexToInt(colors.highlight);
        g.lineStyle(5, gold, 0.32);
        g.strokeRoundedRect(x - 1, y - 1, w + 2, h + 2, 7);
        g.lineStyle(2.5, gold, 1);
        g.strokeRoundedRect(x, y, w, h, 6);
        this.outlineGfx = g;

        if (!getSetting("reduceFlashing") && ui.tweens) {
            const tw = ui.tweens.add({
                targets: g,
                alpha: { from: 1, to: 0.42 },
                duration: 580,
                yoyo: true,
                repeat: -1,
                ease: "Sine.easeInOut"
            });
            this.activeTweens.add(tw);
        }
    }

    buildPromptPanel(W, H, rect, message) {
        const ui = this.scene;
        const L = ui.beamUI?.getStripLayout?.();
        const topL = ui.getTopLayout();
        const stripY = L?.stripY ?? Math.round(H * 0.8);

        const maxPanelW = Math.min(340, W - 24);
        const tmp = makeText(ui, 0, 0, message, "clean", {
            fontSize: isTouch ? "14px" : "13px",
            fontStyle: "bold",
            color: colors.text,
            align: "center",
            wordWrap: { width: maxPanelW - 28 }
        }).setOrigin(0.5);

        const panelW = Math.max(150, Math.min(maxPanelW, Math.ceil(tmp.width + 28)));
        const panelH = Math.max(38, Math.ceil(tmp.height + 18));

        const targetCenterX = rect ? rect.x + rect.w / 2 : W / 2;
        const px = Phaser.Math.Clamp(targetCenterX, panelW / 2 + 12, W - panelW / 2 - 12);

        let py;
        if (rect && rect.y <= H * 0.5) {
            py = Math.max(rect.y + rect.h + panelH / 2 + 12, topL.topClearY + panelH / 2 + 8);
        } else {
            const timerTop = ui.beamUI?.timer ? ui.beamUI.timer.y - 8 : stripY - 12;
            py = timerTop - panelH / 2 - 10;
        }
        py = Phaser.Math.Clamp(py, panelH / 2 + 8, H - panelH / 2 - 8);

        const panel = makePanel(ui, 0, 0, panelW, panelH, { alpha: 0.96 });
        this.promptContainer = ui.add.container(Math.round(px), Math.round(py), [panel, tmp]);
        this.promptContainer.setDepth(108);
    }

    addDelayedCall(ms, fn) {
        if (this.destroyed || !this.scene?.time) return null;
        let handle = null;
        handle = this.scene.time.delayedCall(ms, () => {
            if (handle) this.pendingTimers.delete(handle);
            if (!this.destroyed && this.scene?.sys?.isActive?.()) {
                fn();
            }
        });
        this.pendingTimers.add(handle);
        return handle;
    }

    clearTimers() {
        for (const t of this.pendingTimers) {
            t?.remove?.(false);
        }
        this.pendingTimers.clear();
    }

    clearTweens() {
        for (const tw of this.activeTweens) {
            tw?.stop?.();
            this.scene?.tweens?.remove?.(tw);
        }
        this.activeTweens.clear();
    }

    clearStepVisuals() {
        for (const r of this.dimRects) {
            r?.destroy?.();
        }
        this.dimRects = [];

        if (this.pauseProxyZone) {
            this.pauseProxyZone.destroy();
            this.pauseProxyZone = null;
        }
        if (this.targetProxyZone) {
            this.targetProxyZone.destroy();
            this.targetProxyZone = null;
        }
        if (this.outlineGfx) {
            this.outlineGfx.destroy();
            this.outlineGfx = null;
        }
        if (this.promptContainer) {
            this.promptContainer.destroy(true);
            this.promptContainer = null;
        }
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.active = false;
        this.step = null;
        this.suppressTimer = false;

        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();

        if (this.skipBtn) {
            this.skipBtn.destroy(true);
            this.skipBtn = null;
        }

        const ui = this.scene;
        if (ui?.events) {
            if (this.onCoreSelected) ui.events.off("core_selected", this.onCoreSelected);
            if (this.onParticleSelected) ui.events.off("particle_selected", this.onParticleSelected);
        }
        this.scene = null;
    }
}
