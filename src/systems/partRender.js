import balance from "../data/balance.json";
import { gameState } from "../data/gameState";
import { getSetting } from "../ui/settings.js";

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
    const groupByElement = (pool) => {
        const groups = {};
        for (const name of pool) {
            const el = coreDb[name]?.element;
            if (!el) continue;
            if (!groups[el]) groups[el] = [];
            groups[el].push(name);
        }
        return groups;
    };

    if (isFirstDraw && specialTurn?.type === "surge") {
        const nonECores = cores.filter(name => coreDb[name]?.element !== specialTurn.element);
        const byEl = groupByElement(nonECores);
        const picked = [];
        for (const el of shuffleArray(Object.keys(byEl))) {
            const candidates = shuffleArray(byEl[el]);
            if (candidates.length > 0 && picked.length < 4) {
                picked.push(candidates[0]);
            }
        }
        const pickedSet = new Set(picked);
        for (const name of shuffleArray(nonECores)) {
            if (picked.length >= 4) break;
            if (!pickedSet.has(name)) {
                picked.push(name);
                pickedSet.add(name);
            }
        }
        return shuffleArray(picked);
    }

    if (isFirstDraw && specialTurn?.type === "ward") {
        const eCores = cores.filter(name => coreDb[name]?.element === specialTurn.element);
        const nonECores = cores.filter(name => coreDb[name]?.element !== specialTurn.element);
        const picked = shuffleArray(eCores).slice(0, 3);
        const pickedSet = new Set(picked);
        for (const name of shuffleArray(nonECores)) {
            if (picked.length >= 4) break;
            if (!pickedSet.has(name)) {
                picked.push(name);
                pickedSet.add(name);
            }
        }
        return shuffleArray(picked);
    }

    const byEl = groupByElement(cores);
    const chosenElements = shuffleArray(Object.keys(byEl)).slice(0, minDistinct);
    const picked = [];
    const pickedSet = new Set();
    for (const el of chosenElements) {
        const candidate = shuffleArray(byEl[el])[0];
        if (candidate && !pickedSet.has(candidate)) {
            picked.push(candidate);
            pickedSet.add(candidate);
        }
    }
    for (const name of shuffleArray(cores)) {
        if (picked.length >= 4) break;
        if (!pickedSet.has(name)) {
            picked.push(name);
            pickedSet.add(name);
        }
    }
    return shuffleArray(picked);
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

    bindPartSelectHandler(type, name, el) {
        el.removeAllListeners('pointerdown');
        el.on('pointerdown', () => {
            if (type === 'core') {
                this.scene.selectionSystem.selectCore(name, el);
            } else if (type === 'particle') {
                this.scene.selectionSystem.selectParticle(name, el);
            } else if (type === 'ring') {
                this.scene.selectionSystem.selectRing(name, el);
            }
        });
    }

    refreshCore(part, isFirstDraw = false) {
        const l = 960;
        this.scene.coreShopGen = (this.scene.coreShopGen ?? 0) + 1;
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

            if (elData.cost >= 10 && !getSetting("reduceFlashing")) {
                this.scene.textBubbleVfx.Breathe(el);
            }
            this.bindPartSelectHandler('core', name, el);
            this.scene.coreContainer.add(el);
        }
    }

    refreshParticle(part) {
        const l = 960;
        this.scene.particleShopGen = (this.scene.particleShopGen ?? 0) + 1;
        this.scene.particleContainer.removeAll(true);
        const picked = shuffleArray(part).slice(0, 4);
        for (let j = 0; j < picked.length; j++) {
            const name = picked[j];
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

            this.bindPartSelectHandler('particle', name, el);
            this.scene.particleContainer.add(el);
        }
    }

    refreshRing() {
        const l = 960;
        this.scene.ringShopGen = (this.scene.ringShopGen ?? 0) + 1;
        this.scene.ringContainer.removeAll(true);
        for (let i = 0; i < 3; i++) {
            const el = this.scene.add.image(i * l * 0.05, 0, 'ringUI', i);
            el.setOrigin(0, 0);
            el.setDisplaySize(l * 0.05, l * 0.05);
            el.setInteractive({ useHandCursor: true });
            this.bindPartSelectHandler('ring', this.scene.rings[i], el);
            this.scene.ringContainer.add(el);
        }
    }

    refresh(isFirstDraw = false) {
        this.refreshCore(this.scene.cores, isFirstDraw);
        this.refreshParticle(this.scene.particles);
        this.refreshRing();
    }
}
