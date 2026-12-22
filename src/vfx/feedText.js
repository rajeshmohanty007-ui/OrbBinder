import { delay } from "../utils/delay";
import { makeText } from "../ui/theme.js";

export default class FeedText {
    constructor(scene, x, y) {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.container = this.scene.add.container(x, y);
    }

    async showFeed(textValue, color) {
        const offset = this.container.getAll().length * 22;
        const text = makeText(this.scene, 0, offset, textValue, "number", {
            fontSize: "16px",
            color
        });
        this.container.add(text);

        this.scene.tweens.add({
            targets: text,
            delay: 900,
            y: text.y - 44,
            alpha: 0,
            duration: 900,
            onComplete: () => {
                text.destroy();
            }
        });
        await delay(this.scene, 500);
    }

    async AddDamage(textValue) {
        await this.showFeed(textValue, '#ff6b5a');
    }

    async AddHealing(healing) {
        await this.showFeed(healing, '#6be08c');
    }
}
