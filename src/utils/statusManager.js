import Phaser from "phaser";
import balance from "../data/balance.json";
import { makeText } from "../ui/theme.js";
import { isTouch, isTouchPointer } from "./device.js";

const STATUS_META = {
    burn:        { border: 0xff6a2b, color: "#ff6a2b", name: "Burn" },
    poison:      { border: 0x9b5de5, color: "#9b5de5", name: "Poison" },
    exposed:     { border: 0xe5a93b, color: "#e5a93b", name: "Exposed" },
    mired:       { border: 0x6aa872, color: "#6aa872", name: "Mired" },
    scalded:     { border: 0xa8d8ff, color: "#a8d8ff", name: "Scalded" },
    regen:       { border: 0x5be37d, color: "#5be37d", name: "Regen" },
    attack_up:   { border: 0xffd166, color: "#ffd166", name: "Attack Up" },
    attack_down: { border: 0x8d99ae, color: "#8d99ae", name: "Attack Down" },
    weaken:      { border: 0x66ccff, color: "#66ccff", name: "Weaken" },
    ward:        { border: 0x66ffaa, color: "#66ffaa", name: "Ward" }
};

function drawStatusGlyph(g, type, size, isDoubled = false) {
    const cx = size * 0.5;
    const cy = size * 0.5;

    switch (type) {
        case "burn": {
            // Flame silhouette
            g.fillStyle(isDoubled ? 0xff4500 : 0xff6a2b, 1);
            g.fillTriangle(cx, 3, cx + 5.5, cy + 2, cx - 5.5, cy + 2);
            g.fillCircle(cx, cy + 2.5, 4.6);
            g.fillStyle(isDoubled ? 0xfff08a : 0xffd166, 1);
            g.fillTriangle(cx, 7.5, cx + 2.8, cy + 3, cx - 2.8, cy + 3);
            g.fillCircle(cx, cy + 3.2, 2.3);
            break;
        }
        case "poison": {
            // Three bubbling droplets
            g.fillStyle(0x9b5de5, 1);
            g.fillCircle(cx - 2.6, cy + 2.5, 3.3);
            g.fillCircle(cx + 2.8, cy + 2.2, 2.6);
            g.fillStyle(0x6be08c, 1);
            g.fillCircle(cx + 0.5, cy - 3.2, 2.2);
            g.fillStyle(0xc8a2ff, 0.9);
            g.fillCircle(cx - 3.5, cy + 1.5, 1);
            break;
        }
        case "exposed": {
            // Cracked shield
            g.lineStyle(1.8, 0xe5a93b, 1);
            g.beginPath();
            g.moveTo(cx - 5.5, 4);
            g.lineTo(cx + 5.5, 4);
            g.lineTo(cx + 5, 10.5);
            g.lineTo(cx, 16);
            g.lineTo(cx - 5, 10.5);
            g.closePath();
            g.strokePath();
            // Lightning crack
            g.lineStyle(1.8, 0xffd27a, 1);
            g.beginPath();
            g.moveTo(cx + 1.5, 4.5);
            g.lineTo(cx - 1.5, 9.5);
            g.lineTo(cx + 1.5, 11.5);
            g.lineTo(cx - 1, 15.5);
            g.strokePath();
            break;
        }
        case "mired": {
            // Bog pool + heavy sinking droplet
            g.fillStyle(0x6aa872, 1);
            g.fillEllipse(cx, cy + 4.5, 12, 4.5);
            g.fillTriangle(cx, 4, cx + 3.5, 10, cx - 3.5, 10);
            g.fillCircle(cx, 10.2, 3);
            g.lineStyle(1.2, 0x3b6e44, 1);
            g.strokeEllipse(cx, cy + 4.5, 12, 4.5);
            break;
        }
        case "scalded": {
            // Barred shield + rising steam wisps
            g.lineStyle(1.6, 0x7098b8, 0.9);
            g.strokeRect(cx - 5, cy - 1, 10, 7.5);
            g.lineStyle(1.8, 0xff6b5a, 0.95);
            g.lineBetween(cx - 5.5, cy + 6.5, cx + 5.5, cy - 1.5);
            // Steam waves
            g.lineStyle(1.6, 0xa8d8ff, 1);
            g.lineBetween(cx - 3.5, 7, cx - 2, 3.5);
            g.lineBetween(cx, 7.5, cx + 1.5, 3);
            g.lineBetween(cx + 3.5, 7, cx + 5, 4);
            break;
        }
        case "regen": {
            // Crisp green healing cross
            g.fillStyle(0x5be37d, 1);
            g.fillRoundedRect(cx - 2.3, 3.5, 4.6, 13, 1);
            g.fillRoundedRect(3.5, cy - 2.3, 13, 4.6, 1);
            g.fillStyle(0xc8ffd8, 0.9);
            g.fillRect(cx - 1, 5.5, 2, 4);
            break;
        }
        case "attack_up": {
            // Double upward chevron
            g.lineStyle(2.1, 0xffd166, 1);
            g.beginPath();
            g.moveTo(cx - 5, cy + 1);
            g.lineTo(cx, cy - 4.5);
            g.lineTo(cx + 5, cy + 1);
            g.strokePath();
            g.beginPath();
            g.moveTo(cx - 5, cy + 6);
            g.lineTo(cx, cy + 0.5);
            g.lineTo(cx + 5, cy + 6);
            g.strokePath();
            break;
        }
        case "attack_down": {
            // Double downward chevron
            g.lineStyle(2.1, 0x8d99ae, 1);
            g.beginPath();
            g.moveTo(cx - 5, cy - 5.5);
            g.lineTo(cx, cy - 0.5);
            g.lineTo(cx + 5, cy - 5.5);
            g.strokePath();
            g.beginPath();
            g.moveTo(cx - 5, cy - 0.5);
            g.lineTo(cx, cy + 5);
            g.lineTo(cx + 5, cy - 0.5);
            g.strokePath();
            break;
        }
        case "weaken": {
            // Hollow blue downward arrow
            g.fillStyle(0x66ccff, 1);
            g.fillRect(cx - 2, 4, 4, 6);
            g.fillTriangle(cx - 5.5, 9.5, cx + 5.5, 9.5, cx, 16);
            break;
        }
        case "ward": {
            // Solid glowing shield crest
            g.fillStyle(0x66ffaa, 0.3);
            g.beginPath();
            g.moveTo(cx - 5.5, 4);
            g.lineTo(cx + 5.5, 4);
            g.lineTo(cx + 5, 10.5);
            g.lineTo(cx, 16);
            g.lineTo(cx - 5, 10.5);
            g.closePath();
            g.fillPath();
            g.lineStyle(2, 0x66ffaa, 1);
            g.strokePath();
            break;
        }
        default: {
            g.fillStyle(0xffd27a, 1);
            g.fillCircle(cx, cy, 4);
        }
    }
}

