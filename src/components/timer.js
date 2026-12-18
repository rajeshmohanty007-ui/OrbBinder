import Phaser from "phaser";
import { getSetting } from "../ui/settings.js";

export default class Timer extends Phaser.GameObjects.Graphics {
    constructor(scene, x, y, width, height, duration, color = 0xffd27a, onComplete = () => { }) {
        super(scene, { x, y });
        this.scene = scene;
        this.duration = duration;
        this.width = width;
        this.height = height;
        this.color = color;
        this.onComplete = onComplete;
        this.timer = 0;
        this.running = false;
        this.pulseTime = 0;

        this.scene.add.existing(this);
        this.setDepth(5);
        this.setVisible(false);
    }

    start() {
        this.running = true;
        this.setVisible(true);
        this.draw();
    }

    stop() {
        this.hide();
    }

    hide() {
        this.running = false;
        this.timer = 0;
        this.pulseTime = 0;
        this.setAlpha(1);
        this.setVisible(false);
        super.clear();
    }

    clear() {
        this.hide();
    }

    restart() {
        this.timer = 0;
        this.pulseTime = 0;
        this.running = true;
        this.setAlpha(1);
        this.setVisible(true);
        this.draw();
    }

    update(time, delta) {
        if (!this.running) return;
        this.timer += delta;
        this.pulseTime += delta;
        this.draw();
        if (this.timer >= this.duration) {
            this.hide();
            this.onComplete();
        }
    }

    draw() {
        super.clear();
        const remaining = Math.max(0, this.duration - this.timer);
        const pct = this.duration > 0 ? remaining / this.duration : 0;

        // Track background + stone border
        this.fillStyle(0x0b101d, 0.95);
        this.fillRoundedRect(-2, -2, this.width + 4, this.height + 4, 3);
        this.lineStyle(1, 0x2b3654, 1);
        this.strokeRoundedRect(-2, -2, this.width + 4, this.height + 4, 3);

        // Color ramp: yellow -> orange -> red
        let barColor = 0xffd27a;
        if (pct <= 0.25 || remaining <= 3000) {
            barColor = 0xe0483e;
        } else if (pct <= 0.5) {
            barColor = 0xff8c2b;
        }

        // Pulse alpha in the final 3 seconds unless reduceFlashing is active
        let fillAlpha = 1;
        if (remaining <= 3000 && !getSetting("reduceFlashing")) {
            fillAlpha = 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(this.pulseTime * 0.014));
        }

        const fillW = Math.max(0, this.width * pct);
        if (fillW > 0) {
            this.fillStyle(barColor, fillAlpha);
            this.fillRoundedRect(0, 0, fillW, this.height, 2);
        }
    }

    destroy() {
        this.hide();
        super.destroy();
    }
}
