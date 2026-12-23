import Phaser from "phaser";
import { colors, spacing, makeText, refreshCleanTexts } from "../ui/theme.js";
import { makePanel, makeButton, makeTitle } from "../ui/uiKit.js";
import { buildSettingsContent } from "../ui/settingsPanel.js";
import { getSetting } from "../ui/settings.js";
import { getLevel } from "../data/levelLoader.js";
import { getCycleNumber } from "../data/endlessGenerator.js";
import audioManager from "../systems/audioManager.js";
import { isTouch } from "../utils/device.js";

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

    restartLevel(levelNumber) {
        audioManager.setDucked(false);
        const lvl = Number.isFinite(Number(levelNumber)) ? Number(levelNumber) : 1;
        this.scene.stop("GameScene");
        this.scene.stop("uiScene");
        this.scene.stop("PauseScene");
        this.scene.start("GameScene", { level: lvl, levelData: getLevel(lvl) });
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
        // Ensure PauseScene renders and captures input above uiScene and GameScene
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

        // Screen-sized dim shade fading in over 150ms
        const shade = this.add.rectangle(W / 2, H / 2, W, H, 0x050811, 0);
        shade.setScrollFactor(0);
        shade.setInteractive(); // Block clicks behind pause modal
        this.tweens.add({
            targets: shade,
            alpha: 0.65,
            duration: 150,
            ease: "Sine.easeOut"
        });

        const hasFsBtn = Boolean(isTouch && this.scale.fullscreen?.available);
        const btnW = 236;
        const btnH = 44;
        const gap = spacing.xs;
        const extraH = hasFsBtn ? (btnH + gap) : 0;

        const panelW = Math.min(360, W - 32);
        const panelH = Math.min((isEndless ? 280 : 320) + extraH, H - 32);
        const panel = makePanel(this, W / 2, H / 2, panelW, panelH);
        panel.setScrollFactor(0);

        const title = makeTitle(this, 0, -panelH / 2 + 6, "PAUSED", {
            w: 240,
            h: 52,
            fontSize: "28px"
        });
        panel.add(title);

        // Main menu view inside panel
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

        if (infoParts.length > 0) {
            const infoOffsetY = hasFsBtn ? -26 : 0;
            const infoText = makeText(this, 0, (isEndless ? -88 : -108) + infoOffsetY, infoParts.join("  •  "), "clean", {
                fontSize: "13px",
                color: colors.muted
            }).setOrigin(0.5);
            mainView.add(infoText);
        }

        const startY = (isEndless ? -40 : -58) + (hasFsBtn ? -26 : 0);

        const resumeBtn = makeButton(this, 0, startY, "Resume", {
            w: btnW,
            h: btnH,
            variant: "primary",
            onClick: () => this.resumeGame()
        });

        const restartBtn = isEndless
            ? null
            : makeButton(this, 0, startY + (btnH + gap), "Restart Level", {
                w: btnW,
                h: btnH,
                variant: "secondary",
                onClick: () => this.restartLevel(levelNum ?? 1)
            });

        const settingsPanelW = Math.min(440, W - 32);
        const settingsPanelH = Math.min(440, H - 24);
        const settingsPanel = makePanel(this, W / 2, H / 2, settingsPanelW, settingsPanelH);
        settingsPanel.setScrollFactor(0);
        settingsPanel.setVisible(false);

        const settingsTitle = makeTitle(this, 0, -settingsPanelH / 2 + 6, "SETTINGS", {
            w: 240,
            h: 52,
            fontSize: "28px"
        });
        settingsPanel.add(settingsTitle);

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
        settingsPanel.add([settingsContent, settingsBackBtn]);

        const settingsBtn = makeButton(this, 0, startY + (btnH + gap) * (isEndless ? 1 : 2), "Settings", {
            w: btnW,
            h: btnH,
            variant: "secondary",
            onClick: () => {
                panel.setVisible(false);
                settingsPanel.setVisible(true);
            }
        });

        let fullscreenBtn = null;
        if (hasFsBtn) {
            const getFsLabel = () => (this.scale.isFullscreen ? "Exit Full" : "Fullscreen");
            const fsIndex = isEndless ? 2 : 3;
            fullscreenBtn = makeButton(this, 0, startY + (btnH + gap) * fsIndex, getFsLabel(), {
                w: btnW,
                h: btnH,
                variant: "secondary",
                onClick: () => {
                    if (this.scale.isFullscreen) {
                        this.scale.stopFullscreen();
                    } else {
                        this.scale.startFullscreen();
                    }
                }
            });

            this.onFullscreenChange = () => {
                fullscreenBtn?.setLabel?.(getFsLabel());
            };
            this.scale.on("enterfullscreen", this.onFullscreenChange);
            this.scale.on("leavefullscreen", this.onFullscreenChange);
        }

        const quitIndex = (isEndless ? 2 : 3) + (hasFsBtn ? 1 : 0);
        const quitY = startY + (btnH + gap) * quitIndex;
        const quitConfirm = this.add.container(0, quitY);
        quitConfirm.setVisible(false);

        const quitBtn = makeButton(this, 0, quitY, isEndless ? "Save & Quit" : "Quit to Menu", {
            w: btnW,
            h: btnH,
            variant: "danger",
            onClick: () => {
                quitBtn.setVisible(false);
                quitConfirm.setVisible(true);
            }
        });

        const confirmPrompt = makeText(this, -118, 0, isEndless ? "Quit to menu?" : "Lose this fight?", "clean", {
            fontSize: "13px",
            color: colors.danger
        }).setOrigin(0, 0.5);

        const confirmYes = makeButton(this, 44, 0, "Yes", {
            w: 64,
            h: 44,
            variant: "danger",
            onClick: () => this.quitToMenu()
        });

        const confirmNo = makeButton(this, 114, 0, "No", {
            w: 64,
            h: 44,
            variant: "secondary",
            onClick: () => {
                quitConfirm.setVisible(false);
                quitBtn.setVisible(true);
            }
        });

        quitConfirm.add([confirmPrompt, confirmYes, confirmNo]);
        const mainButtons = [resumeBtn];
        if (restartBtn) mainButtons.push(restartBtn);
        mainButtons.push(settingsBtn);
        if (fullscreenBtn) mainButtons.push(fullscreenBtn);
        mainButtons.push(quitBtn, quitConfirm);
        mainView.add(mainButtons);

        // Scale panel in 0.95 -> 1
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

        // Esc or P resumes while paused
        const onResumeKey = () => this.resumeGame();
        const onResize = () => {
            const curW = this.scale.width;
            const curH = this.scale.height;
            shade.setPosition(curW / 2, curH / 2).setSize(curW, curH);
            panel.setPosition(curW / 2, curH / 2);
            settingsPanel.setPosition(curW / 2, curH / 2);
            refreshCleanTexts(this);
        };
        this.scale.on("resize", onResize);
        if (typeof window !== "undefined") {
            window.addEventListener("resize", onResize);
        }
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
            if (typeof window !== "undefined") {
                window.removeEventListener("resize", onResize);
            }
            this.input.keyboard?.off("keydown-ESC", onResumeKey);
            this.input.keyboard?.off("keydown-P", onResumeKey);
        });
    }
}
