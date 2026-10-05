export default class FeedText {
    constructor(scene, x, y) {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.container = this.scene.add.container(x, y);
    }

    showFeed(textValue, color) {
        const offset = this.container.getAll().length * 24;
        const text = this.scene.add.text(0, offset, textValue, { fontSize: 16, fontStyle: 'bold', fontFamily: 'Orbitron', color: color });
        this.container.add(text);

        this.scene.tweens.add({
            targets: text,
            delay: 1000,
            y: text.y - 50,
            alpha: 0,
            duration: 1000,
            onComplete: () => {
                text.destroy();
            }
        });
    }

    AddDamage(textValue) {
        this.showFeed(textValue, '#ff0000');
    }

    AddHealing(healing) {
        this.showFeed(healing, '#00ff00');
    }
}
