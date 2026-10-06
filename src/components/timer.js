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
    }
    start() {
        this.running = true;
    }
    stop() {
        this.running = false;
    }
    update(time, delta) {
        if (this.running) {
            this.timer += delta;
            this.draw();
            if (this.timer >= this.duration) {
                this.timer = 0;
                this.running = false;
                this.onComplete();
            }
        }
    }
    draw() {
        super.clear();
        this.fillStyle(this.color, 1);
        this.fillRect(0, 0, this.width * (1 - (this.timer / this.duration)), this.height);
    }
    destroy() {
        super.destroy();
    }
    clear() {
        this.timer = 0;
        this.running = false;
    }
    restart() {
        this.timer = 0;
        this.running = true;
    }

}