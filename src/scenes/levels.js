import Phaser from "phaser";
import { getLevel, getLevelRules, levels } from "../data/levelLoader.js";
import LevelsBackdrop from "../systems/LevelsBackdrop.js";
import { getRecords } from "../ui/records.js";
import { makeButton } from "../ui/uiKit.js";
import { colors, makeText } from "../ui/theme.js";
import audioManager from "../systems/audioManager.js";

export default class LevelsScene extends Phaser.Scene {
    constructor() {
        super('LevelsScene');
    }

    init(data) {
        this.fromPan = Boolean(data?.fromPan);
        this.initCloudsFarX = data?.cloudsFarX ?? 0;
        this.initCloudsNearX = data?.cloudsNearX ?? 0;
    }

    create() {
        audioManager.playMusic(this, 'menu_theme');
        // Dynamic nocturnal ruins environment matching StartScene
        this.backdrop = new LevelsBackdrop(this, { offsetX: 0, createClouds: true });
        if (this.backdrop.cloudsFar) {
            this.backdrop.cloudsFar.tilePositionX = this.initCloudsFarX;
        }
        if (this.backdrop.cloudsNear) {
            this.backdrop.cloudsNear.tilePositionX = this.initCloudsNearX;
        }

        // Subtle atmospheric shade for stone tablet legibility
        const shade = this.add.rectangle(480, 270, 960, 540, 0x050914, 0.34);
        shade.setDepth(5);

        const uiLayer = this.add.container(0, 0);
        uiLayer.setDepth(10);

        // Stone-carved header
        const title = this.add.text(480, 81, 'SELECT LEVEL', {
            fontFamily: 'Arial',
            fontSize: '38px',
            fontWeight: 'bold',
            color: '#e8f6ff',
            stroke: '#0b1020',
            strokeThickness: 6,
            shadow: { offsetX: 0, offsetY: 4, color: '#050914', blur: 4, fill: true },
            align: 'center'
        }).setOrigin(0.5);
        uiLayer.add(title);

        // Stone Back Button (smoothly pans back left to StartScene)
        const backBtn = this.add.image(60, 60, 'back');
        backBtn.setDisplaySize(48, 54);
        backBtn.setOrigin(0.5);
        backBtn.setInteractive({ useHandCursor: true });
        backBtn.on('pointerover', () => {
            backBtn.setScale(1.08);
            backBtn.setTint(0xe8f6ff);
        });
        backBtn.on('pointerout', () => {
            backBtn.setScale(1);
            backBtn.clearTint();
        });
        backBtn.on('pointerdown', () => {
            audioManager.playSfx(this, 'ui_click');
            backBtn.disableInteractive();
            this.tweens.add({
                targets: [uiLayer, shade],
                alpha: 0,
                duration: 200,
                ease: 'Sine.easeOut',
                onComplete: () => {
                    this.scene.start('StartScene', {
                        startAtLevels: true,
                        cloudsFarX: this.backdrop?.cloudsFar?.tilePositionX ?? 0,
                        cloudsNearX: this.backdrop?.cloudsNear?.tilePositionX ?? 0
                    });
                }
            });
        });
        uiLayer.add(backBtn);

        // 2x5 Grid for Levels 1 to 10 using stone tablets & lock stones
        const cols = 5;
        const startX = 200;
        const startY = 243;
        const stepX = 140;
        const stepY = 140;

        let currentLevel = 0;
        try {
            const parsedLevel = Number(localStorage.getItem("level"));
            if (Number.isFinite(parsedLevel)) {
                currentLevel = parsedLevel;
            }
        } catch {
            currentLevel = 0;
        }
        const records = getRecords();

        for (let i = 1; i <= 10; i++) {
            const col = (i - 1) % cols;
            const row = Math.floor((i - 1) / cols);
            const x = startX + col * stepX;
            const y = startY + row * stepY;

            const isUnlocked = i <= (Number(currentLevel) + 1);

            const tile = this.add.container(x, y);
            const stoneKey = isUnlocked ? 'levelStone' : 'levelLockStone';
            const stoneSprite = this.add.image(0, 0, stoneKey);
            stoneSprite.setDisplaySize(88, 99);
            stoneSprite.setOrigin(0.5);
            if (!isUnlocked) {
                stoneSprite.setTint(0xc6d0e0);
            }
            tile.add(stoneSprite);

            if (isUnlocked) {
                const btnText = this.add.text(0, -1, i.toString(), {
                    fontFamily: 'Arial',
                    fontSize: '28px',
                    fontWeight: 'bold',
                    color: '#e8f6ff',
                    stroke: '#0b1020',
                    strokeThickness: 5,
                    shadow: { offsetX: 0, offsetY: 2, color: '#0b1020', blur: 0, fill: true }
                }).setOrigin(0.5);
                tile.add(btnText);

                const earnedStars = Math.max(0, Math.min(3, Number(records.bestStars?.[String(i)] ?? 0)));
                for (let s = 0; s < 3; s++) {
                    const sx = (s - 1) * 18;
                    const offStar = this.add.image(sx, 58, 'star_off').setDisplaySize(16, 16);
                    tile.add(offStar);
                    if (s < earnedStars) {
                        const onStar = this.add.image(sx, 58, 'star_on').setDisplaySize(16, 16);
                        tile.add(onStar);
                    }
                }
            } else {
                const lockLabel = this.add.text(0, 32, i.toString(), {
                    fontFamily: 'Arial',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    color: '#9aa8bc',
                    stroke: '#0b1020',
                    strokeThickness: 3
                }).setOrigin(0.5);
                tile.add(lockLabel);
            }

            stoneSprite.setInteractive({ useHandCursor: isUnlocked });

            stoneSprite.on('pointerdown', (pointer) => {
                if (!isUnlocked) {
                    audioManager.playSfx(this, 'ui_error');
                    this.tweens.add({
                        targets: tile,
                        x: { from: x - 4, to: x + 4 },
                        duration: 45,
                        yoyo: true,
                        repeat: 3,
                        onComplete: () => {
                            tile.x = x;
                        }
                    });
                    this.showLockedFeedback(pointer.x, pointer.y);
                    return;
                }
                audioManager.playSfx(this, 'ui_click');
                const levelData = getLevel(i);
                this.scene.start('GameScene', { level: i, levelData });
            });

            stoneSprite.on('pointerover', () => {
                if (isUnlocked) {
                    tile.setScale(1.07);
                    stoneSprite.setTint(0xe8f6ff);
                }
            });

            stoneSprite.on('pointerout', () => {
                if (isUnlocked) {
                    tile.setScale(1);
                    stoneSprite.clearTint();
                }
            });

            uiLayer.add(tile);
        }

        // Replay Tutorial buttons driven by level JSON rules.tutorialId
        const tutorialLevels = Object.keys(levels)
            .map(Number)
            .filter(lv => Boolean(getLevelRules(lv)?.tutorialId))
            .sort((a, b) => a - b);
        if (tutorialLevels.length > 0) {
            const totalW = tutorialLevels.length * 96 - 20;
            const startRx = Math.round(480 - totalW / 2 + 52);
            const replayLabel = makeText(this, startRx - 54, 492, 'Replay Tutorial:', 'clean', {
                fontSize: '14px',
                fontStyle: 'bold',
                color: colors.highlight
            }).setOrigin(1, 0.5);
            uiLayer.add(replayLabel);
            tutorialLevels.forEach((lv, idx) => {
                const unlocked = lv <= (Number(currentLevel) + 1);
                const rBtn = makeButton(this, startRx + idx * 96, 492, `L${lv}`, {
                    w: 76,
                    h: 40,
                    variant: 'secondary',
                    fontSize: '14px',
                    onClick: () => {
                        if (!unlocked) return;
                        const levelData = getLevel(lv);
                        this.scene.start('GameScene', { level: lv, levelData, replayTutorial: true });
                    }
                });
                rBtn.setEnabled(unlocked);
                uiLayer.add(rBtn);
            });
        }

        if (this.fromPan) {
            uiLayer.setAlpha(0);
            shade.setAlpha(0);
            this.tweens.add({
                targets: uiLayer,
                alpha: 1,
                duration: 240,
                ease: 'Sine.easeOut'
            });
            this.tweens.add({
                targets: shade,
                alpha: 0.34,
                duration: 240,
                ease: 'Sine.easeOut'
            });
        }
    }

    update(time, delta) {
        this.backdrop?.update(time, delta);
    }

    showLockedFeedback(x, y) {
        const feedback = this.add.text(x, y - 65, 'Locked!', {
            fontFamily: 'Arial',
            fontSize: '16px',
            color: '#ff6666',
            stroke: '#0b1020',
            strokeThickness: 4,
            fontWeight: 'bold'
        }).setOrigin(0.5);
        feedback.setDepth(20);

        this.tweens.add({
            targets: feedback,
            y: y - 85,
            alpha: 0,
            duration: 800,
            onComplete: () => {
                feedback.destroy();
            }
        });
    }
}
