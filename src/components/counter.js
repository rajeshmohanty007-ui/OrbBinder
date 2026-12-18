import Phaser from "phaser";
import { textStyles } from "../ui/theme.js";

export default class counter {
    constructor(scene, x, y, name, value) {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.name = name;
        this.value = value;
        this.textObject = scene.add.text(x, y, name + ": " + value, textStyles.SMALL);
        this.tween = null;
    }

    setValue(value, duration = 300) {
        if (!this.textObject || !this.textObject.active) return;
        if (this.tween) {
            this.tween.stop();
            this.scene.tweens.remove(this.tween);
            this.tween = null;
        }
        this.tween = this.scene.tweens.add({
            targets: this,
            value: value,
            duration: duration,
            ease: 'Linear',
            onUpdate: () => {
                if (this.textObject && this.textObject.active && this.textObject.scene) {
                    this.textObject.setText(this.name + ": " + Math.floor(this.value));
                }
            },
            onComplete: () => {
                this.tween = null;
            }
        });
    }

    destroy() {
        if (this.tween) {
            this.tween.stop();
            if (this.scene && this.scene.tweens) {
                this.scene.tweens.remove(this.tween);
            }
            this.tween = null;
        }
        if (this.scene && this.scene.tweens) {
            this.scene.tweens.killTweensOf(this);
        }
        if (this.textObject) {
            this.textObject.destroy();
            this.textObject = null;
        }
    }
}