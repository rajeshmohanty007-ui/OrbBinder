import Phaser from "phaser";
import { colors, hexToInt } from "../ui/theme.js";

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

        this.graphics.fillStyle(0x1e1318, 0.95);
        this.graphics.fillRect(this.x, this.y, this.width, this.height);

        const hpWidth = (this.currentHP / this.maxHP) * this.width;
        this.graphics.fillStyle(hexToInt(colors.success), 1);
        this.graphics.fillRect(this.x, this.y, hpWidth, this.height);

        this.graphics.lineStyle(1.5, hexToInt(colors.panelEdge), 0.75);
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