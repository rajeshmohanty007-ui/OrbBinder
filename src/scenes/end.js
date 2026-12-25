import Phaser from "phaser";
import { colors, textStyles, hexToInt, spacing, makeText, refreshCleanTexts } from "../ui/theme.js";
import { makePanel, makeButton, makeTitle } from "../ui/uiKit.js";
import { getSetting } from "../ui/settings.js";
import { recordResult, recordEndlessResult } from "../ui/records.js";
import { getLevel, levels } from "../data/levelLoader.js";
import { gameState } from "../data/gameState.js";
import balance from "../data/balance.json";
import { getCycleNumber } from "../data/endlessGenerator.js";
import { deleteEndlessSave } from "../data/endlessStorage.js";
import { endlessSync } from "../net/endlessSync.js";
import { validateNickname } from "../net/nickname.js";
import { getClearedLevel, isEndlessUnlocked } from "../data/progression.js";
import audioManager from "../systems/audioManager.js";

const STAR_2_HP_PCT = 35;
const STAR_3_HP_PCT = 70;

function capitalize(str) {
    if (!str) return "";
    return str.charAt(0).toUpperCase() + str.slice(1);
}

function getCounterTip(enemyElement) {
    const matrix = balance.elementMatrix || {};
    if (!enemyElement || !matrix) {
        return "Tip: Watch enemy intents and save Charge for key turns.";
    }
    let bestEl = null;
    let bestMult = 1;
    for (const [playerEl, row] of Object.entries(matrix)) {
        const mult = row?.[enemyElement] ?? 1;
        if (mult > bestMult) {
            bestMult = mult;
            bestEl = playerEl;
        }
    }
    if (bestEl) {
        return `Tip: ${capitalize(bestEl)} beams deal bonus damage to ${capitalize(enemyElement)} foes.`;
    }
    return "Tip: Watch enemy intents and save Charge for key turns.";
}

export default class EndScene extends Phaser.Scene {
    constructor() {
        super("EndScene");
    }

    init(data) {
        if (typeof data === "string") {
            this.end = data;
            this.level = 1;
            this.endStats = {};
        } else {
            this.end = data?.status;
            this.level = Number.isFinite(Number(data?.level)) ? Number(data.level) : 1;
            this.endStats = data || {};
        }
    }

    goToStart() {
        this.scene.stop("GameScene");
        this.scene.stop("uiScene");
        this.scene.start("StartScene");
    }

    startLevel(targetLevel) {
        const lvl = Number.isFinite(Number(targetLevel)) ? Number(targetLevel) : 1;
        this.scene.stop("GameScene");
        this.scene.stop("uiScene");
        this.scene.start("GameScene", { level: lvl, levelData: getLevel(lvl) });
    }

    computeStars(hpPct) {
        if (hpPct >= STAR_3_HP_PCT) return 3;
        if (hpPct >= STAR_2_HP_PCT) return 2;
        return 1;
    }

    playEndAudio(isWin) {
        audioManager.setDucked(false);
        audioManager.stopMusic();

        let cancelled = false;
        const key = isWin ? "victory" : "defeat";
        const sfx = audioManager.playSfx(this, key);

        const onComplete = () => {
            if (cancelled || !this.sys?.isActive()) return;
            audioManager.playMusic(this, "menu_theme");
        };

        if (sfx) {
            sfx.once("complete", onComplete);
        } else {
            audioManager.playMusic(this, "menu_theme");
        }

        this.events.once("shutdown", () => {
            cancelled = true;
            if (sfx) {
                sfx.off?.("complete", onComplete);
                if (sfx.isPlaying) {
                    try {
                        sfx.stop();
                    } catch {
                        // Ignore
                    }
                }
            }
        });
    }

