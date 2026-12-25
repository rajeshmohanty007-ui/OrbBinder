import Phaser from "phaser";
import { registerAtmosphereShaders } from "../shaders/AtmosphereShaders";
import LevelsBackdrop from "../systems/LevelsBackdrop";
import { makePanel, makeButton, makeTitle } from "../ui/uiKit.js";
import { colors, hexToInt, makeText, refreshCleanTexts } from "../ui/theme.js";
import { buildSettingsContent } from "../ui/settingsPanel.js";
import { getLeaderboard, sendFeedback } from "../net/api.js";
import { getCycleNumber } from "../data/endlessGenerator.js";
import { loadEndlessSave } from "../data/endlessStorage.js";
import { endlessSync } from "../net/endlessSync.js";
import { isEndlessUnlocked } from "../data/progression.js";
import { isTouch } from "../utils/device.js";
import { getRecords } from "../ui/records.js";
import audioManager from "../systems/audioManager.js";

export default class StartScene extends Phaser.Scene {
    constructor() {
        super('StartScene');
    }

    init(data) {
        this.startAtLevels = Boolean(data?.startAtLevels);
        this.initCloudsFarX = data?.cloudsFarX ?? 0;
        this.initCloudsNearX = data?.cloudsNearX ?? 0;
        this.isTransitioning = false;
        this.activePopup = null;
    }

    isPortrait() {
        return window.innerHeight > window.innerWidth;
    }

    rotateMsg() {
        makeText(this, 480, 270, 'Rotate your device', 'pixel', {
            fontSize: '24px',
            color: colors.highlight
        }).setOrigin(0.5);
    }

