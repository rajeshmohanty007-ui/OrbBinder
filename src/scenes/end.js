import Phaser from "phaser";
import { colors, textStyles, hexToInt, spacing } from "../ui/theme.js";
import { makePanel, makeButton, makeTitle } from "../ui/uiKit.js";
import { getSetting } from "../ui/settings.js";
import { recordResult } from "../ui/records.js";
import { getLevel, levels } from "../data/levelLoader.js";
import { gameState } from "../data/gameState.js";
import balance from "../data/balance.json";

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

    create() {
        const isWin = this.end === "win";
        const reduceFlashing = Boolean(getSetting("reduceFlashing"));

        const turns = Number(this.endStats.turns ?? gameState.turnInLevel ?? 0);
        const maxHP = Math.max(1, Number(this.endStats.maxHP ?? gameState.player?.maxHP ?? balance.playerMaxHealth ?? 100));
        const hp = Math.max(0, Number(this.endStats.hp ?? gameState.player?.health ?? 0));
        const hpPct = isWin ? Math.round((hp / maxHP) * 100) : 0;
        const coins = Math.max(0, Number(this.endStats.coins ?? 0));
        const legacyPeak = this.endStats.legacy ?? gameState.legacy ?? {};
        const enemyElement = this.endStats.enemyElement ?? gameState.enemy?.element ?? null;

        if (isWin) {
            // Keep existing win-path save logic exactly
            const clearedLevel = Number(this.level);
            const savedLevel = Number(localStorage.getItem("level"));
            const currentSaved = Number.isFinite(savedLevel) ? savedLevel : 0;
            if (Number.isFinite(clearedLevel) && clearedLevel > currentSaved) {
                localStorage.setItem("level", clearedLevel);
            }
        }

        const stars = isWin ? this.computeStars(hpPct) : 0;
        recordResult({
            level: this.level,
            won: isWin,
            stars,
            turns,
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
                const val = this.add.text(s.x, statsY + 12, `0${s.suffix}`, {
                    ...textStyles.LABEL,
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
            const levelLabel = this.add.text(0, -32, `Level ${this.level}  •  Turns: ${turns}`, {
                ...textStyles.LABEL,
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
    }
}