    create() {
        const isEndless = Boolean(this.endStats?.endless);
        const isWin = !isEndless && this.end === "win";
        this.playEndAudio(isWin);

        if (isEndless) {
            this.createEndlessGameOver();
            return;
        }
        const reduceFlashing = Boolean(getSetting("reduceFlashing"));

        const turns = Number(this.endStats.turns ?? gameState.turnInLevel ?? 0);
        const timeMs = Math.max(0, Math.round(Number(this.endStats.timeMs ?? 0)));
        const maxHP = Math.max(1, Number(this.endStats.maxHP ?? gameState.player?.maxHP ?? balance.playerMaxHealth ?? 100));
        const hp = Math.max(0, Number(this.endStats.hp ?? gameState.player?.health ?? 0));
        const hpPct = isWin ? Math.round((hp / maxHP) * 100) : 0;
        const coins = Math.max(0, Number(this.endStats.coins ?? 0));
        const legacyPeak = this.endStats.legacy ?? gameState.legacy ?? {};
        const enemyElement = this.endStats.enemyElement ?? gameState.enemy?.element ?? null;

        if (isWin) {
            // Keep existing win-path save logic
            try {
                const clearedLevel = Number(this.level);
                const currentSaved = getClearedLevel();
                if (Number.isFinite(clearedLevel) && clearedLevel > currentSaved) {
                    localStorage.setItem("level", clearedLevel);
                }
            } catch {
                // Ignore storage errors
            }
        }

        const stars = isWin ? this.computeStars(hpPct) : 0;
        recordResult({
            level: this.level,
            won: isWin,
            stars,
            turns,
            timeMs,
            hpPct,
            legacyPeak
        });

        // Shared dark backdrop shade
        const shadeColor = isWin ? 0x050811 : 0x070910;
        const shadeAlpha = isWin ? 0.6 : 0.72;
        const shade = this.add.rectangle(480, 270, 960, 540, shadeColor, 0).setDepth(1);

        const panelW = 540;
        const panelH = isWin ? 360 : 300;
        const panel = makePanel(this, 480, 275, panelW, panelH);
        panel.setDepth(10);

        const titleY = isWin ? -panelH / 2 + 12 : -panelH / 2 + 14;
        const title = makeTitle(this, 0, titleY, isWin ? "LEVEL CLEARED" : "DEFEATED", {
            w: 320,
            h: 60,
            color: isWin ? colors.highlight : colors.muted
        });
        panel.add(title);

        if (!isWin) {
            // Thin danger accent rule on Defeat
            const dangerLine = this.add.rectangle(0, titleY + 38, 220, 2, hexToInt(colors.danger), 0.85);
            panel.add(dangerLine);
        }

        const dividerY = isWin ? -panelH / 2 + 64 : -panelH / 2 + 64;
        if (this.textures.exists("divider")) {
            const div = this.add.image(0, dividerY, "divider").setOrigin(0.5);
            div.setDisplaySize(320, 20);
            if (!isWin) div.setTint(0x7c869c);
            panel.add(div);
        }

        const buttons = [];
        const introTweens = [];
        const introTimers = [];
        let animFinished = false;
        let finishCallbacks = [];

        if (isWin) {
            // Stars row
            const starNodes = [];
            const starY = -62;
            const starSpacing = 56;
            for (let i = 0; i < 3; i++) {
                const earned = i < stars;
                const sx = (i - 1) * starSpacing;
                const offStar = this.add.image(sx, starY, "star_off").setDisplaySize(40, 40);
                const onStar = this.add.image(sx, starY, "star_on").setDisplaySize(40, 40);
                onStar.setVisible(earned);
                if (earned) {
                    onStar.setScale(0);
                    onStar.setAlpha(0);
                }
                panel.add([offStar, onStar]);
                starNodes.push({ earned, onStar, sx, sy: starY });
            }

            // Stats row (counting up)
            const statsY = 18;
            const statDefs = [
                { label: "TURNS", value: turns, x: -150, suffix: "" },
                { label: "HP LEFT", value: hp, x: 0, suffix: `/${maxHP}` },
                { label: "COINS", value: coins, x: 150, suffix: "" }
            ];
            const statTexts = statDefs.map((s) => {
                const lbl = this.add.text(s.x, statsY - 14, s.label, {
                    ...textStyles.SMALL,
                    color: colors.muted
                }).setOrigin(0.5);
                const val = makeText(this, s.x, statsY + 12, `0${s.suffix}`, "number", {
                    fontSize: "20px",
                    color: colors.text
                }).setOrigin(0.5);
                panel.add([lbl, val]);
                return { ...s, valText: val };
            });

            // Buttons row: Next Level (if exists), Replay, Menu
            const hasNext = Boolean(levels[this.level + 1]);
            const btnY = panelH / 2 - 48;
            if (hasNext) {
                buttons.push(
                    makeButton(this, -148, btnY, "Next Level", {
                        w: 152,
                        h: 48,
                        variant: "primary",
                        onClick: () => this.startLevel(this.level + 1)
                    })
                );
                buttons.push(
                    makeButton(this, 16, btnY, "Replay", {
                        w: 128,
                        h: 48,
                        variant: "secondary",
                        onClick: () => this.startLevel(this.level)
                    })
                );
                buttons.push(
                    makeButton(this, 162, btnY, "Menu", {
                        w: 120,
                        h: 48,
                        variant: "secondary",
                        onClick: () => this.goToStart()
                    })
                );
            } else {
                buttons.push(
                    makeButton(this, -84, btnY, "Replay", {
                        w: 148,
                        h: 48,
                        variant: "primary",
                        onClick: () => this.startLevel(this.level)
                    })
                );
                buttons.push(
                    makeButton(this, 84, btnY, "Menu", {
                        w: 148,
                        h: 48,
                        variant: "secondary",
                        onClick: () => this.goToStart()
                    })
                );
            }
            buttons.forEach((b) => {
                b.setEnabled(false);
                panel.add(b);
            });

            // Intro choreography
            panel.setAlpha(0);
            panel.setScale(reduceFlashing ? 1 : 0.92);
            const titleFinalY = title.y;
            if (!reduceFlashing) {
                title.setY(titleFinalY - 24);
                title.setAlpha(0);
            }

            introTweens.push(
                this.tweens.add({
                    targets: shade,
                    alpha: shadeAlpha,
                    duration: 250,
                    ease: "Sine.easeOut"
                })
            );

            introTweens.push(
                this.tweens.add({
                    targets: panel,
                    alpha: 1,
                    scale: 1,
                    duration: reduceFlashing ? 250 : 320,
                    ease: reduceFlashing ? "Sine.easeOut" : "Back.easeOut"
                })
            );

            if (!reduceFlashing) {
                introTweens.push(
                    this.tweens.add({
                        targets: title,
                        y: titleFinalY,
                        alpha: 1,
                        delay: 80,
                        duration: 260,
                        ease: "Back.easeOut"
                    })
                );

                // Ember/confetti burst using existing 'particles' texture
                if (this.textures.exists("particles")) {
                    const confetti = this.add.particles(480, 175, "particles", {
                        frame: [0, 1, 2, 3],
                        speed: { min: 70, max: 210 },
                        angle: { min: 200, max: 340 },
                        gravityY: 220,
                        scale: { start: 1.8, end: 0 },
                        alpha: { start: 1, end: 0 },
                        lifespan: { min: 650, max: 1100 },
                        emitting: false,
                        blendMode: "ADD"
                    });
                    confetti.setDepth(20);
                    confetti.explode(28);
                    this.time.delayedCall(1200, () => {
                        if (confetti.active) confetti.destroy();
                    });
                }
            }

            // Stars pop in one by one (150ms apart)
            starNodes.forEach((st, idx) => {
                if (!st.earned) return;
                const delayMs = 240 + idx * 150;
                const t = this.time.delayedCall(delayMs, () => {
                    if (animFinished || !this.sys?.isActive()) return;
                    introTweens.push(
                        this.tweens.add({
                            targets: st.onStar,
                            alpha: 1,
                            scale: 1,
                            duration: reduceFlashing ? 160 : 220,
                            ease: reduceFlashing ? "Sine.easeOut" : "Back.easeOut"
                        })
                    );
                    if (!reduceFlashing && this.textures.exists("particles")) {
                        const sparkle = this.add.particles(panel.x + st.sx, panel.y + st.sy, "particles", {
                            frame: [0, 1],
                            speed: { min: 30, max: 90 },
                            scale: { start: 1.2, end: 0 },
                            alpha: { start: 1, end: 0 },
                            lifespan: 380,
                            emitting: false,
                            blendMode: "ADD"
                        });
                        sparkle.setDepth(20);
                        sparkle.explode(8);
                        this.time.delayedCall(450, () => {
                            if (sparkle.active) sparkle.destroy();
                        });
                    }
                });
                introTimers.push(t);
            });

            // Stats count up
            statTexts.forEach((st) => {
                introTweens.push(
                    this.tweens.addCounter({
                        from: 0,
                        to: st.value,
                        delay: 220,
                        duration: 480,
                        ease: "Sine.easeOut",
                        onUpdate: (tw) => {
                            if (st.valText?.active) {
                                st.valText.setText(`${Math.round(tw.getValue())}${st.suffix}`);
                            }
                        }
                    })
                );
            });

            finishCallbacks.push(() => {
                shade.setAlpha(shadeAlpha);
                panel.setAlpha(1).setScale(1);
                title.setY(titleFinalY).setAlpha(1);
                starNodes.forEach((st) => {
                    if (st.earned) {
                        st.onStar.setAlpha(1).setScale(1);
                    }
                });
                statTexts.forEach((st) => {
                    st.valText.setText(`${st.value}${st.suffix}`);
                });
            });

            const totalMs = 240 + Math.max(0, stars - 1) * 150 + 280;
            introTimers.push(
                this.time.delayedCall(totalMs, () => completeIntro())
            );
        } else {
            // LOSE ("DEFEATED")
            const levelLabel = makeText(this, 0, -32, `Level ${this.level}  •  Turns: ${turns}`, "number", {
                fontSize: "16px",
                color: colors.muted
            }).setOrigin(0.5);

            const tipText = this.add.text(0, 14, getCounterTip(enemyElement), {
                ...textStyles.SMALL,
                fontSize: "15px",
                color: colors.text,
                align: "center",
                wordWrap: { width: panelW - spacing.xl }
            }).setOrigin(0.5);

            panel.add([levelLabel, tipText]);

            const btnY = panelH / 2 - 48;
            const retryBtn = makeButton(this, -88, btnY, "Retry", {
                w: 204,
                h: 52,
                variant: "primary",
                onClick: () => this.startLevel(this.level)
            });
            const menuBtn = makeButton(this, 108, btnY, "Menu", {
                w: 140,
                h: 48,
                variant: "secondary",
                onClick: () => this.goToStart()
            });
            buttons.push(retryBtn, menuBtn);
            buttons.forEach((b) => {
                b.setEnabled(false);
                panel.add(b);
            });

            panel.setAlpha(0);
            introTweens.push(
                this.tweens.add({
                    targets: shade,
                    alpha: shadeAlpha,
                    duration: 250,
                    ease: "Sine.easeOut"
                })
            );
            introTweens.push(
                this.tweens.add({
                    targets: panel,
                    alpha: 1,
                    duration: 300,
                    ease: "Sine.easeOut"
                })
            );

            finishCallbacks.push(() => {
                shade.setAlpha(shadeAlpha);
                panel.setAlpha(1);
            });

            introTimers.push(
                this.time.delayedCall(320, () => completeIntro())
            );
        }

        const completeIntro = () => {
            if (animFinished) return;
            animFinished = true;
            introTweens.forEach((tw) => tw?.stop?.());
            introTimers.forEach((tm) => tm?.remove?.(false));
            finishCallbacks.forEach((fn) => fn());
            buttons.forEach((b) => b.setEnabled(true));
        };

        // Tap/click anywhere during intro skips to final state
        this.input.once("pointerdown", () => {
            if (!animFinished) {
                completeIntro();
            }
        });

        const onResize = () => {
            if (this.sys?.isActive()) refreshCleanTexts(this);
        };
        this.scale.on("resize", onResize);
        this.events.once("shutdown", () => {
            this.scale.off("resize", onResize);
        });
    }

