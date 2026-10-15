import Phaser from "phaser";

export default class Healthbar {
    constructor(scene, x, y, width, height, maxHP) {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;

        this.maxHP = maxHP;
        this.currentHP = maxHP;
        this.graphics = scene.add.graphics();
        this.tween = null;
        this.draw();
    }

    draw() {
        if (!this.graphics || !this.graphics.active) return;
        this.graphics.clear();

        this.graphics.fillStyle(0xff0000);
        this.graphics.fillRect(this.x, this.y, this.width, this.height);

        const hpWidth = (this.currentHP / this.maxHP) * this.width;
        this.graphics.fillStyle(0x00ff00);
        this.graphics.fillRect(this.x, this.y, hpWidth, this.height);

        this.graphics.lineStyle(2, 0xffffff);
        this.graphics.strokeRect(this.x, this.y, this.width, this.height);
    }

    setHP(value, duration = 1900) {
        if (!this.graphics || !this.graphics.active) return;
        const newHP = Phaser.Math.Clamp(value, 0, this.maxHP);
        if (this.tween) {
            this.tween.stop();
            if (this.scene && this.scene.tweens) this.scene.tweens.remove(this.tween);
            this.tween = null;
        }

        this.tween = this.scene.tweens.add({
            targets: this,
            currentHP: newHP,
            duration: duration,
            onUpdate: () => {
                if (this.graphics && this.graphics.active) {
                    this.draw();
                }
            },
            onComplete: () => {
                this.tween = null;
            }
        });
    }

    takeDamage(amount) {
        this.setHP(this.currentHP - amount);
    }

    destroy() {
        if (this.tween) {
            this.tween.stop();
            if (this.scene && this.scene.tweens) this.scene.tweens.remove(this.tween);
            this.tween = null;
        }
        if (this.scene && this.scene.tweens) {
            this.scene.tweens.killTweensOf(this);
        }
        if (this.graphics) {
            this.graphics.destroy();
            this.graphics = null;
        }
    }
}