export function getStatusTooltipText(statusObj) {
    if (!statusObj?.type) return "";
    const s = statusObj;
    const t = typeof s.duration === "number" ? ` (${s.duration}t)` : "";
    switch (s.type) {
        case "burn":
            return `Burn: ${s.value ?? 0} HP/turn${t}${s.doubled ? " [Wildfire 2x]" : ""}`;
        case "poison": {
            const stacks = s.stacks ?? 1;
            const total = (s.value ?? 0) * stacks;
            const healCut = Math.round((1 - (balance.statusRules?.poison?.healMult ?? 0.5)) * 100);
            return `Poison x${stacks}: ${total} HP/turn, -${healCut}% healing${t}`;
        }
        case "exposed": {
            const pen = Math.round((s.value ?? balance.statusRules?.exposed?.absorptionPenalty ?? 0.2) * 100);
            return `Exposed: Shield absorbs ${pen}% less${t}`;
        }
        case "mired":
            return `Mired: Next attack with hits deals ${Math.round((s.value ?? 0.5) * 100)}% damage`;
        case "scalded":
            return `Scalded: Cannot regen, gain shield, or leech${t}`;
        case "regen":
            return `Regen: Heal ${s.value ?? balance.statusRules?.regen?.defaultValue ?? 4} HP/turn${t}`;
        case "attack_up":
            return `Attack Up: +${s.value ?? 0}% beam damage${t}`;
        case "attack_down":
            return `Attack Down: -${s.value ?? 0}% enemy damage${t}`;
        case "weaken":
            return `Weaken: ${Math.round((s.value ?? 0.75) * 100)}% beam damage${t}`;
        case "ward":
            return `Ward: Takes ${Math.round((s.value ?? 0.65) * 100)}% damage on next hit`;
        default:
            return `${s.type}${t}`;
    }
}

export default class StatusSystem {
    constructor(scene) {
        this.status = [this];
        this.scene = scene;
        this.tooltip = null;
        this.activeTooltipOwner = null;
    }

    ensureTooltip() {
        if (this.tooltip && this.tooltip.active && this.tooltip.scene === this.scene) {
            return this.tooltip;
        }
        if (!this.scene?.sys?.isActive?.()) return null;
        this.tooltip = makeText(this.scene, 0, 0, "", "clean", {
            fontSize: isTouch ? "13px" : "12px",
            color: "#f2e6c9",
            backgroundColor: "#141a2bf0",
            padding: { x: 8, y: 5 },
            wordWrap: { width: 240 }
        }).setDepth(45);
        this.tooltip.setVisible(false);
        return this.tooltip;
    }

    showTooltip(text, worldX, worldY, alignRight = false, ownerKey = null) {
        const tip = this.ensureTooltip();
        if (!tip || !text) return;
        this.scene.closeAllTooltips?.("status");
        tip.setText(text);
        tip.setOrigin(alignRight ? 1 : 0, 0);
        const W = this.scene.scale?.width ?? 960;
        const pad = 8;
        const w = Math.max(40, tip.width || 120);
        let tx = worldX;
        if (alignRight) {
            tx = Math.min(W - pad, Math.max(pad + w, worldX));
        } else {
            tx = Math.max(pad, Math.min(W - pad - w, worldX));
        }
        tip.setPosition(Math.round(tx), Math.round(worldY));
        tip.setVisible(true);
        this.activeTooltipOwner = ownerKey;
    }

