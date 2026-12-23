import Phaser from "phaser";
import { gameState } from "../data/gameState.js";
import { getNextMove } from "../data/logics/damageCalculator.js";
import { hasClearedLevel, isLessonSeen, markLessonSeen } from "../data/progression.js";
import { colors, hexToInt, makeText, refreshCleanTexts } from "../ui/theme.js";
import { makePanel, makeButton } from "../ui/uiKit.js";
import { getSetting } from "../ui/settings.js";
import { isTouch } from "../utils/device.js";
import audioManager from "./audioManager.js";

const DIM_COLOR = 0x050811;
const DIM_ALPHA = 0.62;

const FIRST_TIME_CARDS = {
    surge: {
        id: "card_surge",
        targetKind: "specialBanner",
        text: "Surge doubles this element's\ndamage for this turn."
    },
    ward_turn: {
        id: "card_ward_turn",
        targetKind: "specialBanner",
        text: "Ward halves this element's\ndamage for this turn."
    },
    dormant: {
        id: "card_dormant",
        targetKind: "dormantBadge",
        text: "Dormant skips the 1st roll.\nRerolls can still draw it."
    },
    last_stance: {
        id: "card_last_stance",
        targetKind: "lastStanceBadge",
        text: "Last Stance! +50% DMG,\nhalf taken, free rerolls."
    },
    enrage: {
        id: "card_enrage",
        targetKind: "enemyBars",
        text: "Enrage started! Enemy hits\n+20% harder each turn."
    },
    legacy: {
        id: "card_legacy",
        targetKind: "legacy",
        text: "Legacy boosts repeat elements,\nbut weakens countered beams."
    }
};

const STATUS_CARDS = {
    burn:    "Burn deals high HP damage\nover 2 turns.",
    poison:  "Poison stacks and refreshes.\nIt cuts healing by 50%.",
    weaken:  "Weaken cuts beam damage.\nCleanse or Steam removes it.",
    exposed: "Exposed: shield absorbs 20%\nless damage for 2 turns.",
    mired:   "Mired: next attack with hits\ndeals 50% damage, then ends.",
    scalded: "Scalded blocks shield gain,\nregen, and leech.",
    regen:   "Regen heals HP each turn.\nIt does not grant Ward.",
    ward:    "Ward softens damage on\nthe next enemy attack."
};

const MOVE_CARDS = {
    barrage: "Barrage hits twice\nfor moderate damage.",
    pierce:  "Pierce ignores your shield\nand hits HP directly.",
    hex:     "Hex deals light damage and\napplies an elemental status.",
    guard:   "Guard restores enemy shield.\nScalded blocks it.",
    heavy:   "Heavy deals huge damage!\nCharge or Mire to blunt it."
};

const VARIANT_CARDS = {
    tank:      "Tank: thick shield and regen.\nUse Sandstorm or Scald.",
    striker:   "Striker: low shield, high ATK.\nCharges before heavy hits.",
    resistant: "Resistant cuts its element\nand the element it beats.",
    leech:     "Leech heals from damage.\nPoison halves; Scald blocks."
};