    createEndlessGameOver() {
        deleteEndlessSave();
        const syncBefore = endlessSync.getStatus();
        if (syncBefore.mode === "active") {
            endlessSync.markRunEnded();
        }

        const reduceFlashing = Boolean(getSetting("reduceFlashing"));
        const kills = Math.max(0, Number(this.endStats.kills ?? syncBefore.kills ?? 0));
        const cycle = Number(this.endStats.cycle ?? getCycleNumber(kills));
        recordEndlessResult({
            kills,
            legacyPeak: this.endStats.legacy ?? gameState.legacy ?? {}
        });
        const syncNow = endlessSync.getStatus();
        const canSubmitInitially = Boolean(syncNow.ranked && syncNow.runId && kills > 0);

        const shade = this.add.rectangle(480, 270, 960, 540, 0x070910, 0).setDepth(1);
        const panelW = 540;
        const panelH = canSubmitInitially ? 380 : 280;
        const panel = makePanel(this, 480, 270, panelW, panelH).setDepth(10);

        const titleY = -panelH / 2 + 14;
        const title = makeTitle(this, 0, titleY, "GAME OVER", {
            w: 320,
            h: 60,
            color: colors.muted
        });
        panel.add(title);

        const dangerLine = this.add.rectangle(0, titleY + 38, 220, 2, hexToInt(colors.danger), 0.85);
        panel.add(dangerLine);

        if (this.textures.exists("divider")) {
            const div = this.add.image(0, -panelH / 2 + 64, "divider").setOrigin(0.5);
            div.setDisplaySize(320, 20);
            div.setTint(0x7c869c);
            panel.add(div);
        }

        const cleanups = [];
        const isSceneAlive = () => Boolean(this.sys?.isActive());

        let isStartingNewRun = false;
        const btnY = panelH / 2 - 44;
        const newRunBtn = makeButton(this, -96, btnY, "New Run", {
            w: 164,
            h: 48,
            variant: "primary",
            onClick: async () => {
                if (isStartingNewRun) return;
                if (!isEndlessUnlocked()) {
                    this.goToStart();
                    return;
                }
                isStartingNewRun = true;
                newRunBtn.setEnabled(false);
                menuBtn.setEnabled(false);
                submitSeq += 1;
                destroyInput();
                statusMsg?.setColor(colors.muted).setText("Starting new run...");

                const save = await endlessSync.startNewRun();
                if (!isSceneAlive()) return;
                if (!save) {
                    isStartingNewRun = false;
                    this.goToStart();
                    return;
                }
                isStartingNewRun = false;
                this.scene.stop("GameScene");
                this.scene.stop("uiScene");
                this.scene.start("GameScene", { endless: true, save });
            }
        });

        const menuBtn = makeButton(this, 96, btnY, "Main Menu", {
            w: 164,
            h: 48,
            variant: "secondary",
            onClick: () => {
                if (isStartingNewRun) return;
                submitSeq += 1;
                destroyInput();
                this.goToStart();
            }
        });

        const navButtons = [newRunBtn, menuBtn];
        navButtons.forEach((b) => {
            b.setEnabled(false);
            panel.add(b);
        });

        let submitSeq = 0;
        let statusMsg = null;
        let destroyInput = () => {};
        let onIntroReady = () => {};

        if (canSubmitInitially) {
            const statsLabel = makeText(this, 0, -96, `Kills: ${kills}  •  Wave: ${cycle}`, "number", {
                fontSize: "18px",
                color: colors.highlight
            }).setOrigin(0.5);

            const promptLabel = this.add.text(0, -64, "Enter nickname to submit score", {
                ...textStyles.SMALL,
                fontSize: "13px",
                color: colors.muted
            }).setOrigin(0.5);

            const boxW = 280;
            const boxH = 38;
            const boxCenterY = -26;
            const boxGameX = 480 - boxW / 2;
            const boxGameY = (270 + boxCenterY) - boxH / 2;

            const fieldFrame = this.add.rectangle(0, boxCenterY, boxW + 4, boxH + 4, 0x090d16, 0.95);
            fieldFrame.setStrokeStyle(2, hexToInt(colors.panelEdge), 0.7);

            statusMsg = this.add.text(0, 12, "", {
                ...textStyles.SMALL,
                fontSize: "13px",
                color: colors.muted,
                align: "center",
                wordWrap: { width: panelW - 48 }
            }).setOrigin(0.5);

            let flowState = "idle"; // idle | syncing | submitted | failed | skipped
            let lastError = "";
            let inputRemoved = false;

            const input = document.createElement("input");
            input.type = "text";
            input.maxLength = 16;
            input.placeholder = "Nickname (3-16 chars)";
            input.setAttribute("aria-label", "Nickname");
            Object.assign(input.style, {
                position: "fixed",
                boxSizing: "border-box",
                outline: "none",
                backgroundColor: "#090d16",
                color: colors.text,
                border: `2px solid ${colors.panelEdge}`,
                borderRadius: "4px",
                fontFamily: "Inter, 'Segoe UI', Roboto, Arial, sans-serif",
                textAlign: "center",
                zIndex: "1000",
                margin: "0",
                display: "none"
            });
            document.body.appendChild(input);

            const alignInput = () => {
                const canvas = this.sys?.game?.canvas;
                if (!canvas || !input.isConnected) return;
                const rect = canvas.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const scaleX = rect.width / 960;
                const scaleY = rect.height / 540;
                input.style.left = `${rect.left + boxGameX * scaleX}px`;
                input.style.top = `${rect.top + boxGameY * scaleY}px`;
                input.style.width = `${boxW * scaleX}px`;
                input.style.height = `${boxH * scaleY}px`;
                input.style.fontSize = `${Math.max(12, Math.round(15 * scaleY))}px`;
                input.style.padding = `${Math.max(2, Math.round(4 * scaleY))}px ${Math.max(6, Math.round(8 * scaleX))}px`;
            };
            const alignAfterFrame = () => requestAnimationFrame(alignInput);

            let prevKbEnabled = null;
            const setPhaserKeyboardBlocked = (block) => {
                const mgr = this.input?.keyboard?.manager;
                if (!mgr) return;
                if (block) {
                    if (prevKbEnabled === null) {
                        prevKbEnabled = mgr.enabled;
                    }
                    mgr.enabled = false;
                } else if (prevKbEnabled !== null) {
                    mgr.enabled = prevKbEnabled;
                    prevKbEnabled = null;
                }
            };

            destroyInput = () => {
                if (inputRemoved) return;
                inputRemoved = true;
                setPhaserKeyboardBlocked(false);
                input.removeEventListener("focus", onFocus);
                input.removeEventListener("blur", onBlur);
                input.removeEventListener("keydown", onKeyDown);
                input.removeEventListener("keyup", onKeyUp);
                input.removeEventListener("input", onInput);
                this.scale.off("resize", alignAfterFrame);
                window.removeEventListener("resize", alignAfterFrame);
                window.removeEventListener("orientationchange", alignAfterFrame);
                window.visualViewport?.removeEventListener("resize", alignAfterFrame);
                window.visualViewport?.removeEventListener("scroll", alignAfterFrame);
                input.remove();
            };

            const actionY = 62;
            const submitBtn = makeButton(this, -72, actionY, "Submit", {
                w: 130,
                h: 44,
                variant: "primary",
                fontSize: "15px",
                onClick: () => startSubmit()
            });

            const retryBtn = makeButton(this, -72, actionY, "Retry", {
                w: 130,
                h: 44,
                variant: "primary",
                fontSize: "15px",
                onClick: () => startSubmit()
            }).setVisible(false);

            const skipBtn = makeButton(this, 72, actionY, "Skip", {
                w: 120,
                h: 44,
                variant: "secondary",
                fontSize: "15px",
                onClick: () => {
                    if (flowState === "submitted" || flowState === "skipped" || isStartingNewRun) return;
                    submitSeq += 1;
                    flowState = "skipped";
                    endlessSync.skipPendingSubmission();
                    destroyInput();
                    fieldFrame.setVisible(false);
                    promptLabel.setVisible(false);
                    submitBtn.setVisible(false);
                    retryBtn.setVisible(false);
                    skipBtn.setVisible(false);
                    updateUI();
                }
            });

            const updateUI = () => {
                if (!isSceneAlive() || isStartingNewRun) return;
                const sync = endlessSync.getStatus();
                const nickCheck = validateNickname(input.value);
                const isValidNick = nickCheck.ok;

                if (flowState !== "submitted" && flowState !== "skipped" && !sync.ranked) {
                    flowState = "unranked";
                    destroyInput();
                    fieldFrame.setVisible(false);
                    promptLabel.setVisible(false);
                    submitBtn.setVisible(false);
                    retryBtn.setVisible(false);
                    skipBtn.setVisible(false);
                    statusMsg.setColor(colors.danger).setText("Run became unranked (could not verify kills).");
                    return;
                }

                if (flowState === "idle") {
                    input.disabled = false;
                    submitBtn.setVisible(true).setEnabled(animFinished && isValidNick);
                    retryBtn.setVisible(false);
                    skipBtn.setVisible(true).setEnabled(animFinished);
                    if (input.value.length === 0) {
                        statusMsg.setColor(colors.muted).setText(
                            sync.confirmedKills < kills
                                ? `3-16 chars (letters, digits, space, _ or -) • Syncing ${sync.confirmedKills}/${kills}`
                                : "3-16 chars: letters, digits, space, _ or -"
                        );
                    } else if (!isValidNick) {
                        statusMsg.setColor(colors.danger).setText(nickCheck.error);
                    } else {
                        statusMsg.setColor(colors.muted).setText(
                            sync.confirmedKills < kills
                                ? `Ready • Syncing kills (${sync.confirmedKills}/${kills})...`
                                : "Ready to submit"
                        );
                    }
                } else if (flowState === "syncing") {
                    input.disabled = true;
                    submitBtn.setVisible(true).setEnabled(false);
                    retryBtn.setVisible(false);
                    skipBtn.setVisible(true).setEnabled(true);
                    statusMsg.setColor(colors.highlight).setText(
                        sync.confirmedKills < kills
                            ? `Syncing kills (${sync.confirmedKills}/${kills})...`
                            : "Submitting score..."
                    );
                } else if (flowState === "submitted") {
                    destroyInput();
                    fieldFrame.setVisible(false);
                    promptLabel.setVisible(false);
                    submitBtn.setVisible(false);
                    retryBtn.setVisible(false);
                    skipBtn.setVisible(false);
                    statusMsg.setColor(colors.success).setText("Score submitted!");
                } else if (flowState === "failed") {
                    input.disabled = false;
                    submitBtn.setVisible(false);
                    retryBtn.setVisible(true).setEnabled(isValidNick);
                    skipBtn.setVisible(true).setEnabled(true);
                    statusMsg.setColor(colors.danger).setText(lastError || "Score submission is unavailable right now. Please try again later.");
                } else if (flowState === "skipped") {
                    statusMsg.setColor(colors.muted).setText("Score submission skipped");
                }
            };

            const startSubmit = async () => {
                if (flowState === "syncing" || flowState === "submitted" || flowState === "skipped" || isStartingNewRun) {
                    return;
                }
                const nickCheck = validateNickname(input.value);
                if (!nickCheck.ok) {
                    updateUI();
                    return;
                }

                const mySeq = ++submitSeq;
                flowState = "syncing";
                lastError = "";
                updateUI();

                const res = await endlessSync.submitRunScore(nickCheck.nickname);
                if (!isSceneAlive() || mySeq !== submitSeq) return;

                if (res.ok) {
                    flowState = "submitted";
                    updateUI();
                    return;
                }

                if (res.unranked) {
                    updateUI();
                    return;
                }

                flowState = "failed";
                lastError = res.error || "Score submission is unavailable right now. Please try again later.";
                updateUI();
            };

            const onFocus = () => setPhaserKeyboardBlocked(true);
            const onBlur = () => setPhaserKeyboardBlocked(false);
            const onKeyDown = (e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    startSubmit();
                    return;
                }
                e.stopPropagation();
            };
            const onKeyUp = (e) => {
                e.stopPropagation();
            };
            const onInput = () => {
                if (input.value.length > 16) {
                    input.value = input.value.slice(0, 16);
                }
                updateUI();
            };

            input.addEventListener("focus", onFocus);
            input.addEventListener("blur", onBlur);
            input.addEventListener("keydown", onKeyDown);
            input.addEventListener("keyup", onKeyUp);
            input.addEventListener("input", onInput);

            this.scale.on("resize", alignAfterFrame);
            window.addEventListener("resize", alignAfterFrame);
            window.addEventListener("orientationchange", alignAfterFrame);
            window.visualViewport?.addEventListener("resize", alignAfterFrame);
            window.visualViewport?.addEventListener("scroll", alignAfterFrame);

            const onSyncEvent = () => updateUI();
            endlessSync.on("sync-updated", onSyncEvent);
            endlessSync.on("sync-idle", onSyncEvent);
            endlessSync.on("run-unranked", onSyncEvent);

            cleanups.push(() => {
                if (isStartingNewRun) {
                    isStartingNewRun = false;
                    endlessSync.cancelStart();
                }
                endlessSync.off("sync-updated", onSyncEvent);
                endlessSync.off("sync-idle", onSyncEvent);
                endlessSync.off("run-unranked", onSyncEvent);
                destroyInput();
            });

            panel.add([statsLabel, promptLabel, fieldFrame, statusMsg, submitBtn, retryBtn, skipBtn]);

            onIntroReady = () => {
                if (!inputRemoved && flowState !== "submitted" && flowState !== "skipped" && flowState !== "unranked") {
                    input.style.display = "block";
                    alignInput();
                }
                updateUI();
            };
            updateUI();
        } else {
            const statsLabel = makeText(this, 0, -34, `Kills: ${kills}  •  Wave: ${cycle}`, "number", {
                fontSize: "20px",
                color: colors.highlight
            }).setOrigin(0.5);

            const subText = !syncNow.ranked
                ? "Unranked (offline)"
                : "Defeat 1+ enemy in a ranked run to submit a score.";
            statusMsg = this.add.text(0, 6, subText, {
                ...textStyles.SMALL,
                fontSize: "14px",
                color: colors.muted,
                align: "center",
                wordWrap: { width: panelW - spacing.xl }
            }).setOrigin(0.5);

            panel.add([statsLabel, statusMsg]);
        }

