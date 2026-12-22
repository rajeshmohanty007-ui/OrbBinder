import Phaser from "phaser";
import { makeText } from "../ui/theme.js";
import { isTouch } from "../utils/device.js";

export default class StatusSystem {
    constructor(scene) {
        this.status = [this];
        this.scene = scene;
    }
    indexHelper = {
        "poison": 0,
        "burn": 1,
        "attack_down": 3,
        "attack_up": 2,
        "weaken": 3,
        "break_shield": 10,
        "spGain": 8,
        "ward": 8
    }
    tintHelper = {
        "weaken": 0x66ccff,
        "ward": 0x66ffaa
    }
    updateStatus(entity, container, alignRight = false) {
        container.removeAll(true);
        const list = (entity?.status || []).filter(s => this.indexHelper[s.type] !== undefined);
        const nearest = Phaser?.Textures?.FilterMode?.NEAREST;
        list.forEach((s, i) => {
            const index = this.indexHelper[s.type];
            const slotX = alignRight ? -(i + 1) * 24 : i * 24;
            const img = this.scene.add.image(slotX, 0, 'AoE', index);
            img.setOrigin(0, 0);
            img.setDisplaySize(18, 18);
            if (nearest !== undefined) {
                img.texture?.setFilter?.(nearest);
            }
            if (this.tintHelper[s.type] !== undefined) {
                img.setTint(this.tintHelper[s.type]);
            }
            container.add(img);

            if (typeof s.duration === "number") {
                const turns = makeText(this.scene, slotX + 12, 8, String(s.duration), "number", {
                    fontSize: isTouch ? '13px' : '10px',
                    fontStyle: 'bold',
                    color: '#ffffff',
                    backgroundColor: '#090d16cc',
                    padding: { x: 2, y: 0 }
                });
                turns.setOrigin(0, 0);
                container.add(turns);
            }
        });
    }

}