export default class Tutorial {
    constructor(uiScene, { tutorialId = null, level = null, replayTutorial = false } = {}) {
        this.scene = uiScene;
        this.level = Number.isFinite(Number(level)) ? Number(level) : null;
        this.replayTutorial = Boolean(replayTutorial);
        this.tutorialId = tutorialId || null;

        // Guided lessons run on their level when not yet cleared (or when Replaying).
        // First-time cards run everywhere (until seen once globally).
        this.guidedActive = Boolean(
            this.tutorialId && (this.replayTutorial || !hasClearedLevel(this.level))
        );
        this.active = true;
        this.destroyed = false;

        this.step = null;
        this.inActionAnimation = false;
        this.f2RerollRigged = false;
        this.refundDone = false;
        this.enemyBarsShown = false;
        this.l1ChargeShown = false;
        this.l2MireDone = false;
        this.l2SandstormDone = false;
        this.l3WildfireDone = false;
        this.l3SteamDone = false;
        this.l3HealShown = false;
        this.l3RegenShown = false;
        this.sessionSeen = new Set();

        this.pendingTimers = new Set();
        this.activeTweens = new Set();

        this.dimRects = [];
        this.pauseProxyZone = null;
        this.targetProxyZone = null;
        this.outlineGfx = null;
        this.promptContainer = null;
        this.skipBtn = null;

        if (this.guidedActive) {
            this.buildSkipButton();
        }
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

    hasSeen(id) {
        if (!id) return true;
        if (this.sessionSeen.has(id)) return true;
        if (this.replayTutorial && this.tutorialId && id.startsWith(`${this.tutorialId}_`)) {
            return false;
        }
        return isLessonSeen(id);
    }

    markSeen(id) {
        if (!id) return;
        this.sessionSeen.add(id);
        markLessonSeen(id);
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
     * Called inside uiScene.onPlayerTurnStart() before beamUI.enable().
     * Determines guided step for this turn and suppresses random special/dormancy on guided turns.
     */
    prepareTurn() {
        if (!this.isActive()) return;
        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();
        this.step = null;
        this.inActionAnimation = false;

        if (!this.guidedActive) return;

        const fight = this.getEnemyIndex();
        const turn = gameState.turnInFight;
        const enemy = gameState.enemy;
        const nextMove = getNextMove(enemy);

        if (this.tutorialId === "l1") {
            if (fight === 0 && turn === 1 && !this.hasSeen("l1_f1_coins")) {
                this.step = {
                    id: "l1_f1_coins",
                    info: true,
                    forced: true,
                    targetKind: "coins",
                    text: "Coins pay for beam parts.\nTap Got it to continue.",
                    next: () => ({
                        id: "l1_f1_buy",
                        forced: true,
                        targetKind: "tile",
                        targetRow: "core",
                        targetName: "litho",
                        text: "Hover or hold for details.\nTap Earth core to buy it."
                    })
                };
            } else if (fight === 0 && turn === 2 && !this.enemyBarsShown && !this.hasSeen("l1_f1_enemy_bars")) {
                this.enemyBarsShown = true;
                this.step = {
                    id: "l1_f1_enemy_bars",
                    info: true,
                    forced: true,
                    targetKind: "enemyBars",
                    text: "Blue shield absorbs hits first.\nBreak it to hurt green HP."
                };
            } else if (fight === 1 && turn === 1) {
                this.f2RerollRigged = false;
                if (!this.enemyBarsShown && !this.hasSeen("l1_f1_enemy_bars")) {
                    this.enemyBarsShown = true;
                    this.step = {
                        id: "l1_f1_enemy_bars",
                        info: true,
                        forced: true,
                        targetKind: "enemyBars",
                        text: "Blue shield absorbs hits first.\nBreak it to hurt green HP.",
                        next: () => this._buildL1F2CycleStep()
                    };
                } else if (!this.hasSeen("l1_f2_cycle")) {
                    this.step = this._buildL1F2CycleStep();
                }
            } else if (fight === 2 && turn === 1 && !this.hasSeen("l1_f3_buy_core")) {
                this.step = {
                    id: "l1_f3_buy_core",
                    forced: true,
                    targetKind: "tile",
                    targetRow: "core",
                    targetName: "gale",
                    text: "Wind beats Earth.\nBuy this Wind core."
                };
            } else if (fight === 3 && nextMove === "heavy" && !this.l1ChargeShown && !this.hasSeen("l1_f4_charge")) {
                const canCharge = !gameState.player.charged && (gameState.player.stanceCounter ?? 0) <= 0;
                if (canCharge) {
                    this.l1ChargeShown = true;
                    this.step = {
                        id: "l1_f4_charge",
                        forced: true,
                        targetKind: "charge",
                        text: "Heavy hit incoming!\nTap CHARGE to take less DMG."
                    };
                }
            } else if (fight === 3 && gameState.player.charged && !this.hasSeen("l1_f4_unleash")) {
                this.step = {
                    id: "l1_f4_unleash",
                    forced: false,
                    targetKind: "tilePredicate",
                    targetRow: "core",
                    predicate: (_n, meta) => meta?.element === "fire",
                    text: "Charged beams hit 1.5x harder!\nPick Fire to finish Wind."
                };
            }
            return;
        }

        if (this.tutorialId === "l2") {
            if (fight === 0 && turn === 1 && !this.hasSeen("l2_f1_mire_core")) {
                this.l2MireDone = false;
                this.step = {
                    id: "l2_f1_mire_core",
                    forced: true,
                    targetKind: "tile",
                    targetRow: "core",
                    targetName: "flood",
                    text: "Mix elements for a reaction.\nBuy this Water core."
                };
            } else if (fight === 0 && turn === 2 && enemy?.status?.some(s => s.type === "mired") && !this.hasSeen("l2_f1_mired_status")) {
                this.step = {
                    id: "l2_f1_mired_status",
                    info: true,
                    forced: false,
                    targetKind: "enemyStatus",
                    text: "Charge didn't use up Mired.\nThe heavy hit is halved!"
                };
            } else if (fight === 1 && turn === 1 && !this.hasSeen("l2_f2_ss_core")) {
                this.l2SandstormDone = false;
                this.step = {
                    id: "l2_f2_tank",
                    info: true,
                    forced: true,
                    targetKind: "variantBadge",
                    text: "Tank enemies have thick shields\nand regen shield each turn.",
                    next: () => ({
                        id: "l2_f2_ss_core",
                        forced: true,
                        targetKind: "tile",
                        targetRow: "core",
                        targetName: "gale",
                        text: "Buy Wind core to set up\nSandstorm vs this Tank."
                    })
                };
            }
            return;
        }

        if (this.tutorialId === "l3") {
            if (fight === 0 && turn === 1 && !this.hasSeen("l3_f1_wf_core")) {
                this.l3WildfireDone = false;
                this.step = {
                    id: "l3_f1_wf_core",
                    forced: true,
                    targetKind: "tile",
                    targetRow: "core",
                    targetName: "pyro",
                    text: "Fire beats Wind and Burns.\nBuy this Fire core."
                };
            } else if (fight === 1 && turn === 2 && !this.hasSeen("l3_f2_st_core")) {
                this.l3SteamDone = false;
                this.step = {
                    id: "l3_f2_st_core",
                    forced: true,
                    targetKind: "tile",
                    targetRow: "core",
                    targetName: "flood",
                    text: "Water + Fire makes Steam.\nBuy this Water core."
                };
            } else if (fight === 2 && turn === 2 && !this.l3HealShown && !this.hasSeen("l3_f3_heal")) {
                this.l3HealShown = true;
                this.step = {
                    id: "l3_f3_heal",
                    info: false,
                    forced: false,
                    targetKind: "tilePredicate",
                    targetRow: "core",
                    predicate: (_n, meta) => Array.isArray(meta?.effect) && meta.effect.some(e => e.type === "heal"),
                    text: "Healing restores HP and grants\nWard to cut the next hit."
                };
            } else if (fight === 2 && turn === 3 && !this.l3RegenShown && !this.hasSeen("l3_f3_regen")) {
                this.l3RegenShown = true;
                this.step = {
                    id: "l3_f3_regen",
                    info: false,
                    forced: false,
                    targetKind: "tile",
                    targetRow: "particle",
                    targetName: "leaves",
                    text: "Leaves grants Regen each turn.\nRegen does not grant Ward."
                };
            }
            return;
        }

        if (this.tutorialId === "l4") {
            // Suppress dormancy on Turn 1 of each variant lesson fight so counters are always readable
            if (turn === 1 && fight <= 3) {
                gameState.dormantElement = null;
                gameState.nextDormantElement = null;
                gameState.specialTurn = null;
            }
            // Variant lesson cards are also picked up automatically by tryShowFirstTimeCard()
        }
    }

    _buildL1F2CycleStep() {
        return {
            id: "l1_f2_cycle",
            info: true,
            forced: true,
            targetKind: "elementCycle",
            text: "Fire > Wind > Earth > Water > Fire.\nTap Got it to continue.",
            next: () => ({
                id: "l1_f2_reroll",
                forced: true,
                targetKind: "rerollCore",
                text: "No Water core to beat Fire?\nTap Reroll to refresh cores."
            })
        };
    }

    /**
     * Called by PartRender during refreshCore / refreshParticle to rig guided shops only.
     */
    overrideShopRoll(type, picked, isFirstDraw, pool) {
        if (!this.isActive() || !this.guidedActive) return picked;
        const fight = this.getEnemyIndex();
        const turn = gameState.turnInFight;
        const db = this.scene?.beamUI?.data;
        if (!db) return picked;

        const out = Array.isArray(picked) ? [...picked] : [];

        if (this.tutorialId === "l1") {
            if (fight === 0 && turn === 1 && isFirstDraw && type === "core") {
                this.ensureItemInList(out, "litho", pool);
                return out;
            }
            if (fight === 1 && turn === 1) {
                if (isFirstDraw && type === "core") {
                    const nonWater = pool.filter(name => db.core?.[name]?.element !== "water" && !out.includes(name));
                    for (let i = 0; i < out.length; i++) {
                        if (db.core?.[out[i]]?.element === "water" && nonWater.length > 0) {
                            out[i] = nonWater.splice(0, 1)[0];
                        }
                    }
                    return out;
                }
                if (!isFirstDraw && type === "core" && !this.f2RerollRigged) {
                    this.f2RerollRigged = true;
                    this.ensureItemInList(out, "flood", pool);
                    return out;
                }
            }
            if (fight === 2 && turn === 1 && isFirstDraw) {
                if (type === "core") this.ensureItemInList(out, "gale", pool);
                if (type === "particle") this.ensureItemInList(out, "draft", pool);
                return out;
            }
            if (fight === 3 && gameState.player.charged && isFirstDraw && type === "core") {
                const hasFire = out.some(n => db.core?.[n]?.element === "fire");
                if (!hasFire) this.ensureItemInList(out, "pyro", pool);
                return out;
            }
        }

        if (this.tutorialId === "l2") {
            if (fight === 0 && turn === 1 && isFirstDraw) {
                if (type === "core") this.ensureItemInList(out, "flood", pool);
                if (type === "particle") this.ensureItemInList(out, "sand", pool);
                return out;
            }
            if (fight === 1 && turn === 1 && isFirstDraw) {
                if (type === "core") this.ensureItemInList(out, "gale", pool);
                if (type === "particle") this.ensureItemInList(out, "sand", pool);
                return out;
            }
        }

        if (this.tutorialId === "l3") {
            if (fight === 0 && turn === 1 && isFirstDraw) {
                if (type === "core") this.ensureItemInList(out, "pyro", pool);
                if (type === "particle") this.ensureItemInList(out, "zephyr", pool);
                return out;
            }
            if (fight === 1 && turn === 2 && isFirstDraw) {
                if (type === "core") this.ensureItemInList(out, "flood", pool);
                if (type === "particle") this.ensureItemInList(out, "amber", pool);
                return out;
            }
            if (fight === 2 && turn === 2 && isFirstDraw && type === "core") {
                this.ensureItemInList(out, "flora", pool);
                return out;
            }
            if (fight === 2 && turn === 3 && isFirstDraw && type === "particle") {
                this.ensureItemInList(out, "leaves", pool);
                return out;
            }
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

    onTurnStart() {
        if (!this.isActive()) return;
        const beamUI = this.scene.beamUI;

        // Safety affordability guard for guided tile/reroll steps (prevents soft-locks!)
        if (this.step && this.step.targetKind === "tile" && !this.step.info) {
            const cost = beamUI?.shop?.getItemCost?.(this.step.targetName) ?? 0;
            const existing = beamUI?.beam?.[this.step.targetRow];
            const existingCost = existing ? (beamUI?.shop?.getItemCost?.(existing) ?? 0) : 0;
            if ((this.scene.coinCount ?? 0) + existingCost < cost || !this.findTile(this.step.targetRow, this.step.targetName)) {
                this.dropToFreePlay();
                return;
            }
        }
        if (this.step?.targetKind === "rerollCore") {
            const cost = beamUI?.getEffectiveRerollCost?.() ?? 1;
            if ((this.scene.coinCount ?? 0) < cost) {
                this.dropToFreePlay();
                return;
            }
        }
        if (this.step?.id === "l2_f2_tank" && !this.scene.enemyVariantContainer?.visible) {
            if (typeof this.step.next === "function") {
                this.step = this.step.next();
            } else {
                this.dropToFreePlay();
                return;
            }
        }

        if (this.step) {
            this.renderCurrentStep();
            return;
        }

        this.tryShowFirstTimeCard();
    }

    dropToFreePlay() {
        this.step = null;
        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();
        this.tryShowFirstTimeCard();
    }

    acknowledgeInfoStep() {
        if (!this.isActive() || !this.step) return;
        const current = this.step;
        this.markSeen(current.id);
        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();

        if (typeof current.next === "function") {
            const nextStep = current.next();
            if (nextStep) {
                // Verify target exists for the next step before enforcing it
                this.step = nextStep;
                if (this.step.targetKind === "tile" && !this.findTile(this.step.targetRow, this.step.targetName)) {
                    this.dropToFreePlay();
                    return;
                }
                this.renderCurrentStep();
                return;
            }
        }
        this.step = null;
        this.tryShowFirstTimeCard();
    }

    tryShowFirstTimeCard() {
        if (!this.isActive() || this.inActionAnimation || this.isForced()) return false;
        if (this.step) return false;

        const ui = this.scene;
        const beamUI = ui?.beamUI;
        if (!beamUI || beamUI.beamAnimationRunning || beamUI.menuEnabled === false) return false;

        let card = null;

        // 1. Special turns (Surge / Ward)
        if (gameState.specialTurn && ui.specialBanner?.visible) {
            const def = gameState.specialTurn.type === "surge" ? FIRST_TIME_CARDS.surge : FIRST_TIME_CARDS.ward_turn;
            if (!this.hasSeen(def.id)) card = { ...def, info: true, forced: false };
        }
        // 2. Dormant element
        if (!card && gameState.dormantElement && ui.dormantBadge?.visible && !this.hasSeen(FIRST_TIME_CARDS.dormant.id)) {
            card = { ...FIRST_TIME_CARDS.dormant, info: true, forced: false };
        }
        // 3. Last Stance
        if (!card && (gameState.player.stanceCounter ?? 0) > 0 && ui.lastStanceBadge?.visible && !this.hasSeen(FIRST_TIME_CARDS.last_stance.id)) {
            card = { ...FIRST_TIME_CARDS.last_stance, info: true, forced: false };
        }
        // 4. Enrage started
        const enrageStart = gameState.rules?.enrageStartTurn;
        if (!card && enrageStart !== null && Number.isFinite(Number(enrageStart)) && gameState.turnInFight > Number(enrageStart) && !this.hasSeen(FIRST_TIME_CARDS.enrage.id)) {
            card = { ...FIRST_TIME_CARDS.enrage, info: true, forced: false };
        }
        // 5. Legacy unlocked & first stack gained
        if (!card && gameState.rules?.allowLegacy !== false && (beamUI.legacyIconsContainer?.list?.length ?? 0) > 0 && !this.hasSeen(FIRST_TIME_CARDS.legacy.id)) {
            card = { ...FIRST_TIME_CARDS.legacy, info: true, forced: false };
        }
        // 6. Enemy variant badge (tank / striker / resistant / leech)
        const variant = gameState.enemy?.variant;
        if (!card && variant && VARIANT_CARDS[variant] && ui.enemyVariantContainer?.visible) {
            const vid = `card_variant_${variant}`;
            if (!this.hasSeen(vid)) {
                card = { id: vid, info: true, forced: false, targetKind: "variantBadge", text: VARIANT_CARDS[variant] };
            }
        }
        // 7. First-time enemy move (intent badge)
        const nextMove = getNextMove(gameState.enemy);
        if (!card && nextMove && MOVE_CARDS[nextMove] && ui.enemyIntentBadge?.visible) {
            const mid = `card_move_${nextMove}`;
            if (!this.hasSeen(mid)) {
                card = { id: mid, info: true, forced: false, targetKind: "intent", text: MOVE_CARDS[nextMove] };
            }
        }
        // 8. First-time status on enemy or hero
        if (!card) {
            const enemyStatus = (gameState.enemy?.status || []).find(s => STATUS_CARDS[s.type] && !this.hasSeen(`card_status_${s.type}`));
            if (enemyStatus) {
                card = {
                    id: `card_status_${enemyStatus.type}`,
                    info: true,
                    forced: false,
                    targetKind: "enemyStatus",
                    text: STATUS_CARDS[enemyStatus.type]
                };
            } else {
                const heroStatus = (gameState.player?.status || []).find(s => STATUS_CARDS[s.type] && !this.hasSeen(`card_status_${s.type}`));
                if (heroStatus) {
                    card = {
                        id: `card_status_${heroStatus.type}`,
                        info: true,
                        forced: false,
                        targetKind: "heroStatus",
                        text: STATUS_CARDS[heroStatus.type]
                    };
                }
            }
        }

        if (!card) return false;
        this.step = card;
        this.renderCurrentStep();
        return true;
    }

    canInteract(kind, payload = {}) {
        if (!this.isActive() || !this.isForced()) return true;
        const s = this.step;
        if (!s) return true;
        if (s.info) return false;

        if (s.targetKind === "tile") {
            return kind === "tile" && payload.type === s.targetRow && payload.name === s.targetName;
        }
        if (s.targetKind === "slot") {
            return kind === "refund" && payload.type === s.targetRow;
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

    onTilePreviewed() {
        // Hover/hold is always welcomed; buying advances the buy step.
    }

    handlePartSelected(type) {
        if (!this.isActive() || !this.step) return;
        const beamUI = this.scene.beamUI;
        const id = this.step.id;

        if (id === "l1_f1_buy" && type === "core" && beamUI?.beam?.core === "litho") {
            this.markSeen(id);
            this.step = {
                id: "l1_f1_refund",
                forced: true,
                targetKind: "slot",
                targetRow: "core",
                text: "Tap a slotted part to refund it.\nTry refunding Earth now."
            };
            this.renderCurrentStep();
            return;
        }

        if (id === "l1_f1_rebuy" && type === "core" && beamUI?.beam?.core === "litho") {
            this.markSeen(id);
            this.advanceToForceFire("l1_f1_fire", "Tap FIRE to launch your beam.");
            return;
        }

        if (id === "l1_f2_buy_water" && type === "core" && beamUI?.beam?.core === "flood") {
            this.markSeen(id);
            this.step = {
                id: "l1_f2_intent",
                info: true,
                forced: true,
                targetKind: "intent",
                text: "Check the icon above enemies\nto see their next move.",
                next: () => ({
                    id: "l1_f2_fire",
                    forced: true,
                    targetKind: "fire",
                    text: "Tap FIRE to strike!"
                })
            };
            this.renderCurrentStep();
            return;
        }

        if (id === "l1_f3_buy_core" && type === "core" && beamUI?.beam?.core === "gale") {
            this.markSeen(id);
            const draftTile = this.findTile("particle", "draft");
            if (draftTile) {
                this.step = {
                    id: "l1_f3_particle",
                    forced: true,
                    targetKind: "tile",
                    targetRow: "particle",
                    targetName: "draft",
                    text: "Add a particle for extra DMG.\nMatching elements Resonate."
                };
                this.renderCurrentStep();
            } else {
                this.advanceToForceFire("l1_f3_fire", "Tap FIRE to launch your beam.");
            }
            return;
        }

        if (id === "l1_f3_particle" && type === "particle" && beamUI?.beam?.particle === "draft") {
            this.markSeen(id);
            this.step = {
                id: "l1_f3_resonance",
                info: true,
                forced: true,
                targetKind: "dmgReadout",
                text: "Same element: Resonance 1.45x!\nTap Got it to continue.",
                next: () => ({
                    id: "l1_f3_player_bars",
                    info: true,
                    forced: true,
                    targetKind: "playerBars",
                    text: "Your blue shield softens hits\nbefore your green HP drops.",
                    next: () => ({
                        id: "l1_f3_fire",
                        forced: true,
                        targetKind: "fire",
                        text: "Tap FIRE to launch your beam."
                    })
                })
            };
            this.renderCurrentStep();
            return;
        }

        if (id === "l1_f4_unleash" && type === "core") {
            this.markSeen(id);
            this.dropToFreePlay();
            return;
        }

        // Level 2: Mire + Sandstorm
        if (id === "l2_f1_mire_core" && type === "core" && beamUI?.beam?.core === "flood") {
            this.markSeen(id);
            if (!this.findTile("particle", "sand")) {
                this.dropToFreePlay();
                return;
            }
            this.step = {
                id: "l2_f1_mire_part",
                forced: true,
                targetKind: "tile",
                targetRow: "particle",
                targetName: "sand",
                text: "Add Earth to trigger Mire.\nMire halves the next attack."
            };
            this.renderCurrentStep();
            return;
        }
        if (id === "l2_f1_mire_part" && type === "particle" && beamUI?.beam?.particle === "sand") {
            this.markSeen(id);
            this.advanceToForceFire("l2_f1_mire_fire", "Tap FIRE to trigger Mire!");
            return;
        }
        if (id === "l2_f2_ss_core" && type === "core" && beamUI?.beam?.core === "gale") {
            this.markSeen(id);
            if (!this.findTile("particle", "sand")) {
                this.dropToFreePlay();
                return;
            }
            this.step = {
                id: "l2_f2_ss_part",
                forced: true,
                targetKind: "tile",
                targetRow: "particle",
                targetName: "sand",
                text: "Add Earth for Sandstorm:\n2x shield DMG + Exposed."
            };
            this.renderCurrentStep();
            return;
        }
        if (id === "l2_f2_ss_part" && type === "particle" && beamUI?.beam?.particle === "sand") {
            this.markSeen(id);
            this.advanceToForceFire("l2_f2_ss_fire", "Check the preview, then FIRE!");
            return;
        }

        // Level 3: Wildfire + Steam + Heal/Regen
        if (id === "l3_f1_wf_core" && type === "core" && beamUI?.beam?.core === "pyro") {
            this.markSeen(id);
            if (!this.findTile("particle", "zephyr")) {
                this.dropToFreePlay();
                return;
            }
            this.step = {
                id: "l3_f1_wf_part",
                forced: true,
                targetKind: "tile",
                targetRow: "particle",
                targetName: "zephyr",
                text: "Add Wind for Wildfire.\nIt doubles Burn damage once!"
            };
            this.renderCurrentStep();
            return;
        }
        if (id === "l3_f1_wf_part" && type === "particle" && beamUI?.beam?.particle === "zephyr") {
            this.markSeen(id);
            this.advanceToForceFire("l3_f1_wf_fire", "Tap FIRE to ignite Wildfire!");
            return;
        }
        if (id === "l3_f2_st_core" && type === "core" && beamUI?.beam?.core === "flood") {
            this.markSeen(id);
            if (!this.findTile("particle", "amber")) {
                this.dropToFreePlay();
                return;
            }
            this.step = {
                id: "l3_f2_st_part",
                forced: true,
                targetKind: "tile",
                targetRow: "particle",
                targetName: "amber",
                text: "Steam cleanses your debuffs\nand Scalds the enemy."
            };
            this.renderCurrentStep();
            return;
        }
        if (id === "l3_f2_st_part" && type === "particle" && beamUI?.beam?.particle === "amber") {
            this.markSeen(id);
            this.advanceToForceFire("l3_f2_st_fire", "FIRE! Scalded blocks Tank\nshield regen and Guard.");
            return;
        }
        if (id === "l3_f3_heal" && type === "core") {
            this.markSeen(id);
            this.dropToFreePlay();
            return;
        }
        if (id === "l3_f3_regen" && type === "particle") {
            this.markSeen(id);
            this.dropToFreePlay();
        }
    }

    advanceToForceFire(id, text) {
        if (!this.isActive()) return;
        const beamUI = this.scene.beamUI;
        if (!beamUI?.beam?.core) {
            this.dropToFreePlay();
            return;
        }
        this.step = {
            id,
            forced: true,
            targetKind: "fire",
            text
        };
        this.renderCurrentStep();
    }

    onReroll(row) {
        if (!this.isActive() || !this.step) return;
        if (this.step.id === "l1_f2_reroll" && row === "core") {
            this.markSeen("l1_f2_reroll");
            const beamUI = this.scene.beamUI;
            const cost = beamUI?.shop?.getItemCost?.("flood") ?? 6;
            if ((this.scene.coinCount ?? 0) < cost || !this.findTile("core", "flood")) {
                this.dropToFreePlay();
                return;
            }
            this.step = {
                id: "l1_f2_buy_water",
                forced: true,
                targetKind: "tile",
                targetRow: "core",
                targetName: "flood",
                text: "Water beats Fire for 1.5x DMG.\nTap Water core to buy it."
            };
            this.renderCurrentStep();
        }
    }

    onShopRefreshed(type) {
        if (!this.isActive()) return;
        if (this.step && !this.inActionAnimation) {
            if (this.step.targetKind === "tile" && this.step.targetRow === type && !this.findTile(type, this.step.targetName)) {
                this.dropToFreePlay();
                return;
            }
            this.renderCurrentStep();
        }
    }

    onPartRefunded(type) {
        if (!this.isActive() || !this.step) return;
        const id = this.step.id;

        if (id === "l1_f1_refund" && type === "core") {
            this.markSeen("l1_f1_refund");
            this.refundDone = true;
            this.step = {
                id: "l1_f1_rebuy",
                forced: true,
                targetKind: "tile",
                targetRow: "core",
                targetName: "litho",
                text: "Full refund! Buy Earth again\nto keep building your beam."
            };
            this.renderCurrentStep();
            return;
        }

        // Safely revert fire steps if the player refunds the required part
        const revertMap = {
            l1_f1_fire: ["core", "l1_f1_rebuy", "litho", "Buy Earth core to continue."],
            l1_f2_fire: ["core", "l1_f2_buy_water", "flood", "Buy Water core to continue."],
            l1_f3_particle: ["core", "l1_f3_buy_core", "gale", "Buy Wind core to continue."],
            l1_f3_fire: ["core", "l1_f3_buy_core", "gale", "Buy Wind core to continue."],
            l2_f1_mire_part: ["core", "l2_f1_mire_core", "flood", "Buy Water core for Mire."],
            l2_f1_mire_fire: ["core", "l2_f1_mire_core", "flood", "Buy Water core for Mire."],
            l2_f2_ss_part: ["core", "l2_f2_ss_core", "gale", "Buy Wind core for Sandstorm."],
            l2_f2_ss_fire: ["core", "l2_f2_ss_core", "gale", "Buy Wind core for Sandstorm."],
            l3_f1_wf_part: ["core", "l3_f1_wf_core", "pyro", "Buy Fire core for Wildfire."],
            l3_f1_wf_fire: ["core", "l3_f1_wf_core", "pyro", "Buy Fire core for Wildfire."],
            l3_f2_st_part: ["core", "l3_f2_st_core", "flood", "Buy Water core for Steam."],
            l3_f2_st_fire: ["core", "l3_f2_st_core", "flood", "Buy Water core for Steam."]
        };
        if (revertMap[id] && type === revertMap[id][0]) {
            const [, nextId, targetName, msg] = revertMap[id];
            if (this.findTile(type, targetName)) {
                this.step = { id: nextId, forced: true, targetKind: "tile", targetRow: type, targetName, text: msg };
                this.renderCurrentStep();
            } else {
                this.dropToFreePlay();
            }
        }
    }

    onActionStart() {
        if (!this.isActive()) return;
        if (this.step && !this.step.info && this.step.id) {
            this.markSeen(this.step.id);
        }
        this.inActionAnimation = true;
        this.step = null;
        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();
    }

    onCombatEnd() {
        if (!this.isActive()) return;
        this.inActionAnimation = false;
        this.step = null;
        this.clearTimers();
        this.clearTweens();
        this.clearStepVisuals();
    }

    onResume() {
        if (!this.isActive()) return;
        this.relayout();
    }

    skip() {
        if (!this.guidedActive) return;
        this.guidedActive = false;
        this.step = null;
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
            if (name && predicate(name, dbMap[name])) return btn;
        }
        return null;
    }

    getTargetRect(step) {
        if (!step || !step.targetKind) return null;
        const ui = this.scene;
        const beamUI = ui?.beamUI;
        if (!beamUI) return null;
        const L = beamUI.getStripLayout();
        const topL = ui.getTopLayout();

        switch (step.targetKind) {
            case "tile": {
                const container = step.targetRow === "core" ? beamUI.coreContainer : beamUI.particleContainer;
                const btn = this.findTile(step.targetRow, step.targetName);
                if (!container || !btn) return null;
                return { x: container.x + btn.x, y: container.y + btn.y, w: btn.btnW || L.tileSize, h: btn.btnH || L.tileSize };
            }
            case "tilePredicate": {
                const container = step.targetRow === "core" ? beamUI.coreContainer : beamUI.particleContainer;
                const btn = this.findTileByPredicate(step.targetRow, step.predicate);
                if (!container || !btn) return null;
                return { x: container.x + btn.x, y: container.y + btn.y, w: btn.btnW || L.tileSize, h: btn.btnH || L.tileSize };
            }
            case "slot": {
                const half = L.socketSize * 0.5;
                const cx = step.targetRow === "core" ? L.coreSocketX : L.particleSocketX;
                return { x: cx - half, y: L.socketY - half, w: L.socketSize, h: L.socketSize };
            }
            case "coins": {
                return { x: topL.centerX - 6, y: topL.centerY - topL.centerH * 0.5, w: topL.centerW * 0.5 + 6, h: topL.centerH };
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
            case "dmgReadout": {
                return { x: L.estX - L.estW / 2, y: L.estY - L.estH / 2, w: L.estW, h: L.estH };
            }
            case "playerBars": {
                const hp = ui.hpBar;
                const sp = ui.spBar;
                if (!hp || !sp) return null;
                return { x: hp.x - 4, y: hp.y - 4, w: hp.width + 8, h: (sp.y + sp.height) - hp.y + 8 };
            }
            case "enemyBars": {
                const hp = ui.EhpBar;
                const sp = ui.EspBar;
                if (!hp || !sp) return null;
                return { x: hp.x - 4, y: hp.y - 4, w: hp.width + 8, h: (sp.y + sp.height) - hp.y + 8 };
            }
            case "intent": {
                const b = ui.enemyIntentBadge;
                if (!b || !b.visible) return null;
                return { x: b.x - 48, y: b.y - 16, w: 96, h: 32 };
            }
            case "variantBadge": {
                const b = ui.enemyVariantContainer;
                if (!b || !b.visible) return null;
                return { x: b.x - 4, y: b.y - 4, w: 28, h: 28 };
            }
            case "elementCycle": {
                const b = ui.elementCycleStrip;
                if (!b || !b.visible) return null;
                return { x: b.x - 86, y: b.y - 14, w: 172, h: 28 };
            }
            case "enemyStatus": {
                const c = ui.enemyStatusBox;
                if (!c || !c.list?.length) return null;
                const count = c.list.length;
                return { x: c.x - count * 26 - 4, y: c.y - 4, w: count * 26 + 8, h: 28 };
            }
            case "heroStatus": {
                const c = ui.playerStatusBox;
                if (!c || !c.list?.length) return null;
                const count = c.list.length;
                return { x: c.x - 4, y: c.y - 4, w: count * 26 + 8, h: 28 };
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
        }

        if (rect) {
            this.buildPulsingOutline(rect);
        }

        if (this.step.text) {
            this.buildPromptPanel(W, H, rect, this.step);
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
        addBlocker(0, 0, W, cy);
        addBlocker(0, cb, W, H - cb);
        addBlocker(0, cy, cx, ch);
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

    buildPromptPanel(W, H, rect, step) {
        const ui = this.scene;
        const L = ui.beamUI?.getStripLayout?.();
        const topL = ui.getTopLayout();
        const stripY = L?.stripY ?? Math.round(H * 0.8);

        const maxPanelW = Math.min(340, W - 24);
        const tmp = makeText(ui, 0, step.info ? -16 : 0, step.text, "clean", {
            fontSize: isTouch ? "13px" : "12px",
            fontStyle: "bold",
            color: colors.text,
            align: "center",
            lineSpacing: 4,
            wordWrap: { width: maxPanelW - 28 }
        }).setOrigin(0.5);

        const panelW = Math.max(188, Math.min(maxPanelW, Math.ceil(tmp.width + 32)));
        const btnH = isTouch ? 44 : 36;
        const panelH = Math.max(step.info ? 94 : 44, Math.ceil(tmp.height + (step.info ? (btnH + 30) : 20)));

        const children = [];
        const panel = makePanel(ui, 0, 0, panelW, panelH, { alpha: 0.97 });
        children.push(panel, tmp);

        if (step.info) {
            const gotItBtn = makeButton(ui, 0, panelH / 2 - btnH / 2 - 8, "Got it", {
                w: 104,
                h: btnH,
                variant: "primary",
                fontSize: "12px",
                onClick: () => this.acknowledgeInfoStep()
            });
            children.push(gotItBtn);
        }

        const targetCenterX = rect ? rect.x + rect.w / 2 : W / 2;
        const px = Phaser.Math.Clamp(targetCenterX, panelW / 2 + 12, W - panelW / 2 - 12);

        let py;
        if (rect && rect.y <= H * 0.45) {
            py = Math.max(rect.y + rect.h + panelH / 2 + 14, topL.topClearY + panelH / 2 + 12);
        } else {
            py = stripY - 14 - panelH / 2 - 8;
        }
        py = Phaser.Math.Clamp(py, panelH / 2 + 10, H - panelH / 2 - 10);

        this.promptContainer = ui.add.container(Math.round(px), Math.round(py), children);
        this.promptContainer.setDepth(108);
    }

    addDelayedCall(ms, fn) {
        if (this.destroyed || !this.scene?.time) return null;
        let handle = null;
        handle = this.scene.time.delayedCall(ms, () => {
            if (handle) this.pendingTimers.delete(handle);
            if (!this.destroyed && this.scene?.sys?.isActive?.()) fn();
        });
        this.pendingTimers.add(handle);
        return handle;
    }

    clearTimers() {
        for (const t of this.pendingTimers) t?.remove?.(false);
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
        for (const r of this.dimRects) r?.destroy?.();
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
        this.guidedActive = false;
        this.step = null;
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