        let animFinished = false;
        panel.setAlpha(0);
        if (!reduceFlashing) {
            panel.setScale(0.95);
        }

        const introTweens = [
            this.tweens.add({
                targets: shade,
                alpha: 0.72,
                duration: 250,
                ease: "Sine.easeOut"
            }),
            this.tweens.add({
                targets: panel,
                alpha: 1,
                scale: 1,
                duration: reduceFlashing ? 240 : 300,
                ease: reduceFlashing ? "Sine.easeOut" : "Back.easeOut"
            })
        ];

        const completeIntro = () => {
            if (animFinished) return;
            animFinished = true;
            introTweens.forEach((tw) => tw?.stop?.());
            introTimer?.remove?.(false);
            shade.setAlpha(0.72);
            panel.setAlpha(1).setScale(1);
            navButtons.forEach((b) => b.setEnabled(true));
            onIntroReady();
        };

        const introTimer = this.time.delayedCall(320, () => completeIntro());
        this.input.once("pointerdown", () => {
            if (!animFinished) {
                completeIntro();
            }
        });

        const onResize = () => {
            if (this.sys?.isActive()) refreshCleanTexts(this);
        };
        this.scale.on("resize", onResize);

        this.events.once("shutdown", () => {
            this.scale.off("resize", onResize);
            submitSeq += 1;
            cleanups.forEach((fn) => {
                try {
                    fn();
                } catch {
                    // Ignore cleanup errors
                }
            });
        });
    }
}
