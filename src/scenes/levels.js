import Phaser from "phaser";
import { getLevel } from "../data/levelLoader.js";

export default class LevelsScene extends Phaser.Scene {
    constructor() {
        super('LevelsScene');
    }

    create() {
        // Background image (loaded in StartScene)
        const bg = this.add.image(480, 270, 'bg');
        bg.setOrigin(0.5);
        bg.setDisplaySize(960, 540);

        // Dark overlay for readability
        const shade = this.add.rectangle(480, 270, 960, 540, 0x000000, 0.6);

        // Title
        const title = this.add.text(480, 81, 'SELECT LEVEL', {
            fontFamily: 'Arial',
            fontSize: '42px',
            fontWeight: 'bold',
            color: '#ffd700',
            align: 'center'
        }).setOrigin(0.5);

        // Back Button
        const backBtn = this.add.image(60, 60, 'back');
        backBtn.setDisplaySize(48, 54);
        backBtn.setOrigin(0.5);
        backBtn.setInteractive({ useHandCursor: true });
        backBtn.on('pointerdown', () => {
            this.scene.start('StartScene');
        });

        // 2x5 Grid for Levels 1 to 10
        const cols = 5;
        const startX = 200; // Centering the 5 columns (step = 140, 480 - 2 * 140)
        const startY = 243;
        const stepX = 140;
        const stepY = 140;

        const parsedLevel = Number(localStorage.getItem("level"));
        const currentLevel = Number.isFinite(parsedLevel) ? parsedLevel : 0;

        for (let i = 1; i <= 10; i++) {
            const col = (i - 1) % cols;
            const row = Math.floor((i - 1) / cols);
            const x = startX + col * stepX;
            const y = startY + row * stepY;

            const isUnlocked = i <= (Number(currentLevel) + 1);

            // Level Button Container
            const btnBg = this.add.rectangle(x, y, 100, 100, isUnlocked ? 0x1a2b5c : 0x202020, 0.9);

            if (isUnlocked) {
                btnBg.setStrokeStyle(3, 0xffd700);
            } else {
                btnBg.setStrokeStyle(3, 0x202020);
            }

            const btnText = this.add.text(x, y, i.toString(), {
                fontFamily: 'Arial',
                fontSize: '32px',
                fontWeight: 'bold',
                color: '#ffffff'
            }).setOrigin(0.5);

            // Interactivity for levels
            btnBg.setInteractive({ useHandCursor: true });


            btnBg.on('pointerdown', (pointer) => {
                if (!isUnlocked) {
                    this.showLockedFeedback(pointer.x, pointer.y);
                    return;
                }
                const levelData = getLevel(i);
                this.scene.start('GameScene', { level: i, levelData });
            });

            btnBg.on('pointerover', () => {
                if (isUnlocked) {
                    btnBg.setFillStyle(0x2a3d7c);
                    btnBg.setScale(1.05);
                    btnText.setScale(1.05);
                }
            });

            btnBg.on('pointerout', () => {
                if (isUnlocked) {
                    btnBg.setFillStyle(0x1a2b5c);
                    btnBg.setScale(1);
                    btnText.setScale(1);
                }
            });
        }
    }

    showLockedFeedback(x, y) {
        const feedback = this.add.text(x, y - 65, 'Locked!', {
            fontFamily: 'Arial',
            fontSize: '16px',
            color: '#ff4444',
            fontWeight: 'bold'
        }).setOrigin(0.5);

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