    hideTooltip() {
        if (this.tooltip?.active) {
            this.tooltip.setVisible(false);
        }
        this.activeTooltipOwner = null;
    }

    destroy() {
        if (this.tooltip?.active) {
            this.tooltip.destroy();
        }
        this.tooltip = null;
        this.activeTooltipOwner = null;
    }

    updateStatus(entity, container, alignRight = false) {
        if (!container || !container.scene) return;
        this.hideTooltip();
        container.removeAll(true);

        const list = (entity?.status || []).filter(s => s && STATUS_META[s.type]);
        const iconSize = 20;
        const slotStep = 28;
        const labelH = 12;

        list.forEach((s, i) => {
            const meta = STATUS_META[s.type];
            const slotX = alignRight ? -(i + 1) * slotStep : i * slotStep;
            const iconGroup = this.scene.add.container(slotX, 0);

            const bg = this.scene.add.graphics();
            bg.fillStyle(0x0b101d, 0.94);
            bg.fillRoundedRect(0, 0, iconSize, iconSize, 4);
            const borderColor = (s.type === "burn" && s.doubled) ? 0xffd166 : meta.border;
            bg.lineStyle(s.type === "burn" && s.doubled ? 2 : 1.5, borderColor, 1);
            bg.strokeRoundedRect(0, 0, iconSize, iconSize, 4);

            drawStatusGlyph(bg, s.type, iconSize, Boolean(s.doubled));
            iconGroup.add(bg);

            // Render turns / stack / 2x tag cleanly BELOW the icon so the glyph stays fully visible
            const hasTurns = typeof s.duration === "number";
            let subLabel = "";
            let subColor = "#ffffff";
            if (s.type === "poison" && (s.stacks ?? 1) > 1) {
                subLabel = hasTurns ? `x${s.stacks}·${s.duration}` : `x${s.stacks}`;
                subColor = "#e6d6ff";
            } else if (s.type === "burn" && s.doubled) {
                subLabel = hasTurns ? `2x·${s.duration}` : "2x";
                subColor = "#ffe680";
            } else if (hasTurns) {
                subLabel = String(s.duration);
            }

            if (subLabel) {
                const subText = makeText(this.scene, iconSize * 0.5, iconSize + 2, subLabel, "number", {
                    fontSize: isTouch ? "11px" : "9px",
                    fontStyle: "bold",
                    color: subColor,
                    backgroundColor: "#090d16dd",
                    padding: { x: 2, y: 0 }
                }).setOrigin(0.5, 0);
                iconGroup.add(subText);
            }

            const hitPad = isTouch ? 12 : 4;
            const totalH = iconSize + (subLabel ? labelH : 0);
            const hit = this.scene.add.zone(
                iconSize * 0.5,
                totalH * 0.5,
                iconSize + hitPad,
                totalH + hitPad
            ).setInteractive({ useHandCursor: true });
            hit.setData("tooltipKey", "status");

            const tipText = getStatusTooltipText(s);
            const openTip = () => {
                const anchorX = container.x + slotX + (alignRight ? iconSize : 0);
                const anchorY = container.y + iconSize + (subLabel ? labelH + 6 : 6);
                this.showTooltip(tipText, anchorX, anchorY, alignRight, `${alignRight ? "e" : "p"}:${s.type}:${i}`);
            };

            let holdGesture = null;
            const clearHold = () => {
                if (!holdGesture) return;
                if (holdGesture.timer) {
                    holdGesture.timer.remove(false);
                    holdGesture.timer = null;
                }
                holdGesture = null;
            };

            hit.on("pointerover", (pointer) => {
                if (isTouchPointer(pointer)) return;
                openTip();
            });
            hit.on("pointerout", (pointer) => {
                if (isTouchPointer(pointer)) {
                    clearHold();
                    return;
                }
                this.hideTooltip();
            });
            hit.on("pointerdown", (pointer, _lx, _ly, event) => {
                if (!isTouchPointer(pointer)) return;
                event?.stopPropagation?.();
                clearHold();
                const g = {
                    pointerId: pointer.id,
                    startX: pointer.x,
                    startY: pointer.y,
                    timer: null
                };
                g.timer = this.scene.time?.delayedCall?.(350, () => {
                    g.timer = null;
                    if (holdGesture !== g) return;
                    openTip();
                });
                holdGesture = g;
            });
            hit.on("pointermove", (pointer) => {
                if (!holdGesture || holdGesture.pointerId !== pointer.id) return;
                if (Math.hypot(pointer.x - holdGesture.startX, pointer.y - holdGesture.startY) > 14) {
                    clearHold();
                }
            });
            hit.on("pointerup", (pointer) => {
                if (holdGesture && holdGesture.pointerId === pointer.id) {
                    clearHold();
                }
            });
            hit.on("pointerupoutside", (pointer) => {
                if (holdGesture && holdGesture.pointerId === pointer.id) {
                    clearHold();
                }
            });

            iconGroup.once("destroy", clearHold);
            iconGroup.add(hit);
            container.add(iconGroup);
        });
    }
}
