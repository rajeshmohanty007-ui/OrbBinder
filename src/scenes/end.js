import Phaser from "phaser";
export default class EndScene extends Phaser.Scene {
    constructor() {
        super('EndScene');
    }
    init(data) {
        if (typeof data === 'string') {
            this.end = data;
            this.level = undefined;
        } else {
            this.end = data?.status;
            this.level = data?.level;
        }
    }
    goToStart() {
        this.scene.stop('GameScene');
        this.scene.stop('uiScene');
        this.scene.start('StartScene');
    }
    win() {
        const clearedLevel = Number(this.level);
        const savedLevel = Number(localStorage.getItem("level"));
        const currentSaved = Number.isFinite(savedLevel) ? savedLevel : 0;
        if (Number.isFinite(clearedLevel) && clearedLevel > currentSaved) {
            localStorage.setItem("level", clearedLevel);
        }

        this.shade = this.add.rectangle(480, 270, 960, 540, 0x000000, 0.6);
        this.panel = this.add.rectangle(480, 270, 500, 250, 0x4f4fff);
        this.panel.setOrigin(0.5);

        this.title = this.add.text(480, 220, 'LEVEL CLEARED', { fontSize: 32, fontStyle: 'bold' });
        this.title.setOrigin(0.5);

        this.restart = this.add.rectangle(480, 320, 460, 50, 0x44ff44);
        this.restart.setOrigin(0.5);
        this.restart.setInteractive({ useHandCursor: true });
        this.restart.on('pointerdown', () => {
            this.goToStart();
        });
        this.back = this.add.text(480, 320, 'Back to Menu', { fontSize: 32, color: '#000000' });
        this.back.setOrigin(0.5);
        this.back.setInteractive({ useHandCursor: true });
        this.back.on('pointerdown', () => {
            this.goToStart();
        });
    }
    lose() {
        this.shade = this.add.rectangle(480, 270, 960, 540, 0x000000, 0.6);
        this.panel = this.add.rectangle(480, 270, 500, 250, 0xff0000);
        this.panel.setOrigin(0.5);

        this.title = this.add.text(480, 220, 'GAME OVER', { fontSize: 32, fontStyle: 'bold' });
        this.title.setOrigin(0.5);

        this.restart = this.add.rectangle(480, 320, 460, 50, 0xff4444);
        this.restart.setOrigin(0.5);
        this.restart.setInteractive({ useHandCursor: true });
        this.restart.on('pointerdown', () => {
            this.goToStart();
        });
        this.back = this.add.text(480, 320, 'Back to Menu', { fontSize: 32, color: '#ffffff' });
        this.back.setOrigin(0.5);
        this.back.setInteractive({ useHandCursor: true });
        this.back.on('pointerdown', () => {
            this.goToStart();
        });
    }
    create() {
        if (this.end === 'win') {
            this.win();
        } else {
            this.lose();
        }
    }
}