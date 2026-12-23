import Phaser from "phaser";
import balance from "../data/balance.json";
import { gameState } from "../data/gameState";
import { getSetting } from "../ui/settings.js";
import { colors, hexToInt, makeText } from "../ui/theme.js";
import { isTouch, isTouchPointer } from "../utils/device.js";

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
        this.rowEmitters = { core: [], particle: [] };
        this._shutdownBound = false;
    }

    ensureSparkleTexture(phaserScene) {
        if (!phaserScene?.textures || phaserScene.textures.exists('tile_sparkle')) return;
        const g = phaserScene.make.graphics({ x: 0, y: 0, add: false });
        // Crisp small 4-point star (12x12) tinted per element
        g.fillStyle(0xffffff, 1);
        g.fillRect(5, 0, 2, 12);
        g.fillRect(0, 5, 12, 2);
        g.fillRect(4, 4, 4, 4);
        g.generateTexture('tile_sparkle', 12, 12);
        g.destroy();
    }

    bindShutdownOnce(phaserScene) {
        if (this._shutdownBound || !phaserScene?.events) return;
        this._shutdownBound = true;
        phaserScene.events.once('shutdown', () => {
            this.destroyEmitters();
            this._shutdownBound = false;
        });
    }

    destroyRowEmitters(type) {
        const list = this.rowEmitters?.[type];
        if (!Array.isArray(list) || list.length === 0) return;
        for (const emitter of list) {
            try {
                emitter?.stop?.();
                emitter?.destroy?.();
            } catch {
                // Ignore already-destroyed emitters
            }
        }
        this.rowEmitters[type] = [];
    }

    destroyEmitters() {
        this.destroyRowEmitters('core');
        this.destroyRowEmitters('particle');
    }

    createEdgeSparkle(phaserScene, size, element) {
        if (!phaserScene?.add?.particles || getSetting("reduceFlashing")) return null;
        this.ensureSparkleTexture(phaserScene);
        this.bindShutdownOnce(phaserScene);

        const elHex = colors[element] || colors.highlight;
        const elTint = hexToInt(elHex);
        const pad = 1;
        const maxC = Math.max(4, size - pad);
        const badgeAvoidX = Math.max(4, size - 18);
        const badgeAvoidY = Math.max(4, size - 16);

        const emitter = phaserScene.add.particles(0, 0, 'tile_sparkle', {
            x: 0,
            y: 0,
            lifespan: { min: 450, max: 850 },
            frequency: 420,
            quantity: 1,
            speed: { min: 2, max: 6 },
            angle: { min: 0, max: 360 },
            scale: { values: [0, 0.85, 0], interpolation: 'linear' },
            alpha: { values: [0, 0.95, 0], interpolation: 'linear' },
            rotate: { min: 0, max: 90 },
            tint: elTint,
            blendMode: 'ADD',
            emitZone: {
                type: 'random',
                source: {
                    getRandomPoint: (vec) => {
                        const edge = Math.floor(Math.random() * 4);
                        if (edge === 0) {
                            // Top edge
                            vec.x = pad + Math.random() * Math.max(1, maxC - pad);
                            vec.y = pad;
                        } else if (edge === 1) {
                            // Left edge
                            vec.x = pad;
                            vec.y = pad + Math.random() * Math.max(1, maxC - pad);
                        } else if (edge === 2) {
                            // Bottom edge (skip bottom-right cost number)
                            vec.x = pad + Math.random() * Math.max(1, badgeAvoidX - pad);
                            vec.y = maxC;
                        } else {
                            // Right edge (skip bottom-right cost number)
                            vec.x = maxC;
                            vec.y = pad + Math.random() * Math.max(1, badgeAvoidY - pad);
                        }
                        return vec;
                    }
                }
            }
        });
        return emitter;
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

        const children = [icon, costTxt, hit];
        let sparkleEmitter = null;
        if (type === 'core' && (meta?.cost ?? 0) >= 10 && !getSetting("reduceFlashing")) {
            sparkleEmitter = this.createEdgeSparkle(phaserScene, size, meta?.element);
            if (sparkleEmitter) {
                children.splice(2, 0, sparkleEmitter);
                this.rowEmitters[type]?.push(sparkleEmitter);
            }
        }

        btn.add(children);

        btn.setData('partType', type);
        btn.setData('partName', name);
        btn.setData('partCost', meta?.cost ?? 0);
        btn.setData('partElement', meta?.element ?? null);
        btn.setData('baseTint', baseTint);
        btn.icon = icon;
        btn.costTxt = costTxt;
        btn.hitZone = hit;
        btn.sparkleEmitter = sparkleEmitter;
        btn.btnW = size;
        btn.btnH = size;

        // Mouse-only hover previews details; touch uses tap-to-buy on release and hold (~350ms) for details.
        let touchGesture = null;
        const cancelTouchGesture = () => {
            if (!touchGesture) return;
            if (touchGesture.timer) {
                touchGesture.timer.remove(false);
                touchGesture.timer = null;
            }
            touchGesture.cancelled = true;
        };
        const clearTouchGesture = () => {
            if (!touchGesture) return;
            if (touchGesture.timer) {
                touchGesture.timer.remove(false);
                touchGesture.timer = null;
            }
            touchGesture = null;
        };

        hit.on('pointerover', (pointer) => {
            if (isTouchPointer(pointer)) return;
            this.scene.selectionSystem.previewHover(name);
        });

        hit.on('pointerout', (pointer) => {
            if (isTouchPointer(pointer)) {
                if (touchGesture && touchGesture.pointerId === pointer.id && !touchGesture.held) {
                    cancelTouchGesture();
                }
                return;
            }
            this.scene.selectionSystem.endHover();
        });

        hit.on('pointerdown', (pointer, _lx, _ly, event) => {
            event?.stopPropagation?.();
            if (this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return;

            if (isTouchPointer(pointer)) {
                clearTouchGesture();
                const gesture = {
                    pointerId: pointer.id,
                    startX: pointer.x,
                    startY: pointer.y,
                    held: false,
                    cancelled: false,
                    timer: null
                };
                gesture.timer = phaserScene.time.delayedCall(350, () => {
                    gesture.timer = null;
                    if (touchGesture !== gesture || gesture.cancelled) return;
                    gesture.held = true;
                    this.scene.selectionSystem.showHoldDetails(type, name, btn);
                });
                touchGesture = gesture;
                return;
            }

            this.scene.pulseIconClick?.(btn);
            this.scene.selectionSystem.handleTileTap(type, name, btn);
        });

        hit.on('pointermove', (pointer) => {
            if (!touchGesture || touchGesture.pointerId !== pointer.id || touchGesture.held) return;
            if (Math.hypot(pointer.x - touchGesture.startX, pointer.y - touchGesture.startY) > 14) {
                cancelTouchGesture();
            }
        });

        hit.on('pointerup', (pointer, _lx, _ly, event) => {
            if (!touchGesture || touchGesture.pointerId !== pointer.id) return;
            const shouldBuy = !touchGesture.cancelled && !touchGesture.held;
            clearTouchGesture();
            if (shouldBuy) {
                event?.stopPropagation?.();
                this.scene.pulseIconClick?.(btn);
                this.scene.selectionSystem.handleTileTap(type, name, btn);
            }
        });

        hit.on('pointerupoutside', (pointer) => {
            if (touchGesture && touchGesture.pointerId === pointer.id) {
                clearTouchGesture();
            }
        });

        btn.once('destroy', clearTouchGesture);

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
        this.destroyRowEmitters(type);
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
        this.scene.scene?.tutorial?.onShopRefreshed?.(type);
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
        const finalPicked = this.scene.scene?.tutorial?.overrideShopRoll?.('core', picked, isFirstDraw, part) || picked;
        this.refreshRow('core', finalPicked);
    }

    refreshParticle(part, isFirstDraw = false) {
        const dormant = isFirstDraw ? gameState.dormantElement : null;
        const pool = dormant
            ? part.filter(name => this.scene.data.particle[name]?.element !== dormant)
            : part;
        const picked = shuffleArray(pool).slice(0, 4);
        const finalPicked = this.scene.scene?.tutorial?.overrideShopRoll?.('particle', picked, isFirstDraw, part) || picked;
        this.refreshRow('particle', finalPicked);
    }

    refresh(isFirstDraw = false) {
        this.refreshCore(this.scene.cores, isFirstDraw);
        this.refreshParticle(this.scene.particles, isFirstDraw);
    }
}
