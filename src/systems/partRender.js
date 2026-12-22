import Phaser from "phaser";
import balance from "../data/balance.json";
import { gameState } from "../data/gameState";
import { getSetting } from "../ui/settings.js";
import { colors, makeText } from "../ui/theme.js";
import { isTouch } from "../utils/device.js";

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
    isFirstDraw = false,
    dormantElement = null
) {
    const activeCores = dormantElement
        ? cores.filter(name => coreDb[name]?.element !== dormantElement)
        : cores;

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
        const nonECores = activeCores.filter(name => coreDb[name]?.element !== specialTurn.element);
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
        const eCores = activeCores.filter(name => coreDb[name]?.element === specialTurn.element);
        const nonECores = activeCores.filter(name => coreDb[name]?.element !== specialTurn.element);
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

    const byEl = groupByElement(activeCores);
    const availableElements = Object.keys(byEl);
    const distinctCount = Math.min(minDistinct, availableElements.length);
    const chosenElements = shuffleArray(availableElements).slice(0, distinctCount);
    const picked = [];
    const pickedSet = new Set();
    for (const el of chosenElements) {
        const candidate = shuffleArray(byEl[el])[0];
        if (candidate && !pickedSet.has(candidate)) {
            picked.push(candidate);
            pickedSet.add(candidate);
        }
    }
    for (const name of shuffleArray(activeCores)) {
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
        this.scene = scene; // BeamUI
    }

    getSpecialTint(element) {
        const special = gameState.specialTurn;
        if (!special || special.element !== element) return null;
        return special.type === "surge" ? 0xffe066 : 0x7766bb;
    }

    createSelectionButton(type, name, meta, x, y, size) {
        const phaserScene = this.scene.scene;
        const nearest = Phaser?.Textures?.FilterMode?.NEAREST;

        // Original gold square button with element underline directly from beamSheet
        const btn = phaserScene.add.container(x, y);
        const icon = phaserScene.add.image(size / 2, size / 2, 'beamSheet', name).setOrigin(0.5);
        icon.setDisplaySize(size, size);
        if (nearest !== undefined) {
            icon.texture?.setFilter?.(nearest);
        }

        const baseTint = this.getSpecialTint(meta?.element);
        if (baseTint !== null) {
            icon.setTint(baseTint);
        }
        if (type === 'core' && (meta?.cost ?? 0) >= 10 && !getSetting("reduceFlashing")) {
            this.scene.textBubbleVfx.Breathe(icon);
        }

        // Small cost number badge in bottom-right corner
        const costTxt = makeText(phaserScene, size - 3, size - 2, String(meta?.cost ?? 0), "number", {
            fontSize: isTouch ? "13px" : "11px",
            fontStyle: "bold",
            color: colors.highlight,
            strokeThickness: 3
        }).setOrigin(1, 1);

        const hit = phaserScene.add.zone(size / 2, size / 2, Math.max(44, size), Math.max(44, size))
            .setInteractive({ useHandCursor: true });
        hit.setData('isOptionTile', true);

        btn.add([icon, costTxt, hit]);

        btn.setData('partType', type);
        btn.setData('partName', name);
        btn.setData('partCost', meta?.cost ?? 0);
        btn.setData('partElement', meta?.element ?? null);
        btn.setData('baseTint', baseTint);
        btn.icon = icon;
        btn.costTxt = costTxt;
        btn.hitZone = hit;
        btn.btnW = size;
        btn.btnH = size;

        // Desktop-only hover previews details in fixed panel without changing selection
        hit.on('pointerover', (pointer) => {
            if (pointer?.wasTouch) return;
            this.scene.selectionSystem.previewHover(name);
        });

        hit.on('pointerout', (pointer) => {
            if (pointer?.wasTouch) return;
            this.scene.selectionSystem.endHover();
        });

        // Two-step click/tap state flow (never depends on hover)
        hit.on('pointerdown', (pointer, lx, ly, event) => {
            event?.stopPropagation?.();
            this.scene.pulseIconClick?.(btn);
            this.scene.selectionSystem.handleTileTap(type, name, btn);
        });

        return btn;
    }

    refreshRow(type, picked) {
        const container = type === 'core' ? this.scene.coreContainer : this.scene.particleContainer;
        const dbMap = type === 'core' ? this.scene.data.core : this.scene.data.particle;
        if (!container) return;

        if (type === 'core') {
            this.scene.coreShopGen = (this.scene.coreShopGen ?? 0) + 1;
        } else {
            this.scene.particleShopGen = (this.scene.particleShopGen ?? 0) + 1;
        }
        container.removeAll(true);

        const layout = this.scene.getStripLayout?.() || { tileSize: 48, selGap: 6 };
        const size = layout.tileSize;
        const gap = layout.selGap;

        for (let i = 0; i < picked.length; i++) {
            const name = picked[i];
            const meta = dbMap[name];
            const btn = this.createSelectionButton(type, name, meta, i * (size + gap), 0, size);
            container.add(btn);
        }
        this.scene.updateSelectionStates?.();
    }

    refreshCore(part, isFirstDraw = false) {
        const picked = rollCoreNames(
            part,
            this.scene.data.core,
            balance.minDistinctCoreElementsInShop,
            gameState.specialTurn,
            isFirstDraw,
            isFirstDraw ? gameState.dormantElement : null
        );
        this.refreshRow('core', picked);
    }

    refreshParticle(part, isFirstDraw = false) {
        const dormant = isFirstDraw ? gameState.dormantElement : null;
        const pool = dormant
            ? part.filter(name => this.scene.data.particle[name]?.element !== dormant)
            : part;
        const picked = shuffleArray(pool).slice(0, 4);
        this.refreshRow('particle', picked);
    }

    refresh(isFirstDraw = false) {
        this.refreshCore(this.scene.cores, isFirstDraw);
        this.refreshParticle(this.scene.particles, isFirstDraw);
    }
}
