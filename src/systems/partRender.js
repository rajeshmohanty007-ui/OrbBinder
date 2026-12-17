import balance from "../data/balance.json";
import { gameState } from "../data/gameState";
import { getAdaptationMultiplier } from "../data/logics/damageCalculator";

function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

export function rollCoreNames(
    cores,
    coreDb,
    minDistinct = balance.minDistinctCoreElementsInShop,
    specialTurn = null,
    isFirstDraw = false
) {
    if (isFirstDraw && specialTurn?.type === "surge") {
        const nonECores = cores.filter(name => coreDb[name]?.element !== specialTurn.element);
        let picked = [];
        for (let attempt = 0; attempt < 500; attempt++) {
            picked = [];
            for (let j = 0; j < 4; j++) {
                picked.push(nonECores[Math.floor(Math.random() * nonECores.length)]);
            }
            const distinctElements = new Set(picked.map(name => coreDb[name]?.element).filter(Boolean));
            if (distinctElements.size >= 3) {
                return picked;
            }
        }
        return picked;
    }

    if (isFirstDraw && specialTurn?.type === "ward") {
        const eCores = cores.filter(name => coreDb[name]?.element === specialTurn.element);
        const nonECores = cores.filter(name => coreDb[name]?.element !== specialTurn.element);
        const pickedE = [];
        for (let j = 0; j < 3; j++) {
            pickedE.push(eCores[Math.floor(Math.random() * eCores.length)]);
        }
        const oneNonE = nonECores[Math.floor(Math.random() * nonECores.length)];
        return shuffleArray([...pickedE, oneNonE]);
    }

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

    getSpecialTint(element) {
        const special = gameState.specialTurn;
        if (!special || special.element !== element) return null;
        return special.type === "surge" ? 0xffe066 : 0x7766bb;
    }

    refreshCore(part, isFirstDraw = false) {
        const l = 960;
        this.scene.coreContainer.removeAll(true);
        const picked = rollCoreNames(
            part,
            this.scene.data.core,
            balance.minDistinctCoreElementsInShop,
            gameState.specialTurn,
            isFirstDraw
        );
        for (let j = 0; j < picked.length; j++) {
            const name = picked[j];
            const elData = this.scene.data.core[name];
            const el = this.scene.add.image(j * l * 0.05, 0, 'beamSheet', name);
            el.setOrigin(0, 0);
            el.setDisplaySize(l * 0.05, l * 0.05);
            el.setInteractive({ useHandCursor: true });

            const baseTint = this.getSpecialTint(elData.element);
            el.setData('baseTint', baseTint);
            if (baseTint !== null) {
                el.setTint(baseTint);
            }

            if (elData.cost >= 10) {
                this.scene.textBubbleVfx.Breathe(el);
            }
            el.on('pointerdown', () => {
                this.scene.selectionSystem.selectCore(name, el);
            });
            this.scene.coreContainer.add(el);

            const adaptMult = getAdaptationMultiplier(elData.element, gameState.enemy);
            const penaltyPct = Math.round((1 - adaptMult) * 100);
            if (penaltyPct > 0) {
                const penaltyBadge = this.scene.add.text(j * l * 0.05 + 2, 2, `-${penaltyPct}%`, {
                    fontSize: '10px',
                    fontFamily: 'Arial',
                    fontStyle: 'bold',
                    color: '#ff6666',
                    backgroundColor: '#000000cc',
                    padding: { x: 2, y: 1 }
                });
                penaltyBadge.setData('isOverlayBadge', true);
                el.setData('penaltyBadge', penaltyBadge);
                this.scene.coreContainer.add(penaltyBadge);
            }
        }
    }

    refreshParticle(part) {
        const l = 960;
        this.scene.particleContainer.removeAll(true);
        for (let j = 0; j < 4; j++) {
            const n = Math.floor(Math.random() * part.length);
            const name = part[n];
            const elData = this.scene.data.particle[name];
            const el = this.scene.add.image(j * l * 0.05, 0, 'beamSheet', name);
            el.setOrigin(0, 0);
            el.setDisplaySize(l * 0.05, l * 0.05);
            el.setInteractive({ useHandCursor: true });

            const baseTint = this.getSpecialTint(elData?.element);
            el.setData('baseTint', baseTint);
            if (baseTint !== null) {
                el.setTint(baseTint);
            }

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

    refresh(isFirstDraw = false) {
        this.refreshCore(this.scene.cores, isFirstDraw);
        this.refreshParticle(this.scene.particles);
        this.refreshRing();
    }
}
