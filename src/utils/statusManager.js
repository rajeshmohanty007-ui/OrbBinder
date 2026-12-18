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
        "spGain": 8
    }
    tintHelper = {
        "weaken": 0x66ccff
    }
    updateStatus(entity, container) {
        container.removeAll(true);
        (entity?.status || []).forEach((s, i) => {
            const index = this.indexHelper[s.type];
            if (index === undefined) return;
            const slotX = i * 26;
            const img = this.scene.add.image(slotX, 0, 'AoE', index);
            img.setOrigin(0, 0);
            img.setScale(0.25);
            if (this.tintHelper[s.type] !== undefined) {
                img.setTint(this.tintHelper[s.type]);
            }
            container.add(img);

            if (typeof s.duration === "number") {
                const turns = this.scene.add.text(slotX + 14, 5, String(s.duration), {
                    fontSize: '10px',
                    fontFamily: 'Arial',
                    fontStyle: 'bold',
                    color: '#ffffff',
                    backgroundColor: '#000000aa',
                    padding: { x: 2, y: 0 }
                });
                turns.setOrigin(0, 0);
                container.add(turns);
            }
        });
    }

}