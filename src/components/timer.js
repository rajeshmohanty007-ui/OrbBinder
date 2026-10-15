import Phaser from "phaser";

export default class Timer extends Phaser.GameObjects.Graphics {
    constructor(scene, x, y, width, height, duration, color = 0x000000, onComplete = () => { }) {
        super(scene, { x, y });
        this.scene = scene;
        this.duration = duration;
        this.width = width;
        this.height = height;
        this.color = color;
        this.onComplete = onComplete;
        this.timer = 0;
        this.running = false;

        this.scene.add.existing(this);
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
        this.setVisible(false);
        super.clear();
    }

    clear() {
        this.hide();
    }

    restart() {
        this.timer = 0;
        this.running = true;
        this.setVisible(true);
        this.draw();
    }

    update(time, delta) {
        if (!this.running) return;
        this.timer += delta;
        this.draw();
        if (this.timer >= this.duration) {
            this.hide();
            this.onComplete();
        }
    }

    draw() {
        super.clear();
        this.fillStyle(this.color, 1);
        this.fillRect(0, 0, this.width * (1 - (this.timer / this.duration)), this.height);
    }

    destroy() {
        this.hide();
        super.destroy();
    }
}