    registerMenuAnimations() {
        if (!this.anims.exists('menu-hero-idle')) {
            this.anims.create({
                key: 'menu-hero-idle',
                frames: this.anims.generateFrameNumbers('hero_menu_idle', { start: 0, end: 7 }),
                frameRate: 7,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-fire-loop')) {
            this.anims.create({
                key: 'menu-fire-loop',
                frames: this.anims.generateFrameNumbers('menu_fire', { start: 0, end: 5 }),
                frameRate: 9,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-water-loop')) {
            this.anims.create({
                key: 'menu-water-loop',
                frames: this.anims.generateFrameNumbers('menu_water', { start: 0, end: 5 }),
                frameRate: 7,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-lamp-flicker')) {
            this.anims.create({
                key: 'menu-lamp-flicker',
                frames: this.anims.generateFrameNumbers('lamp', { start: 0, end: 3 }),
                frameRate: 6,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-plant-top')) {
            this.anims.create({
                key: 'menu-plant-top',
                frames: this.anims.generateFrameNumbers('plant_top', { start: 0, end: 3 }),
                frameRate: 4,
                repeat: -1
            });
        }
        if (!this.anims.exists('menu-plant-bot')) {
            this.anims.create({
                key: 'menu-plant-bot',
                frames: this.anims.generateFrameNumbers('plant_bot', { start: 0, end: 3 }),
                frameRate: 4,
                repeat: -1
            });
        }
    }

    createAnimatedBackdrop() {
        const hasWebGL = registerAtmosphereShaders(this);
        this.registerMenuAnimations();

        // 1. Static aligned stage (sky, moon, far ruins, stone structures, ground terrace, foreground frame)
        const startBG = this.add.image(480, 270, 'menuBg');
        startBG.setOrigin(0.5);
        startBG.setDisplaySize(960, 540);
        startBG.setDepth(0);

        // 2. Twinkling pixel stars & moon scatter in open upper sky
        if (hasWebGL && this.cache.shader.exists('star-sky')) {
            this.starSky = this.add.shader('star-sky', 480, 62, 960, 124);
            this.starSky.setDepth(0.1);
        }

        // 3. Gently drifting upper-sky cloud strips spanning Start + Levels panorama
        this.cloudsFar = this.add.tileSprite(960, 0, 1920, 112, 'clouds_far');
        this.cloudsFar.setOrigin(0.5, 0);
        this.cloudsFar.setTileScale(2, 2);
        this.cloudsFar.tilePositionX = this.initCloudsFarX;
        this.cloudsFar.tilePositionY = 16;
        this.cloudsFar.setDepth(0.2);

        this.cloudsNear = this.add.tileSprite(960, 0, 1920, 112, 'clouds_near');
        this.cloudsNear.setOrigin(0.5, 0);
        this.cloudsNear.setTileScale(2, 2);
        this.cloudsNear.tilePositionX = this.initCloudsNearX;
        this.cloudsNear.tilePositionY = 32;
        this.cloudsNear.setDepth(0.3);

        // 4. Subtle drifting nocturnal horizon mist across ground plane
        if (hasWebGL && this.cache.shader.exists('night-mist')) {
            this.groundMist = this.add.shader('night-mist', 480, 392, 960, 110);
            this.groundMist.setOrigin(0.5, 1);
            this.groundMist.setDepth(1.2);
        }

        // 5. Looping Spritesheets: Hanging lantern, swaying plants, water spring, fire brazier
        const lamp = this.add.sprite(172, 188, 'lamp', 0);
        lamp.setOrigin(0.5, 0);
        lamp.setScale(2);
        lamp.setDepth(2);
        lamp.play('menu-lamp-flicker');

        const lampGlow = this.add.circle(172, 204, 34, 0xffaa33, 0.16);
        lampGlow.setBlendMode(Phaser.BlendModes.ADD);
        lampGlow.setDepth(1.8);
        this.tweens.add({
            targets: lampGlow,
            alpha: { from: 0.12, to: 0.24 },
            scale: { from: 0.94, to: 1.08 },
            duration: 900,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        [76, 336, 612, 904].forEach((px, idx) => {
            const pBot = this.add.sprite(px, 388, 'plant_bot', idx % 4);
            pBot.setOrigin(0.5, 1);
            pBot.setScale(2);
            pBot.setDepth(2.2);
            pBot.play({ key: 'menu-plant-bot', startFrame: idx % 4 });

            const pTop = this.add.sprite(px, 356, 'plant_top', idx % 4);
            pTop.setOrigin(0.5, 1);
            pTop.setScale(2);
            pTop.setDepth(2.2);
            pTop.play({ key: 'menu-plant-top', startFrame: idx % 4 });
        });

        // Water spring spout + rippling basin aligned to ground surface
        const water = this.add.sprite(772, 414, 'menu_water', 0);
        water.setOrigin(0.5, 1);
        water.setDepth(2.5);
        water.play('menu-water-loop');

        // Fire brazier seated flush on broken pillar cap
        const brazier = this.add.sprite(796, 228, 'menu_fire', 0);
        brazier.setOrigin(0.5, 1);
        brazier.setDepth(2.8);
        brazier.play('menu-fire-loop');

        const brazierGlow = this.add.circle(796, 188, 52, 0xff7722, 0.22);
        brazierGlow.setBlendMode(Phaser.BlendModes.ADD);
        brazierGlow.setDepth(2.7);
        this.tweens.add({
            targets: brazierGlow,
            alpha: { from: 0.16, to: 0.28 },
            scale: { from: 0.92, to: 1.1 },
            duration: 550,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        // 6. Seated Hero channeling animated Fire Orb on left stone dais
        const hero = this.add.sprite(220, 394, 'hero_menu_idle', 0);
        hero.setOrigin(0.5, 1);
        hero.setDepth(4);
        hero.play('menu-hero-idle');

        const orbGlow = this.add.circle(264, 226, 36, 0xff8828, 0.2);
        orbGlow.setBlendMode(Phaser.BlendModes.ADD);
        orbGlow.setDepth(4.2);
        this.tweens.add({
            targets: orbGlow,
            alpha: { from: 0.14, to: 0.28 },
            scale: { from: 0.9, to: 1.12 },
            y: 222,
            duration: 620,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        // 7. Ambient rising embers (brazier + hero's fire orb) and nocturnal wind motes
        const brazierEmbers = this.add.particles(796, 184, 'particles2', {
            frame: [0, 1, 2],
            speedX: { min: -10, max: 18 },
            speedY: { min: -42, max: -18 },
            scale: { start: 1.1, end: 0.2 },
            alpha: { start: 0.85, end: 0 },
            lifespan: { min: 900, max: 1600 },
            frequency: 220,
            blendMode: 'ADD'
        });
        brazierEmbers.setDepth(3);

        const orbEmbers = this.add.particles(264, 226, 'particles2', {
            frame: [0, 1, 2],
            speedX: { min: -8, max: 14 },
            speedY: { min: -30, max: -12 },
            scale: { start: 0.9, end: 0.15 },
            alpha: { start: 0.8, end: 0 },
            lifespan: { min: 700, max: 1300 },
            frequency: 280,
            blendMode: 'ADD'
        });
        orbEmbers.setDepth(4.5);

        const windMotes = this.add.particles(0, 0, 'particles', {
            frame: [0, 1, 2, 3],
            emitZone: {
                type: 'random',
                source: new Phaser.Geom.Rectangle(0, 90, 960, 290)
            },
            speedX: { min: 18, max: 46 },
            speedY: { min: -6, max: 5 },
            scale: { start: 1.2, end: 0 },
            alpha: { start: 0.6, end: 0 },
            lifespan: { min: 2400, max: 4200 },
            frequency: 220,
            blendMode: 'ADD'
        });
        windMotes.setDepth(5);

        // 8. Extend nocturnal ruin environment to the right (x=960..1920) for camera pan
        this.levelsBackdrop = new LevelsBackdrop(this, { offsetX: 960, createClouds: false });
    }

    makeIconButton(x, y, textureKey, label, onClick) {
        const container = this.add.container(x, y).setDepth(10);
        const icon = this.add.image(0, 0, textureKey).setOrigin(0.5);
        icon.setDisplaySize(44, 50);
        container.add(icon);

        const tip = makeText(this, 0, 34, label, 'clean', {
            fontSize: '12px',
            color: colors.text,
            backgroundColor: '#141a2bee',
            padding: { x: 6, y: 2 }
        }).setOrigin(0.5, 0).setVisible(false);
        container.add(tip);

        const hit = this.add.zone(0, 0, 48, 52).setInteractive({ useHandCursor: true });
        container.add(hit);

        let isEnabled = true;
        let isPressed = false;

        hit.on('pointerover', () => {
            if (!isEnabled) return;
            icon.setScale(1.08);
            icon.setTint(0xe8f6ff);
            if (!isTouch) tip.setVisible(true);
        });

        hit.on('pointerout', () => {
            isPressed = false;
            icon.setY(0);
            icon.setScale(1);
            icon.clearTint();
            tip.setVisible(false);
        });

        hit.on('pointerdown', () => {
            if (!isEnabled) return;
            isPressed = true;
            icon.setY(2);
        });

        hit.on('pointerup', () => {
            if (!isEnabled) return;
            const wasPressed = isPressed;
            isPressed = false;
            icon.setY(0);
            if (wasPressed && typeof onClick === 'function') {
                audioManager.playSfx(this, 'ui_click');
                onClick();
            }
        });

        container.setEnabled = (enabled) => {
            isEnabled = Boolean(enabled);
            isPressed = false;
            icon.setY(0);
            icon.setScale(1);
            icon.clearTint();
            tip.setVisible(false);
            container.setAlpha(isEnabled ? 1 : 0.45);
            if (isEnabled) {
                hit.setInteractive({ useHandCursor: true });
            } else {
                hit.disableInteractive();
            }
            return container;
        };

        return container;
    }

    startUI() {
        this.createAnimatedBackdrop();

        const shade = this.add.rectangle(480, 270, 960, 540, 0x000000, 0.16);
        shade.setDepth(6);

        const menuX = 480;
        const btnW = 300;
        const addHoverPop = (btn) => {
            btn.hitZone?.on('pointerover', () => {
                if (btn.alpha < 1) return;
                this.tweens.killTweensOf(btn);
                this.tweens.add({
                    targets: btn,
                    scaleX: 1.05,
                    scaleY: 1.05,
                    duration: 100,
                    ease: 'Sine.easeOut'
                });
            });
            btn.hitZone?.on('pointerout', () => {
                this.tweens.killTweensOf(btn);
                this.tweens.add({
                    targets: btn,
                    scaleX: 1,
                    scaleY: 1,
                    duration: 100,
                    ease: 'Sine.easeOut'
                });
            });
            return btn;
        };

        const startBtn = addHoverPop(makeButton(this, menuX, 178, 'Start Game', {
            w: btnW,
            h: 54,
            variant: 'primary',
            fontSize: '21px',
            onClick: () => {
                if (this.isTransitioning || this.activePopup) return;
                this.isTransitioning = true;
                this.closePopup();
                this.startButtons.forEach(b => b.setEnabled(false));
                this.tweens.add({
                    targets: this.startUiElements,
                    alpha: 0,
                    duration: 240,
                    ease: 'Sine.easeOut'
                });
                this.cameras.main.once('camerapancomplete', () => {
                    this.scene.start('LevelsScene', {
                        fromPan: true,
                        cloudsFarX: this.cloudsFar?.tilePositionX ?? 0,
                        cloudsNearX: this.cloudsNear?.tilePositionX ?? 0
                    });
                });
                this.cameras.main.pan(1440, 270, 850, 'Cubic.easeInOut');
            }
        }).setDepth(10));

        this.endlessBtn = addHoverPop(makeButton(this, menuX, 244, 'Endless Mode', {
            w: btnW,
            h: 48,
            variant: 'secondary',
            fontSize: '17px',
            onClick: () => {
                if (this.isTransitioning) return;
                if (!isEndlessUnlocked()) {
                    audioManager.playSfx(this, 'ui_error');
                    this.tweens.add({
                        targets: this.endlessBtn,
                        x: { from: menuX - 4, to: menuX + 4 },
                        duration: 45,
                        yoyo: true,
                        repeat: 3,
                        onComplete: () => { if (this.endlessBtn) this.endlessBtn.x = menuX; }
                    });
                    this.showEndlessLockedNotice(menuX, 214);
                    return;
                }
                this.openEndlessPopup();
            }
        }).setDepth(10));
        this.refreshEndlessButtonState();

        const howToBtn = addHoverPop(makeButton(this, menuX, 304, 'How to Play', {
            w: btnW,
            h: 48,
            variant: 'secondary',
            fontSize: '17px',
            onClick: () => {
                if (!this.isTransitioning) this.openHowToPlayPopup();
            }
        }).setDepth(10));

        const recordsBtn = addHoverPop(makeButton(this, menuX, 364, 'Records', {
            w: btnW,
            h: 48,
            variant: 'secondary',
            fontSize: '17px',
            onClick: () => {
                if (!this.isTransitioning) this.openRecordsPopup();
            }
        }).setDepth(10));

        const settingsBtn = this.makeIconButton(44, 44, 'settings', 'Settings', () => {
            if (!this.isTransitioning && !this.activePopup) this.openSettingsPopup();
        });

        const leaderboardBtn = this.makeIconButton(102, 44, 'trophy', 'Leaderboard', () => {
            if (!this.isTransitioning && !this.activePopup) this.openLeaderboardPopup();
        });

        const feedbackBtn = this.makeIconButton(160, 44, 'feedback', 'Feedback', () => {
            if (!this.isTransitioning && !this.activePopup) this.openFeedbackPopup();
        });

        let fullscreenBtn = null;
        if (isTouch && this.scale.fullscreen?.available) {
            const getFsLabel = () => (this.scale.isFullscreen ? 'Exit Full' : 'Fullscreen');
            fullscreenBtn = makeButton(this, 874, 44, getFsLabel(), {
                w: 148,
                h: 44,
                variant: 'secondary',
                fontSize: '14px',
                onClick: () => {
                    if (this.isTransitioning || this.activePopup) return;
                    if (this.scale.isFullscreen) {
                        this.scale.stopFullscreen();
                    } else {
                        this.scale.startFullscreen();
                    }
                }
            }).setDepth(10);

            this.onFullscreenChange = () => {
                fullscreenBtn?.setLabel?.(getFsLabel());
            };
            this.scale.on('enterfullscreen', this.onFullscreenChange);
            this.scale.on('leavefullscreen', this.onFullscreenChange);
        }

        this.startButtons = [
            startBtn,
            this.endlessBtn,
            howToBtn,
            recordsBtn,
            settingsBtn,
            leaderboardBtn,
            feedbackBtn,
            ...(fullscreenBtn ? [fullscreenBtn] : [])
        ];
        this.startUiElements = [shade, ...this.startButtons];
    }

    refreshEndlessButtonState() {
        if (!this.endlessBtn?.active) return;
        const unlocked = isEndlessUnlocked();
        this.endlessBtn.setAlpha(unlocked ? 1 : 0.45);
        this.endlessBtn.labelText?.setColor(unlocked ? colors.text : colors.muted);
    }

    closePopup() {
        if (this.activePopup) {
            const cleanups = this.activePopup._cleanups;
            if (Array.isArray(cleanups)) {
                for (const fn of cleanups) {
                    try {
                        fn();
                    } catch {
                        // Ignore cleanup errors
                    }
                }
            }
            this.activePopup.destroy(true);
            this.activePopup = null;
        }
    }

    openPopup({ title, width = 460, height = 320, buildContent }) {
        this.closePopup();

        this.popupSeq = (this.popupSeq || 0) + 1;
        const myToken = this.popupSeq;

        const root = this.add.container(0, 0).setDepth(30);
        root._cleanups = [];

        const dimmer = this.add.rectangle(480, 270, 960, 540, 0x050811, 0.72)
            .setInteractive(); // Captures all clicks/taps behind the popup
        root.add(dimmer);

        const panel = makePanel(this, 480, 270, width, height);
        root.add(panel);

        const titlePlate = makeTitle(this, 0, -height / 2 + 8, title, {
            w: Math.min(280, width - 96),
            h: 52,
            fontSize: '24px'
        });
        panel.add(titlePlate);

        const closeBtn = makeButton(this, width / 2 - 32, -height / 2 + 32, 'X', {
            w: 48,
            h: 48,
            variant: 'danger',
            fontSize: '18px',
            onClick: () => this.closePopup()
        });
        panel.add(closeBtn);

        const content = this.add.container(0, 0);
        panel.add(content);

        this.activePopup = root;

        const isAlive = () => Boolean(
            this.sys?.isActive() && this.activePopup === root && this.popupSeq === myToken
        );
        const onCleanup = (fn) => {
            if (typeof fn === 'function') {
                root._cleanups.push(fn);
            }
        };

        if (typeof buildContent === 'function') {
            buildContent(content, width, height, { isAlive, onCleanup });
        }
    }

    showEndlessLockedNotice(x, y) {
        if (this.endlessLockToast?.active) {
            this.endlessLockToast.destroy();
        }
        const toast = makeText(this, x, y, 'Clear level 5 to unlock', 'clean', {
            fontSize: '13px',
            fontStyle: 'bold',
            color: colors.highlight,
            backgroundColor: '#141a2bee',
            padding: { x: 10, y: 5 }
        }).setOrigin(0.5).setDepth(40);
        this.endlessLockToast = toast;
        this.tweens.add({
            targets: toast,
            y: y - 16,
            alpha: { from: 1, to: 0 },
            delay: 1100,
            duration: 500,
            onComplete: () => {
                if (this.endlessLockToast === toast) this.endlessLockToast = null;
                if (toast.active) toast.destroy();
            }
        });
    }

    openEndlessPopup() {
        if (!isEndlessUnlocked()) {
            audioManager.playSfx(this, 'ui_error');
            this.openPopup({
                title: 'ENDLESS MODE',
                width: 390,
                height: 220,
                buildContent: (content) => {
                    const msg = makeText(
                        this,
                        0,
                        10,
                        'Clear level 5 to unlock\n\n(Any saved Endless run is kept safe.)',
                        'clean',
                        {
                            fontSize: '15px',
                            color: colors.text,
                            align: 'center',
                            lineSpacing: 6
                        }
                    ).setOrigin(0.5);
                    content.add(msg);
                }
            });
            return;
        }
        this.openPopup({
            title: 'ENDLESS MODE',
            width: 390,
            height: 290,
            buildContent: (content, _w, _h, { isAlive, onCleanup }) => {
                const existingSave = loadEndlessSave();
                let isStarting = false;
                onCleanup(() => {
                    if (isStarting) {
                        isStarting = false;
                        endlessSync.cancelStart();
                    }
                });

                const statusMsg = makeText(this, 0, 96, '', 'clean', {
                    fontSize: '13px',
                    color: colors.highlight,
                    align: 'center',
                    wordWrap: { width: 330 }
                }).setOrigin(0.5);

                const mainView = this.add.container(0, 0);
                const confirmView = this.add.container(0, 0).setVisible(false);

                const beginNewRun = async () => {
                    if (isStarting || !isEndlessUnlocked()) return;
                    isStarting = true;
                    newGameBtn.setEnabled(false);
                    continueBtn.setEnabled(false);
                    confirmYesBtn.setEnabled(false);
                    confirmNoBtn.setEnabled(false);
                    confirmView.setVisible(false);
                    mainView.setVisible(true);
                    statusMsg.setColor(colors.muted).setText('Starting run...');

                    const save = await endlessSync.startNewRun();
                    if (!isAlive() || !save) {
                        isStarting = false;
                        return;
                    }
                    isStarting = false;

                    this.closePopup();
                    this.scene.start('GameScene', {
                        endless: true,
                        save
                    });
                };

                const newGameBtn = makeButton(this, 0, -24, 'New Game', {
                    w: 220,
                    h: 48,
                    variant: 'primary',
                    fontSize: '16px',
                    onClick: () => {
                        if (isStarting || !isEndlessUnlocked()) return;
                        if (existingSave) {
                            mainView.setVisible(false);
                            confirmView.setVisible(true);
                            statusMsg.setText('');
                            return;
                        }
                        beginNewRun();
                    }
                });

                const continueBtn = makeButton(this, 0, 38, 'Continue', {
                    w: 220,
                    h: 48,
                    variant: 'secondary',
                    fontSize: '16px',
                    onClick: () => {
                        if (isStarting || !existingSave || !isEndlessUnlocked()) return;
                        this.closePopup();
                        this.scene.start('GameScene', {
                            endless: true,
                            save: existingSave
                        });
                    }
                });
                continueBtn.setEnabled(Boolean(existingSave));

                mainView.add([newGameBtn, continueBtn]);

                const savedKills = existingSave?.kills ?? 0;
                const savedCycle = getCycleNumber(savedKills);
                const confirmPrompt = makeText(
                    this,
                    0,
                    -28,
                    `Overwrite saved run?\n(Kills: ${savedKills}, Wave: ${savedCycle})`,
                    'clean',
                    {
                        fontSize: '14px',
                        color: colors.text,
                        align: 'center',
                        lineSpacing: 4,
                        wordWrap: { width: 320 }
                    }
                ).setOrigin(0.5);

                const confirmYesBtn = makeButton(this, -74, 40, 'Overwrite', {
                    w: 132,
                    h: 46,
                    variant: 'danger',
                    fontSize: '15px',
                    onClick: () => beginNewRun()
                });

                const confirmNoBtn = makeButton(this, 74, 40, 'Cancel', {
                    w: 132,
                    h: 46,
                    variant: 'secondary',
                    fontSize: '15px',
                    onClick: () => {
                        if (isStarting) return;
                        confirmView.setVisible(false);
                        mainView.setVisible(true);
                    }
                });

                confirmView.add([confirmPrompt, confirmYesBtn, confirmNoBtn]);
                content.add([mainView, confirmView, statusMsg]);
            }
        });
    }

    openLeaderboardPopup() {
        this.openPopup({
            title: 'LEADERBOARD',
            width: 560,
            height: 420,
            buildContent: (content, _w, _h, { isAlive, onCleanup }) => {
                const viewW = 496;
                const viewH = 276;
                const viewCenterY = 32;
                const listTopY = viewCenterY - viewH / 2;

                // Header row
                const headerBg = this.add.rectangle(0, listTopY - 18, viewW, 28, hexToInt(colors.panelFill), 0.95);
                headerBg.setStrokeStyle(1, hexToInt(colors.panelEdge), 0.35);
                const hRank = makeText(this, -viewW / 2 + 14, listTopY - 18, 'RANK', 'pixel', {
                    fontSize: '12px',
                    color: colors.muted
                }).setOrigin(0, 0.5);
                const hName = makeText(this, -viewW / 2 + 92, listTopY - 18, 'PLAYER', 'pixel', {
                    fontSize: '12px',
                    color: colors.muted
                }).setOrigin(0, 0.5);
                const hKills = makeText(this, viewW / 2 - 14, listTopY - 18, 'KILLS', 'pixel', {
                    fontSize: '12px',
                    color: colors.muted
                }).setOrigin(1, 0.5);

                // Viewport backdrop
                const viewBg = this.add.rectangle(0, viewCenterY, viewW, viewH, 0x090d16, 0.85);
                viewBg.setStrokeStyle(1, hexToInt(colors.panelEdge), 0.35);

                // Scrollable list container clipped by a world-space GeometryMask
                const listContainer = this.add.container(0, listTopY);
                const maskShape = this.make.graphics({ add: false });
                maskShape.fillStyle(0xffffff);
                maskShape.fillRect(480 - viewW / 2, 270 + listTopY, viewW, viewH);
                listContainer.setMask(maskShape.createGeometryMask());
                onCleanup(() => maskShape.destroy());

                // Scrollbar track & thumb
                const trackX = viewW / 2 - 6;
                const scrollThumb = this.add.rectangle(trackX, listTopY + 20, 4, 40, hexToInt(colors.panelEdge), 0.75)
                    .setVisible(false);

                // State overlays (loading / empty / error)
                const statusMsg = makeText(this, 0, viewCenterY - 16, 'Loading...', 'clean', {
                    fontSize: '16px',
                    color: colors.muted
                }).setOrigin(0.5);

                const retryBtn = makeButton(this, 0, viewCenterY + 34, 'Retry', {
                    w: 140,
                    h: 48,
                    variant: 'primary',
                    fontSize: '16px',
                    onClick: () => loadLeaderboard()
                }).setVisible(false);

                let scrollY = 0;
                let maxScroll = 0;
                let isDragging = false;
                let dragStartY = 0;
                let dragStartScroll = 0;

                const updateScroll = (nextY) => {
                    scrollY = Phaser.Math.Clamp(nextY, 0, maxScroll);
                    listContainer.y = listTopY - scrollY;
                    if (maxScroll > 0) {
                        const thumbH = Math.max(28, Math.round((viewH / (viewH + maxScroll)) * (viewH - 8)));
                        const usable = viewH - 8 - thumbH;
                        const pct = scrollY / maxScroll;
                        scrollThumb.setSize(4, thumbH);
                        scrollThumb.setPosition(trackX, listTopY + 4 + thumbH / 2 + pct * usable);
                        scrollThumb.setVisible(true);
                    } else {
                        scrollThumb.setVisible(false);
                    }
                };

                // Interactive zone over viewport for touch drag & wheel targeting
                const scrollZone = this.add.zone(0, viewCenterY, viewW, viewH)
                    .setInteractive();
                scrollZone.on('pointerdown', (pointer) => {
                    if (maxScroll <= 0) return;
                    isDragging = true;
                    dragStartY = pointer.y;
                    dragStartScroll = scrollY;
                });

                const onPointerMove = (pointer) => {
                    if (!isDragging || !pointer.isDown) return;
                    updateScroll(dragStartScroll - (pointer.y - dragStartY));
                };
                const onPointerUp = () => {
                    isDragging = false;
                };
                const onWheel = (pointer, _gameObjects, _dx, dy) => {
                    if (maxScroll <= 0) return;
                    const left = 480 - viewW / 2;
                    const right = 480 + viewW / 2;
                    const top = 270 + listTopY;
                    const bottom = top + viewH;
                    if (pointer.x >= left && pointer.x <= right && pointer.y >= top && pointer.y <= bottom) {
                        updateScroll(scrollY + dy * 0.5);
                    }
                };

                this.input.on('pointermove', onPointerMove);
                this.input.on('pointerup', onPointerUp);
                this.input.on('pointerupoutside', onPointerUp);
                this.input.on('wheel', onWheel);
                onCleanup(() => {
                    this.input.off('pointermove', onPointerMove);
                    this.input.off('pointerup', onPointerUp);
                    this.input.off('pointerupoutside', onPointerUp);
                    this.input.off('wheel', onWheel);
                });

                const renderEntries = (entries) => {
                    listContainer.removeAll(true);
                    const rowH = 38;
                    const clipped = entries.slice(0, 20);
                    clipped.forEach((entry, idx) => {
                        const ry = idx * rowH + rowH / 2;
                        const rowBg = this.add.rectangle(
                            0,
                            ry,
                            viewW - 14,
                            rowH - 4,
                            0x141a2b,
                            idx % 2 === 0 ? 0.72 : 0.42
                        );
                        const rank = Number.isFinite(Number(entry?.rank)) ? Number(entry.rank) : idx + 1;
                        const rankColor = rank === 1 ? colors.highlight : (rank <= 3 ? colors.text : colors.muted);
                        const rankTxt = makeText(this, -viewW / 2 + 14, ry, `#${rank}`, 'number', {
                            fontSize: '14px',
                            color: rankColor
                        }).setOrigin(0, 0.5);

                        // Render nickname strictly as plain text
                        const nickStr = String(entry?.nickname ?? '');
                        const nameTxt = makeText(this, -viewW / 2 + 92, ry, nickStr, 'clean', {
                            fontSize: '15px',
                            color: colors.text
                        }).setOrigin(0, 0.5);

                        const killsNum = Number.isFinite(Number(entry?.kills)) ? Number(entry.kills) : 0;
                        const killsTxt = makeText(this, viewW / 2 - 20, ry, String(killsNum), 'number', {
                            fontSize: '15px',
                            color: colors.highlight
                        }).setOrigin(1, 0.5);

                        listContainer.add([rowBg, rankTxt, nameTxt, killsTxt]);
                    });

                    maxScroll = Math.max(0, clipped.length * rowH - viewH);
                    updateScroll(0);
                };

                const loadLeaderboard = async () => {
                    listContainer.removeAll(true);
                    maxScroll = 0;
                    updateScroll(0);
                    retryBtn.setVisible(false);
                    statusMsg.setColor(colors.muted).setText('Loading...').setY(viewCenterY).setVisible(true);

                    const res = await getLeaderboard();
                    if (!isAlive()) return;

                    if (!res.ok) {
                        statusMsg.setColor(colors.danger).setText(res.error || 'Leaderboard is unavailable right now. Please try again later.').setY(viewCenterY - 22).setVisible(true);
                        retryBtn.setVisible(true);
                        return;
                    }

                    const entries = Array.isArray(res.data?.entries) ? res.data.entries : [];
                    if (entries.length === 0) {
                        statusMsg.setColor(colors.muted).setText('No scores yet').setY(viewCenterY).setVisible(true);
                        return;
                    }

                    statusMsg.setVisible(false);
                    renderEntries(entries);
                };

                content.add([
                    headerBg,
                    hRank,
                    hName,
                    hKills,
                    viewBg,
                    listContainer,
                    scrollZone,
                    scrollThumb,
                    statusMsg,
                    retryBtn
                ]);

                loadLeaderboard();
            }
        });
    }

    openFeedbackPopup() {
        this.openPopup({
            title: 'FEEDBACK',
            width: 500,
            height: 390,
            buildContent: (content, _w, _h, { isAlive, onCleanup }) => {
                const maxChars = 1000;
                // Game-space coordinates for the HTML textarea inside the 960x540 canvas
                const boxW = 428;
                const boxH = 152;
                const boxGameX = 480 - boxW / 2;
                const boxGameY = 172;

                const promptLabel = makeText(this, 0, -118, 'Share bugs, balance notes, or ideas', 'clean', {
                    fontSize: '13px',
                    color: colors.muted
                }).setOrigin(0.5);

                const fieldFrame = this.add.rectangle(0, (boxGameY + boxH / 2) - 270, boxW + 4, boxH + 4, 0x090d16, 0.95);
                fieldFrame.setStrokeStyle(2, hexToInt(colors.panelEdge), 0.7);

                const counterText = makeText(this, boxW / 2, 68, `0 / ${maxChars}`, 'clean', {
                    fontSize: '12px',
                    color: colors.muted
                }).setOrigin(1, 0.5);

                const statusText = makeText(this, 0, 96, '', 'clean', {
                    fontSize: '14px',
                    color: colors.text,
                    align: 'center',
                    wordWrap: { width: 440 }
                }).setOrigin(0.5);

                let isSending = false;
                let isSent = false;

                const textarea = document.createElement('textarea');
                textarea.maxLength = maxChars;
                textarea.rows = 5;
                textarea.placeholder = 'Write your feedback...';
                textarea.setAttribute('aria-label', 'Feedback message');
                Object.assign(textarea.style, {
                    position: 'fixed',
                    boxSizing: 'border-box',
                    resize: 'none',
                    outline: 'none',
                    backgroundColor: '#090d16',
                    color: colors.text,
                    border: `2px solid ${colors.panelEdge}`,
                    borderRadius: '4px',
                    fontFamily: "Inter, 'Segoe UI', Roboto, Arial, sans-serif",
                    lineHeight: '1.35',
                    zIndex: '1000',
                    margin: '0'
                });
                document.body.appendChild(textarea);

                const alignTextarea = () => {
                    const canvas = this.sys?.game?.canvas;
                    if (!canvas || !textarea.isConnected) return;
                    const rect = canvas.getBoundingClientRect();
                    if (rect.width <= 0 || rect.height <= 0) return;
                    const scaleX = rect.width / 960;
                    const scaleY = rect.height / 540;
                    textarea.style.left = `${rect.left + boxGameX * scaleX}px`;
                    textarea.style.top = `${rect.top + boxGameY * scaleY}px`;
                    textarea.style.width = `${boxW * scaleX}px`;
                    textarea.style.height = `${boxH * scaleY}px`;
                    textarea.style.fontSize = `${Math.max(12, Math.round(15 * scaleY))}px`;
                    textarea.style.padding = `${Math.max(4, Math.round(8 * scaleY))}px ${Math.max(6, Math.round(10 * scaleX))}px`;
                };

                alignTextarea();
                const alignAfterFrame = () => requestAnimationFrame(alignTextarea);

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

                const updateControls = () => {
                    const len = textarea.value.length;
                    counterText.setText(`${len} / ${maxChars}`);
                    counterText.setColor(len >= maxChars ? colors.highlight : colors.muted);
                    const hasText = textarea.value.trim().length > 0;
                    sendBtn.setEnabled(!isSending && !isSent && hasText);
                };

                const cancelBtn = makeButton(this, -88, 144, 'Cancel', {
                    w: 136,
                    h: 48,
                    variant: 'secondary',
                    fontSize: '16px',
                    onClick: () => this.closePopup()
                });

                const sendBtn = makeButton(this, 88, 144, 'Send', {
                    w: 136,
                    h: 48,
                    variant: 'primary',
                    fontSize: '16px',
                    onClick: async () => {
                        const trimmed = textarea.value.trim();
                        if (!trimmed || isSending || isSent) return;

                        isSending = true;
                        textarea.disabled = true;
                        updateControls();
                        statusText.setColor(colors.muted).setText('Sending...');

                        const res = await sendFeedback(trimmed);
                        if (!isAlive()) return;

                        isSending = false;
                        if (res.ok) {
                            isSent = true;
                            updateControls();
                            statusText.setColor(colors.success).setText('Thanks for your feedback');
                            return;
                        }

                        textarea.disabled = false;
                        updateControls();
                        statusText.setColor(colors.danger).setText(res.error || 'Feedback is unavailable right now. Please try again later.');
                    }
                });
                sendBtn.setEnabled(false);

                const onFocus = () => setPhaserKeyboardBlocked(true);
                const onBlur = () => setPhaserKeyboardBlocked(false);
                const onKeyDown = (e) => {
                    if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        this.closePopup();
                        return;
                    }
                    e.stopPropagation();
                };
                const onKeyUp = (e) => {
                    e.stopPropagation();
                };
                const onInput = () => {
                    if (textarea.value.length > maxChars) {
                        textarea.value = textarea.value.slice(0, maxChars);
                    }
                    updateControls();
                };

                textarea.addEventListener('focus', onFocus);
                textarea.addEventListener('blur', onBlur);
                textarea.addEventListener('keydown', onKeyDown);
                textarea.addEventListener('keyup', onKeyUp);
                textarea.addEventListener('input', onInput);

                this.scale.on('resize', alignAfterFrame);
                window.addEventListener('resize', alignAfterFrame);
                window.addEventListener('orientationchange', alignAfterFrame);
                window.visualViewport?.addEventListener('resize', alignAfterFrame);
                window.visualViewport?.addEventListener('scroll', alignAfterFrame);

                onCleanup(() => {
                    setPhaserKeyboardBlocked(false);
                    textarea.removeEventListener('focus', onFocus);
                    textarea.removeEventListener('blur', onBlur);
                    textarea.removeEventListener('keydown', onKeyDown);
                    textarea.removeEventListener('keyup', onKeyUp);
                    textarea.removeEventListener('input', onInput);
                    this.scale.off('resize', alignAfterFrame);
                    window.removeEventListener('resize', alignAfterFrame);
                    window.removeEventListener('orientationchange', alignAfterFrame);
                    window.visualViewport?.removeEventListener('resize', alignAfterFrame);
                    window.visualViewport?.removeEventListener('scroll', alignAfterFrame);
                    textarea.remove();
                });

                content.add([promptLabel, fieldFrame, counterText, statusText, cancelBtn, sendBtn]);
            }
        });
    }

    openRecordsPopup() {
        this.openPopup({
            title: 'RECORDS',
            width: 620,
            height: 440,
            buildContent: (content) => {
                const rec = getRecords();
                const viewW = 560;

                const formatTime = (ms) => {
                    if (!Number.isFinite(ms) || ms <= 0) return '-';
                    const totalSec = Math.floor(ms / 1000);
                    const mins = Math.floor(totalSec / 60);
                    const secs = String(totalSec % 60).padStart(2, '0');
                    return `${mins}:${secs}`;
                };

                // Totals row 1: Wins, Defeats, Endless Best
                const winsLabel = makeText(this, -260, -158, 'Wins:', 'clean', {
                    fontSize: '13px',
                    color: colors.muted
                }).setOrigin(0, 0.5);
                const winsVal = makeText(this, -218, -158, String(rec.wins), 'number', {
                    fontSize: '14px',
                    color: colors.success
                }).setOrigin(0, 0.5);

                const defeatsLabel = makeText(this, -138, -158, 'Defeats:', 'clean', {
                    fontSize: '13px',
                    color: colors.muted
                }).setOrigin(0, 0.5);
                const defeatsVal = makeText(this, -76, -158, String(rec.defeats), 'number', {
                    fontSize: '14px',
                    color: colors.danger
                }).setOrigin(0, 0.5);

                const endlessLabel = makeText(this, 10, -158, 'Endless Best:', 'clean', {
                    fontSize: '13px',
                    color: colors.muted
                }).setOrigin(0, 0.5);
                const endlessStr = rec.endlessBestKills > 0
                    ? `${rec.endlessBestKills} (Wave ${getCycleNumber(rec.endlessBestKills)})`
                    : '-';
                const endlessVal = makeText(this, 108, -158, endlessStr, 'number', {
                    fontSize: '14px',
                    color: rec.endlessBestKills > 0 ? colors.highlight : colors.muted
                }).setOrigin(0, 0.5);

                content.add([winsLabel, winsVal, defeatsLabel, defeatsVal, endlessLabel, endlessVal]);

                // Totals row 2: Highest Legacy per element
                const legLabel = makeText(this, -260, -128, 'Highest Legacy:', 'clean', {
                    fontSize: '13px',
                    color: colors.muted
                }).setOrigin(0, 0.5);
                content.add(legLabel);

                const elements = ['fire', 'water', 'wind', 'earth'];
                elements.forEach((el, idx) => {
                    const ix = -112 + idx * 96;
                    const iconKey = `icon_${el}`;
                    if (this.textures?.exists(iconKey)) {
                        const icon = this.add.image(ix, -128, iconKey).setOrigin(0.5).setDisplaySize(16, 16);
                        content.add(icon);
                    }
                    const val = Number(rec.highestLegacy?.[el] ?? 0);
                    const valTxt = makeText(this, ix + 14, -128, val > 0 ? String(val) : '-', 'number', {
                        fontSize: '14px',
                        color: val > 0 ? (colors[el] || colors.text) : colors.muted
                    }).setOrigin(0, 0.5);
                    content.add(valTxt);
                });

                // Per-level table header
                const colX = {
                    lvl: -viewW / 2 + 24,
                    stars: -viewW / 2 + 135,
                    time: -viewW / 2 + 265,
                    turns: -viewW / 2 + 390,
                    hp: viewW / 2 - 24
                };

                const headerBg = this.add.rectangle(0, -98, viewW, 24, hexToInt(colors.panelFill), 0.95);
                headerBg.setStrokeStyle(1, hexToInt(colors.panelEdge), 0.35);
                const hLvl = makeText(this, colX.lvl, -98, 'LVL', 'pixel', { fontSize: '12px', color: colors.muted }).setOrigin(0.5);
                const hStars = makeText(this, colX.stars, -98, 'STARS', 'pixel', { fontSize: '12px', color: colors.muted }).setOrigin(0.5);
                const hTime = makeText(this, colX.time, -98, 'TIME', 'pixel', { fontSize: '12px', color: colors.muted }).setOrigin(0.5);
                const hTurns = makeText(this, colX.turns, -98, 'TURNS', 'pixel', { fontSize: '12px', color: colors.muted }).setOrigin(0.5);
                const hHp = makeText(this, colX.hp, -98, 'BEST HP', 'pixel', { fontSize: '12px', color: colors.muted }).setOrigin(1, 0.5);
                content.add([headerBg, hLvl, hStars, hTime, hTurns, hHp]);

                // 10 campaign level rows
                const rowH = 26;
                const startY = -78;
                for (let i = 1; i <= 10; i++) {
                    const key = String(i);
                    const ry = startY + (i - 1) * rowH + rowH / 2;
                    const rowBg = this.add.rectangle(0, ry, viewW, rowH - 2, 0x090d16, i % 2 === 1 ? 0.72 : 0.45);

                    const stars = Number(rec.bestStars?.[key] ?? 0);
                    const timeMs = Number(rec.fastestTimeMs?.[key]);
                    const turns = Number(rec.fastestTurns?.[key]);
                    const hpPct = Number(rec.bestHpPct?.[key]);

                    const lvlTxt = makeText(this, colX.lvl, ry, String(i), 'number', {
                        fontSize: '13px',
                        color: colors.text
                    }).setOrigin(0.5);
                    const starsTxt = makeText(this, colX.stars, ry, stars > 0 ? `${stars}/3` : '-', 'number', {
                        fontSize: '13px',
                        color: stars > 0 ? colors.highlight : colors.muted
                    }).setOrigin(0.5);
                    const timeTxt = makeText(this, colX.time, ry, formatTime(timeMs), 'number', {
                        fontSize: '13px',
                        color: Number.isFinite(timeMs) && timeMs > 0 ? colors.text : colors.muted
                    }).setOrigin(0.5);
                    const turnsTxt = makeText(this, colX.turns, ry, Number.isFinite(turns) && turns > 0 ? String(turns) : '-', 'number', {
                        fontSize: '13px',
                        color: Number.isFinite(turns) && turns > 0 ? colors.text : colors.muted
                    }).setOrigin(0.5);
                    const hpTxt = makeText(this, colX.hp, ry, Number.isFinite(hpPct) && hpPct >= 0 ? `${hpPct}%` : '-', 'number', {
                        fontSize: '13px',
                        color: Number.isFinite(hpPct) && hpPct >= 0 ? colors.success : colors.muted
                    }).setOrigin(1, 0.5);

                    content.add([rowBg, lvlTxt, starsTxt, timeTxt, turnsTxt, hpTxt]);
                }
            }
        });
    }

    openSettingsPopup() {
        this.openPopup({
            title: 'SETTINGS',
            width: 500,
            height: 410,
            buildContent: (content) => {
                const inner = this.add.container(0, 14);
                content.add(inner);
                buildSettingsContent(this, inner, 460, 290, { showHeader: false });
            }
        });
    }

    openHowToPlayPopup() {
        const pages = [
            {
                heading: 'Craft Your Beam',
                icons: ['icon_fire', 'icon_water', 'icon_wind', 'icon_earth'],
                body: 'Pick a Core, then optionally a Particle.\nEach part costs coins.\nClick or tap to buy (hover or hold for details),\nthen press FIRE.'
            },
            {
                heading: 'Elemental Cycle',
                cycle: ['icon_fire', 'icon_wind', 'icon_earth', 'icon_water'],
                body: 'Fire beats Wind, Wind beats Earth,\nEarth beats Water, Water beats Fire.\n\nMatching Core and Particle elements\ngrants Resonance (1.45x damage).'
            },
            {
                heading: 'Element Reactions',
                icons: ['icon_fire', 'icon_wind', 'icon_earth', 'icon_water'],
                body: 'Mix two elements (either order) for a reaction:\nWildfire (Fire+Wind): Burn >=8 (2t) & 2x tick.\nSandstorm (Wind+Earth): 2x shield DMG & Exposed.\nMire (Earth+Water): Mired (next hit -50%).\nSteam (Water+Fire): Cleanse hero & Scalded (2t).\n(Fire+Earth and Water+Wind have none.)'
            },
            {
                heading: 'Status Effects',
                icons: ['icon_fire', 'icon_earth', 'icon_water', 'icon_wind'],
                body: 'Burn: high damage over 2 turns.\nPoison: stacks (3 enemy / 2 hero), -50% healing.\nRegen: heals each turn (no Ward).\nExposed: -20% shield absorb • Mired: next hit 50%.\nScalded: blocks shield gain, regen & leech.\nHover (or hold on touch) status icons for details.'
            },
            {
                heading: 'Reroll & Charge',
                icons: ['icon_wind', 'icon_fire'],
                body: 'Reroll swaps shop options (up to 3/turn).\nCharge gives up this turn to power up\nyour next beam, soften incoming hits,\nand raise your coin cap.'
            },
            {
                heading: 'Legacy',
                icons: ['icon_earth', 'icon_water'],
                body: 'Using one Core element repeatedly builds\nits Legacy damage bonus.'
            }
        ];

        let pageIdx = 0;

        this.openPopup({
            title: 'HOW TO PLAY',
            width: 580,
            height: 404,
            buildContent: (content) => {
                const headingText = makeText(this, 0, -112, '', 'pixel', {
                    fontSize: '18px',
                    color: colors.highlight
                }).setOrigin(0.5);

                const iconRow = this.add.container(0, -68);

                const bodyText = makeText(this, 0, 16, '', 'clean', {
                    fontSize: '15px',
                    color: colors.text,
                    align: 'center',
                    lineSpacing: 6,
                    wordWrap: { width: 500 }
                }).setOrigin(0.5);

                const pageLabel = makeText(this, 0, 122, '', 'clean', {
                    fontSize: '14px',
                    color: colors.muted
                }).setOrigin(0.5);

                const backBtn = makeButton(this, -140, 122, 'Back', {
                    w: 120,
                    h: 48,
                    variant: 'secondary',
                    fontSize: '16px',
                    onClick: () => {
                        if (pageIdx > 0) {
                            pageIdx -= 1;
                            renderPage();
                        }
                    }
                });

                const nextBtn = makeButton(this, 140, 122, 'Next', {
                    w: 120,
                    h: 48,
                    variant: 'primary',
                    fontSize: '16px',
                    onClick: () => {
                        if (pageIdx < pages.length - 1) {
                            pageIdx += 1;
                            renderPage();
                        }
                    }
                });

                const creditsLine = makeText(
                    this,
                    0,
                    168,
                    'Audio: kaazoom, NickPanek, RibhavAgrawal, chisper (Pixabay) • leohpaz (CC-BY 4.0) • Kenney (CC0)',
                    'clean',
                    {
                        fontSize: '11px',
                        color: colors.muted,
                        align: 'center',
                        wordWrap: { width: 540 }
                    }
                ).setOrigin(0.5);

                const renderPage = () => {
                    const p = pages[pageIdx];
                    headingText.setText(p.heading);
                    bodyText.setText(p.body);
                    pageLabel.setText(`${pageIdx + 1} / ${pages.length}`);
                    backBtn.setEnabled(pageIdx > 0);
                    nextBtn.setEnabled(pageIdx < pages.length - 1);

                    iconRow.removeAll(true);
                    if (p.cycle) {
                        const step = 76;
                        const startX = -((p.cycle.length - 1) * step) / 2;
                        p.cycle.forEach((key, idx) => {
                            const ix = startX + idx * step;
                            if (this.textures?.exists(key)) {
                                const img = this.add.image(ix, 0, key).setOrigin(0.5).setDisplaySize(28, 28);
                                iconRow.add(img);
                            }
                            if (idx < p.cycle.length - 1) {
                                const arrow = makeText(this, ix + step / 2, 0, '>', 'pixel', {
                                    fontSize: '16px',
                                    color: colors.highlight
                                }).setOrigin(0.5);
                                iconRow.add(arrow);
                            }
                        });
                    } else if (p.icons) {
                        const step = 44;
                        const startX = -((p.icons.length - 1) * step) / 2;
                        p.icons.forEach((key, idx) => {
                            if (this.textures?.exists(key)) {
                                const img = this.add.image(startX + idx * step, 0, key)
                                    .setOrigin(0.5)
                                    .setDisplaySize(28, 28);
                                iconRow.add(img);
                            }
                        });
                    }
                };

                content.add([headingText, iconRow, bodyText, pageLabel, backBtn, nextBtn, creditsLine]);
                renderPage();
            }
        });
    }

    create() {
        audioManager.setDucked(false);
        audioManager.playMusic(this, 'menu_theme');
        this.input.setTopOnly(true);
        this.cameras.main.setBounds(0, 0, 1920, 540);
        this.wasPortrait = this.isPortrait();

        if (this.wasPortrait) {
            this.rotateMsg();
        } else {
            this.startUI();
        }

        const onEsc = () => {
            if (this.activePopup) {
                this.closePopup();
            }
        };
        this.input.keyboard?.on('keydown-ESC', onEsc);

        const onResize = () => {
            const nowPortrait = this.isPortrait();
            if (nowPortrait !== this.wasPortrait) {
                this.scene.restart({
                    startAtLevels: false,
                    cloudsFarX: this.cloudsFar?.tilePositionX ?? this.initCloudsFarX,
                    cloudsNearX: this.cloudsNear?.tilePositionX ?? this.initCloudsNearX
                });
                return;
            }
            refreshCleanTexts(this);
        };
        this.scale.on('resize', onResize);
        if (typeof window !== 'undefined') {
            window.addEventListener('resize', onResize);
            window.addEventListener('orientationchange', onResize);
        }

        const onProgressReset = () => this.refreshEndlessButtonState();
        this.events.on('progress-reset', onProgressReset);

        this.events.once('shutdown', () => {
            this.closePopup();
            this.events.off('progress-reset', onProgressReset);
            this.input.keyboard?.off('keydown-ESC', onEsc);
            this.scale.off('resize', onResize);
            if (this.onFullscreenChange) {
                this.scale.off('enterfullscreen', this.onFullscreenChange);
                this.scale.off('leavefullscreen', this.onFullscreenChange);
                this.onFullscreenChange = null;
            }
            if (typeof window !== 'undefined') {
                window.removeEventListener('resize', onResize);
                window.removeEventListener('orientationchange', onResize);
            }
        });

        if (this.startAtLevels && !this.wasPortrait) {
            this.isTransitioning = true;
            this.cameras.main.scrollX = 960;
            this.startUiElements?.forEach(el => el.setAlpha(0));
            this.startButtons?.forEach(b => b.setEnabled(false));
            this.tweens.add({
                targets: this.startUiElements,
                alpha: 1,
                delay: 320,
                duration: 320,
                ease: 'Sine.easeIn'
            });
            this.cameras.main.once('camerapancomplete', () => {
                this.isTransitioning = false;
                this.startButtons?.forEach(b => b.setEnabled(true));
            });
            this.cameras.main.pan(480, 270, 800, 'Cubic.easeInOut');
        }
    }

    update(time, delta) {
        const dt = Math.min(delta, 100) * 0.001;
        if (this.cloudsFar) {
            this.cloudsFar.tilePositionX += 3.5 * dt;
        }
        if (this.cloudsNear) {
            this.cloudsNear.tilePositionX += 7.0 * dt;
        }
        if (this.groundMist) {
            this.groundMist.setUniform('scrollOffset.value', time * 0.015);
        }
        this.levelsBackdrop?.update(time, delta);
    }
}
