import Phaser from "phaser";
import { colors, spacing, makeText, refreshCleanTexts } from "../ui/theme.js";
import { makePanel, makeButton, makeTitle } from "../ui/uiKit.js";
import { buildSettingsContent } from "../ui/settingsPanel.js";
import { getSetting } from "../ui/settings.js";
import { getLevel, getLevelRules } from "../data/levelLoader.js";
import { getCycleNumber } from "../data/endlessGenerator.js";
import audioManager from "../systems/audioManager.js";
import { isTouch } from "../utils/device.js";

const GUIDE_PAGES = [
    {
        heading: "Basics & Element Cycle",
        body: [
            "Pick a Core (and optionally a Particle), then press FIRE.",
            "Fire beats Wind • Wind beats Earth • Earth beats Water • Water beats Fire.",
            "Counter element deals 1.5x damage; countered element deals 0.75x.",
            "Matching Core + Particle triggers Resonance (1.45x damage).",
            "Blue Shield absorbs hits before green HP takes damage."
        ].join("\n\n")
    },
    {
        heading: "Shop, Charge & Legacy",
        body: [
            "Coins buy beam parts each turn (capped at 20, or 30 while Charged).",
            "Mouse: hover for details, click to buy. Touch: tap to buy, hold for details.",
            "Tap a slotted part for a full refund. Reroll refreshes a row (max 3/turn).",
            "CHARGE skips this turn: next beam 1.5x DMG & +1t status; take 0.6x DMG.",
            "Legacy boosts repeated elements (dampened vs Elite/Boss), hurts countered ones.",
            "Last Stance (<25% HP once/fight): +50% DMG, half taken, free rerolls."
        ].join("\n\n")
    },
    {
        heading: "Element Reactions",
        body: [
            "Mix two different elements in either order (core still sets advantage):",
            "• Wildfire (Fire+Wind): ensures Burn >=8 (2t), doubles tick once.",
            "• Sandstorm (Wind+Earth): 2x shield DMG (capped), applies Exposed (2t).",
            "• Mire (Earth+Water): Mired — next attack with hits deals 50% DMG.",
            "• Steam (Water+Fire): cleanses hero Burn/Poison/Weaken, applies Scalded (2t).",
            "Fire+Earth and Water+Wind do not trigger a reaction."
        ].join("\n\n")
    },
    {
        heading: "Status Effects",
        body: [
            "• Burn: high HP damage over 2 turns.",
            "• Poison: stacks & refreshes (3 enemy / 2 hero); cuts all healing by 50%.",
            "• Exposed: shield absorbs 20% less for 2 turns.",
            "• Mired: halves next attack with hits (ignores Charge/Guard); 0.35x floor.",
            "• Scalded: blocks enemy shield gain, shield regen, and leech (2t).",
            "• Regen: heals HP each turn (no Ward). • Ward: cuts next hit damage.",
            "• Attack Up / Down & Weaken modify beam or enemy damage."
        ].join("\n\n")
    },
    {
        heading: "Enemy Types & Moves",
        body: [
            "Variants: Tank (thick shield + regen), Striker (high ATK, charges heavy),",
            "Resistant (cuts its element & the one it beats), Leech (heals from DMG).",
            "",
            "Moves: Strike (1 hit) • Barrage (2 hits) • Pierce (ignores shield)",
            "Hex (light hit + elemental status) • Guard (+shield) • Charge (prep heavy)",
            "Heavy (massive hit — Charge or Mire to blunt it!)."
        ].join("\n\n")
    },
    {
        heading: "Special Rules & Endless",
        body: [
            "• Special Turns: Surge doubles an element's damage; Ward halves it.",
            "• Dormant Element: excluded from the first shop roll (rerolls include all).",
            "• Enrage: enemies deal +20% more damage per turn after enrage starts",
            "  (turn 6 in Level 4, turn 4 in Level 5+ and Endless).",
            "• Endless Mode: unlocks after clearing Level 5.",
            "  Saves are kept safely even if locked."
        ].join("\n\n")
    }
];

export default class PauseScene extends Phaser.Scene {
    constructor() {
        super("PauseScene");
    }

    resumeGame() {
        audioManager.setDucked(false);
        this.scene.resume("GameScene");
        this.scene.resume("uiScene");
        this.scene.stop("PauseScene");
    }

