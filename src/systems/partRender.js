import balance from "../data/balance.json";

export function rollCoreNames(cores, coreDb, minDistinct = balance.minDistinctCoreElementsInShop) {
    let picked = [];
    const maxAttempts = 500;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        picked = [];
        for (let j = 0; j < 4; j++) {
            const n = Math.floor(Math.random() * cores.length);
            picked.push(cores[n]);
        }
        const distinctElements = new Set(picked.map(name => coreDb[name]?.element).filter(Boolean));
        if (distinctElements.size >= minDistinct) {
            return picked;
        }
    }
    return picked;
}

export default class PartRender {
    constructor(scene) {
        this.scene = scene;
    }
    refreshCore(part) {
        const l = 960;
        this.scene.coreContainer.removeAll(true);
        const picked = rollCoreNames(part, this.scene.data.core);
        for (let j = 0; j < picked.length; j++) {
            const name = picked[j];
            const elData = this.scene.data.core[name];
            const el = this.scene.add.image(j * l * 0.05, 0, 'beamSheet', name);
            el.setOrigin(0, 0);
            el.setDisplaySize(l * 0.05, l * 0.05);
            el.setInteractive({ useHandCursor: true });
            if (elData.cost >= 10) {
                this.scene.textBubbleVfx.Breathe(el);
            }
            el.on('pointerdown', () => {
                this.scene.selectionSystem.selectCore(name, el);
            });
            this.scene.coreContainer.add(el);
        }
    }
    refreshParticle(part) {
        const l = 960;
        this.scene.particleContainer.removeAll(true);
        for (let j = 0; j < 4; j++) {
            const n = Math.floor(Math.random() * part.length);
            const name = part[n];
            const el = this.scene.add.image(j * l * 0.05, 0, 'beamSheet', name);
            el.setOrigin(0, 0);
            el.setDisplaySize(l * 0.05, l * 0.05);
            el.setInteractive({ useHandCursor: true });
            el.on('pointerdown', () => {
                this.scene.selectionSystem.selectParticle(name, el);
            });
            this.scene.particleContainer.add(el);
        }
    }
    refreshRing() {
        const l = 960;
        this.scene.ringContainer.removeAll(true);
        for (let i = 0; i < 3; i++) {
            const el = this.scene.add.image(i * l * 0.05, 0, 'ringUI', i);
            el.setOrigin(0, 0);
            el.setDisplaySize(l * 0.05, l * 0.05);
            el.setInteractive({ useHandCursor: true });
            el.on('pointerdown', () => {
                this.scene.selectionSystem.selectRing(this.scene.rings[i], el);
            });
            this.scene.ringContainer.add(el);
        }
    }
    refresh() {
        this.refreshCore(this.scene.cores);
        this.refreshParticle(this.scene.particles);
        this.refreshRing();
    }
}
