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
        "break_shield": 10,
        "spGain": 8,
        "ignore": 9
    }
    updateStatus(entity, container) {
        container.removeAll(true);
        entity.status.forEach((s, i) => {
            const index = this.indexHelper[s.type];
            const img = this.scene.add.image(i * 16, 0, 'AoE', index);
            img.setOrigin(0, 0);
            img.setScale(0.25);
            container.add(img);
        });
    }

}