    restartLevel(levelNumber, replayTutorial = false) {
        audioManager.setDucked(false);
        const lvl = Number.isFinite(Number(levelNumber)) ? Number(levelNumber) : 1;
        this.scene.stop("GameScene");
        this.scene.stop("uiScene");
        this.scene.stop("PauseScene");
        this.scene.start("GameScene", { level: lvl, levelData: getLevel(lvl), replayTutorial });
    }

    quitToMenu() {
        audioManager.setDucked(false);
        this.scene.stop("GameScene");
        this.scene.stop("uiScene");
        this.scene.stop("PauseScene");
        this.scene.start("StartScene");
    }

    create() {
        audioManager.setDucked(true);
        this.scene.bringToTop();
        this.input.setTopOnly(true);

        const W = this.scale.width;
        const H = this.scale.height;

        const gs = this.scene.get("GameScene");
        const ui = this.scene.get("uiScene");
        const isEndless = Boolean(gs?.isEndless || ui?.isEndless);
        const levelNum = Number.isFinite(Number(gs?.levelNumber))
            ? Number(gs.levelNumber)
            : (Number.isFinite(Number(ui?.level)) ? Number(ui.level) : null);
        const enemyCurrent = Number.isFinite(gs?.enemyIndex) ? gs.enemyIndex + 1 : null;
        const enemyTotal = Array.isArray(gs?.enemyList) ? gs.enemyList.length : null;
        const coins = Number.isFinite(ui?.coinCount) ? ui.coinCount : null;
        const hasReplay = Boolean(!isEndless && levelNum !== null && getLevelRules(levelNum)?.tutorialId);

        const shade = this.add.rectangle(W / 2, H / 2, W, H, 0x050811, 0);
        shade.setScrollFactor(0);
        shade.setInteractive();
        this.tweens.add({ targets: shade, alpha: 0.65, duration: 150, ease: "Sine.easeOut" });

        const hasFsBtn = Boolean(isTouch && this.scale.fullscreen?.available);
        const btnW = 236;
        const btnH = 42;
        const gap = Math.max(6, spacing.xs - 2);

        const menuRows = [
            "resume",
            ...(isEndless ? [] : ["restart"]),
            ...(hasReplay ? ["replay"] : []),
            "guide",
            "settings",
            ...(hasFsBtn ? ["fullscreen"] : []),
            "quit"
        ];

        const panelW = Math.min(360, W - 32);
        const panelH = Math.min(118 + menuRows.length * (btnH + gap), H - 20);
        const panel = makePanel(this, W / 2, H / 2, panelW, panelH);
        panel.setScrollFactor(0);

        const title = makeTitle(this, 0, -panelH / 2 + 6, "PAUSED", {
            w: 240,
            h: 50,
            fontSize: "26px"
        });
        panel.add(title);

        const mainView = this.add.container(0, 0);
        panel.add(mainView);

        const infoParts = [];
        if (isEndless) {
            const kills = gs?.endlessKills ?? ui?.endlessKills ?? 0;
            const cycle = getCycleNumber(kills);
            infoParts.push(`Kills ${kills}, Cycle ${cycle}`);
            if (coins !== null) infoParts.push(`Coins: ${coins}`);
        } else {
            if (levelNum !== null) infoParts.push(`Level ${levelNum}`);
            if (enemyCurrent !== null && enemyTotal !== null) infoParts.push(`Enemy ${enemyCurrent}/${enemyTotal}`);
            if (coins !== null) infoParts.push(`Coins: ${coins}`);
        }

        const headerBottom = -panelH / 2 + 58;
        if (infoParts.length > 0) {
            const infoText = makeText(this, 0, headerBottom, infoParts.join("  •  "), "clean", {
                fontSize: "13px",
                color: colors.muted
            }).setOrigin(0.5);
            mainView.add(infoText);
        }

        // Settings panel
        const settingsPanelW = Math.min(440, W - 32);
        const settingsPanelH = Math.min(440, H - 24);
        const settingsPanel = makePanel(this, W / 2, H / 2, settingsPanelW, settingsPanelH);
        settingsPanel.setScrollFactor(0).setVisible(false);
        const settingsTitle = makeTitle(this, 0, -settingsPanelH / 2 + 6, "SETTINGS", {
            w: 240,
            h: 52,
            fontSize: "28px"
        });
        const settingsContent = this.add.container(0, -18);
        buildSettingsContent(this, settingsContent, settingsPanelW - 24, 300, { showHeader: false });
        const settingsBackBtn = makeButton(this, 0, settingsPanelH / 2 - 38, "Back", {
            w: 140,
            h: 44,
            variant: "secondary",
            onClick: () => {
                settingsPanel.setVisible(false);
                panel.setVisible(true);
            }
        });
        settingsPanel.add([settingsTitle, settingsContent, settingsBackBtn]);

        // Guide panel listing every mechanic
        const guidePanelW = Math.min(620, W - 28);
        const guidePanelH = Math.min(420, H - 24);
        const guidePanel = makePanel(this, W / 2, H / 2, guidePanelW, guidePanelH);
        guidePanel.setScrollFactor(0).setVisible(false);
        const guideTitle = makeTitle(this, 0, -guidePanelH / 2 + 6, "MECHANICS GUIDE", {
            w: 300,
            h: 50,
            fontSize: "22px"
        });
        let guideIdx = 0;
        const guideHeading = makeText(this, 0, -guidePanelH / 2 + 66, "", "pixel", {
            fontSize: "18px",
            color: colors.highlight
        }).setOrigin(0.5);
        const guideBody = makeText(this, 0, -6, "", "clean", {
            fontSize: isTouch ? "13px" : "13px",
            color: colors.text,
            align: "left",
            lineSpacing: 5,
            wordWrap: { width: guidePanelW - 60 }
        }).setOrigin(0.5);
        const guidePageLabel = makeText(this, 0, guidePanelH / 2 - 76, "", "clean", {
            fontSize: "13px",
            color: colors.muted
        }).setOrigin(0.5);
        const guidePrevBtn = makeButton(this, -140, guidePanelH / 2 - 76, "Prev", {
            w: 108,
            h: 40,
            variant: "secondary",
            fontSize: "14px",
            onClick: () => {
                if (guideIdx > 0) {
                    guideIdx -= 1;
                    renderGuide();
                }
            }
        });
        const guideNextBtn = makeButton(this, 140, guidePanelH / 2 - 76, "Next", {
            w: 108,
            h: 40,
            variant: "primary",
            fontSize: "14px",
            onClick: () => {
                if (guideIdx < GUIDE_PAGES.length - 1) {
                    guideIdx += 1;
                    renderGuide();
                }
            }
        });
        const guideBackBtn = makeButton(this, 0, guidePanelH / 2 - 30, "Back", {
            w: 132,
            h: 38,
            variant: "secondary",
            fontSize: "14px",
            onClick: () => {
                guidePanel.setVisible(false);
                panel.setVisible(true);
            }
        });
        const renderGuide = () => {
            const p = GUIDE_PAGES[guideIdx];
            guideHeading.setText(p.heading);
            guideBody.setText(p.body);
            guidePageLabel.setText(`${guideIdx + 1} / ${GUIDE_PAGES.length}`);
            guidePrevBtn.setEnabled(guideIdx > 0);
            guideNextBtn.setEnabled(guideIdx < GUIDE_PAGES.length - 1);
        };
        renderGuide();
        guidePanel.add([guideTitle, guideHeading, guideBody, guidePageLabel, guidePrevBtn, guideNextBtn, guideBackBtn]);

        // Build main menu buttons dynamically
        let curY = headerBottom + 36;
        const mainNodes = [];
        let fullscreenBtn = null;
        let quitBtn = null;
        let quitConfirm = null;

        for (const row of menuRows) {
            if (row === "resume") {
                mainNodes.push(makeButton(this, 0, curY, "Resume", {
                    w: btnW, h: btnH, variant: "primary", onClick: () => this.resumeGame()
                }));
            } else if (row === "restart") {
                mainNodes.push(makeButton(this, 0, curY, "Restart Level", {
                    w: btnW, h: btnH, variant: "secondary", onClick: () => this.restartLevel(levelNum ?? 1, false)
                }));
            } else if (row === "replay") {
                mainNodes.push(makeButton(this, 0, curY, "Replay Tutorial", {
                    w: btnW, h: btnH, variant: "secondary", onClick: () => this.restartLevel(levelNum ?? 1, true)
                }));
            } else if (row === "guide") {
                mainNodes.push(makeButton(this, 0, curY, "Guide", {
                    w: btnW, h: btnH, variant: "secondary", onClick: () => {
                        renderGuide();
                        panel.setVisible(false);
                        guidePanel.setVisible(true);
                    }
                }));
            } else if (row === "settings") {
                mainNodes.push(makeButton(this, 0, curY, "Settings", {
                    w: btnW, h: btnH, variant: "secondary", onClick: () => {
                        panel.setVisible(false);
                        settingsPanel.setVisible(true);
                    }
                }));
            } else if (row === "fullscreen") {
                const getFsLabel = () => (this.scale.isFullscreen ? "Exit Full" : "Fullscreen");
                fullscreenBtn = makeButton(this, 0, curY, getFsLabel(), {
                    w: btnW, h: btnH, variant: "secondary", onClick: () => {
                        if (this.scale.isFullscreen) this.scale.stopFullscreen();
                        else this.scale.startFullscreen();
                    }
                });
                this.onFullscreenChange = () => fullscreenBtn?.setLabel?.(getFsLabel());
                this.scale.on("enterfullscreen", this.onFullscreenChange);
                this.scale.on("leavefullscreen", this.onFullscreenChange);
                mainNodes.push(fullscreenBtn);
            } else if (row === "quit") {
                quitConfirm = this.add.container(0, curY).setVisible(false);
                quitBtn = makeButton(this, 0, curY, isEndless ? "Save & Quit" : "Quit to Menu", {
                    w: btnW, h: btnH, variant: "danger", onClick: () => {
                        quitBtn.setVisible(false);
                        quitConfirm.setVisible(true);
                    }
                });
                const confirmPrompt = makeText(this, -118, 0, isEndless ? "Quit to menu?" : "Lose this fight?", "clean", {
                    fontSize: "13px", color: colors.danger
                }).setOrigin(0, 0.5);
                const confirmYes = makeButton(this, 44, 0, "Yes", {
                    w: 64, h: btnH, variant: "danger", onClick: () => this.quitToMenu()
                });
                const confirmNo = makeButton(this, 114, 0, "No", {
                    w: 64, h: btnH, variant: "secondary", onClick: () => {
                        quitConfirm.setVisible(false);
                        quitBtn.setVisible(true);
                    }
                });
                quitConfirm.add([confirmPrompt, confirmYes, confirmNo]);
                mainNodes.push(quitBtn, quitConfirm);
            }
            curY += btnH + gap;
        }
        mainView.add(mainNodes);

        const reduceFlashing = Boolean(getSetting("reduceFlashing"));
        panel.setAlpha(0);
        panel.setScale(reduceFlashing ? 1 : 0.95);
        this.tweens.add({
            targets: panel,
            alpha: 1,
            scale: 1,
            duration: 180,
            ease: reduceFlashing ? "Sine.easeOut" : "Back.easeOut"
        });

        const onResumeKey = () => this.resumeGame();
        const onResize = () => {
            const curW = this.scale.width;
            const curH = this.scale.height;
            shade.setPosition(curW / 2, curH / 2).setSize(curW, curH);
            panel.setPosition(curW / 2, curH / 2);
            settingsPanel.setPosition(curW / 2, curH / 2);
            guidePanel.setPosition(curW / 2, curH / 2);
            refreshCleanTexts(this);
        };
        this.scale.on("resize", onResize);
        if (typeof window !== "undefined") window.addEventListener("resize", onResize);
        this.input.keyboard?.on("keydown-ESC", onResumeKey);
        this.input.keyboard?.on("keydown-P", onResumeKey);
        this.events.once("shutdown", () => {
            audioManager.setDucked(false);
            if (this.onFullscreenChange) {
                this.scale.off("enterfullscreen", this.onFullscreenChange);
                this.scale.off("leavefullscreen", this.onFullscreenChange);
                this.onFullscreenChange = null;
            }
            this.scale.off("resize", onResize);
            if (typeof window !== "undefined") window.removeEventListener("resize", onResize);
            this.input.keyboard?.off("keydown-ESC", onResumeKey);
            this.input.keyboard?.off("keydown-P", onResumeKey);
        });
    }
}
