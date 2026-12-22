import Phaser from "phaser";
import { colors, hexToInt, makeText } from "../ui/theme.js";
import { isTouch } from "../utils/device.js";

/**
 * Shared resource bar component for HP and SP (player & enemy).
 * Supports thick/thin heights, centered numeric label inside the bar,
 * and left-to-right or mirrored right-to-left fill.
 */
export class ResourceBar {
    constructor(scene, x, y, width, height, maxVal, opts = {}) {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.maxVal = Math.max(1, maxVal || 1);
        this.currentVal = Math.max(0, maxVal ?? 0);

        this.fillColor = opts.fillColor ?? hexToInt(colors.success);
        this.bgColor = opts.bgColor ?? 0x0b101d;
        this.borderColor = opts.borderColor ?? hexToInt(colors.panelEdge);
        this.mirror = Boolean(opts.mirror);
        this.showText = opts.showText !== false;
        this.showMax = Boolean(opts.showMax);
        this.fontSize = opts.fontSize ?? Math.max(isTouch ? 13 : 10, Math.min(14, Math.round(height * 0.68)));

        this.graphics = scene.add.graphics();
        this.labelText = null;
        if (this.showText) {
            this.labelText = makeText(scene, x + width / 2, y + height / 2, "", "number", {
                fontSize: `${this.fontSize}px`,
                fontStyle: "bold",
                color: colors.text,
                stroke: "#090d16",
                strokeThickness: 3,
                shadow: { offsetX: 0, offsetY: 1, color: "#050810", blur: 0, fill: true }
            }).setOrigin(0.5);
        }

        this.tween = null;
        this.draw();
    }

    setLayout(x, y, width, height) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        if (this.labelText?.active) {
            this.labelText.setPosition(x + width / 2, y + height / 2);
        }
        this.draw();
    }

    setDepth(depth) {
        this.graphics?.setDepth(depth);
        this.labelText?.setDepth(depth + 0.1);
        return this;
    }

    setVisible(visible) {
        this.graphics?.setVisible(visible);
        this.labelText?.setVisible(visible);
        return this;
    }

    draw() {
        if (!this.graphics || !this.graphics.active) return;
        this.graphics.clear();

        const pct = Phaser.Math.Clamp(this.currentVal / Math.max(1, this.maxVal), 0, 1);
        const fillW = Math.round(pct * this.width);

        this.graphics.fillStyle(this.bgColor, 0.95);
        this.graphics.fillRect(this.x, this.y, this.width, this.height);

        if (fillW > 0) {
            this.graphics.fillStyle(this.fillColor, 1);
            const fillX = this.mirror ? (this.x + this.width - fillW) : this.x;
            this.graphics.fillRect(fillX, this.y, fillW, this.height);
        }

        this.graphics.lineStyle(1.5, this.borderColor, 0.85);
        this.graphics.strokeRect(this.x, this.y, this.width, this.height);

        if (this.labelText?.active) {
            const valInt = Math.max(0, Math.round(this.currentVal));
            const maxInt = Math.max(0, Math.round(this.maxVal));
            this.labelText.setText(this.showMax ? `${valInt}/${maxInt}` : `${valInt}`);
            this.labelText.setPosition(this.x + this.width / 2, this.y + this.height / 2);
        }
    }

    setValue(value, duration = 600) {
        if (!this.graphics || !this.graphics.active) return;
        const target = Phaser.Math.Clamp(value, 0, this.maxVal);
        if (this.tween) {
            this.tween.stop();
            this.scene?.tweens?.remove(this.tween);
            this.tween = null;
        }
        if (duration <= 0 || !this.scene?.tweens) {
            this.currentVal = target;
            this.draw();
            return;
        }
        this.tween = this.scene.tweens.add({
            targets: this,
            currentVal: target,
            duration,
            ease: "Sine.easeOut",
            onUpdate: () => {
                if (this.graphics && this.graphics.active) {
                    this.draw();
                }
            },
            onComplete: () => {
                this.currentVal = target;
                this.draw();
                this.tween = null;
            }
        });
    }

    destroy() {
        if (this.tween) {
            this.tween.stop();
            this.scene?.tweens?.remove(this.tween);
            this.tween = null;
        }
        this.scene?.tweens?.killTweensOf(this);
        if (this.graphics) {
            this.graphics.destroy();
            this.graphics = null;
        }
        if (this.labelText) {
            this.labelText.destroy();
            this.labelText = null;
        }
    }
}

export default class Healthbar extends ResourceBar {
    constructor(scene, x, y, width, height, maxHP, opts = {}) {
        super(scene, x, y, width, height, maxHP, {
            fillColor: hexToInt(colors.success),
            bgColor: 0x161214,
            borderColor: hexToInt(colors.panelEdge),
            showText: true,
            showMax: true,
            ...opts
        });
    }

    get maxHP() { return this.maxVal; }
    set maxHP(v) { this.maxVal = Math.max(1, v || 1); }
    get currentHP() { return this.currentVal; }
    set currentHP(v) { this.currentVal = v; }

    setHP(value, duration = 600) {
        this.setValue(value, duration);
    }

    takeDamage(amount) {
        this.setHP(this.currentVal - amount);
    }
}