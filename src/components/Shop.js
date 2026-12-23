import Phaser from "phaser";
import { colors, makeText } from "../ui/theme.js";
import { makePanel } from "../ui/uiKit.js";
import { getSetting } from "../ui/settings.js";
import { isTouch, isTouchPointer } from "../utils/device.js";
import { gameState } from "../data/gameState.js";
import { isEffectAllowedByRules } from "../data/logics/status.js";
import audioManager from "../systems/audioManager.js";

const ELEMENT_ICON_KEYS = {
    fire: "icon_fire",
    water: "icon_water",
    wind: "icon_wind",
    earth: "icon_earth"
};

function capWord(str) {
    if (!str) return "";
    return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Fixed Details Panel in the middle of the bottom strip + one-tap purchase/refund handler.
 */
export default class Shop {
    constructor(beamUI) {
        this.scene = beamUI; // BeamUI instance
        this.phaserScene = beamUI.scene;
        this.container = this.phaserScene.add.container(0, 0);
        // Above HUD strip base, below PauseScene
        this.container.setDepth(5);
        this.selectedName = null;
        this.selectedType = null;
        this.create();
    }

    create() {
        const L = this.scene.getStripLayout();
        const w = L.detailsW;
        const h = L.detailsH;

        this.panelBg = makePanel(this.phaserScene, w / 2, h / 2, w, h, { alpha: 0.94 });
        this.container.add(this.panelBg);

        // Empty-state hint
        this.hintText = makeText(
            this.phaserScene,
            w / 2,
            h / 2,
            "Hover or hold for details,\nclick or tap to buy",
            "clean",
            {
                fontSize: isTouch ? "13px" : "12px",
                color: colors.muted,
                align: "center",
                wordWrap: { width: w - 20 }
            }
        ).setOrigin(0.5);

        // Detail content group
        this.detailGroup = this.phaserScene.add.container(0, 0);
        this.detailGroup.setVisible(false);

        const iconSize = Math.min(isTouch ? 38 : 48, h - 18);
        this.shopElement = this.phaserScene.add.image(10 + iconSize / 2, h / 2, "beamSheet").setOrigin(0.5);
        this.shopElement.setDisplaySize(iconSize, iconSize);
        const nearest = Phaser?.Textures?.FilterMode?.NEAREST;
        if (nearest !== undefined) {
            this.shopElement.texture?.setFilter?.(nearest);
        }

        const textLeft = (isTouch ? 14 : 18) + iconSize;
        this.name = makeText(this.phaserScene, textLeft, 10, "", "clean", {
            fontSize: "14px",
            fontStyle: "bold",
            color: colors.text
        }).setOrigin(0, 0);

        this.elBadgeIcon = this.phaserScene.add.image(textLeft + 7, 34, "icon_fire").setOrigin(0.5);
        this.elBadgeIcon.setDisplaySize(13, 13);

        this.statText = makeText(this.phaserScene, textLeft + 18, 28, "", "clean", {
            fontSize: isTouch ? "13px" : "12px",
            color: colors.text,
            ...(isTouch ? { wordWrap: { width: Math.max(80, w - textLeft - 26) } } : {})
        }).setOrigin(0, 0);

        this.costText = makeText(this.phaserScene, w - 10, 10, "", "number", {
            fontSize: "13px",
            fontStyle: "bold",
            color: colors.highlight
        }).setOrigin(1, 0);

        this.coinIcon = this.phaserScene.add.image(w - 28, 17, "coin_new").setOrigin(0.5);
        this.coinIcon.setDisplaySize(13, 13);

        this.effectText = makeText(this.phaserScene, textLeft, 46, "", "clean", {
            fontSize: isTouch ? "13px" : "11px",
            color: colors.muted,
            wordWrap: { width: Math.max(80, w - textLeft - 10) }
        }).setOrigin(0, 0);

        this.detailGroup.add([
            this.shopElement,
            this.elBadgeIcon,
            this.name,
            this.statText,
            this.coinIcon,
            this.costText,
            this.effectText
        ]);

        this.container.add([this.hintText, this.detailGroup]);
        this.reposition();
    }

    reposition() {
        const L = this.scene.getStripLayout?.();
        if (!L) return;
        this.container.setPosition(L.detailsX, L.detailsY);
        this.panelBg?.setPosition(L.detailsW / 2, L.detailsH / 2);
        this.panelBg?.bg?.setSize?.(L.detailsW, L.detailsH);
        this.hintText?.setPosition(L.detailsW / 2, L.detailsH / 2);
        this.hintText?.setWordWrapWidth?.(Math.max(80, L.detailsW - 20));
        const iconSize = Math.min(isTouch ? 38 : 48, L.detailsH - 18);
        const textLeft = (isTouch ? 14 : 18) + iconSize;
        if (isTouch) {
            this.statText?.setWordWrapWidth?.(Math.max(80, L.detailsW - textLeft - 26));
        }
        this.effectText?.setWordWrapWidth?.(Math.max(80, L.detailsW - textLeft - 10));
        if (this.costText) {
            this.costText.setX(L.detailsW - 10);
            this.coinIcon?.setX(L.detailsW - 10 - Math.max(12, this.costText.width) - 9);
        }
    }

    showEmptyHint() {
        this.selectedName = null;
        this.selectedType = null;
        this.detailGroup?.setVisible(false);
        this.hintText?.setVisible(true);
    }

    showDetails(name) {
        const currentElement =
            this.scene.data.core[name] ||
            this.scene.data.particle[name];
        if (!currentElement) return;

        const type = this.scene.data.core[name] ? "core" : "particle";
        const L = this.scene.getStripLayout?.();
        const w = L?.detailsW ?? 240;

        this.hintText?.setVisible(false);
        this.detailGroup?.setVisible(true);

        const iconSize = Math.min(isTouch ? 38 : 48, (L?.detailsH ?? 96) - 18);
        this.shopElement.setTexture("beamSheet", name);
        this.shopElement.setDisplaySize(iconSize, iconSize);
        if (isTouch) {
            this.shopElement.setPosition(10 + iconSize / 2, (L?.detailsH ?? 96) / 2);
        }

        const elKey = currentElement?.element;
        const elIconKey = ELEMENT_ICON_KEYS[elKey];
        if (elIconKey && this.phaserScene.textures?.exists(elIconKey)) {
            this.elBadgeIcon.setTexture(elIconKey).setDisplaySize(13, 13).setVisible(true);
        } else {
            this.elBadgeIcon.setVisible(false);
        }

        this.name.setText(capWord(name));
        this.name.setColor(colors[elKey] || colors.text);

        const elLabel = capWord(elKey);
        if (type === "particle") {
            this.statText.setText(`${elLabel} • Core DMG +${currentElement.damage}%`);
        } else {
            this.statText.setText(`${elLabel} • Damage ${currentElement.damage ?? 0}`);
        }

        this.selectedCost = currentElement.cost;
        this.costText.setText(String(currentElement.cost));
        this.coinIcon.setX(w - 10 - Math.max(12, this.costText.width) - 9);

        const effectsSummary = this.formatEffects(currentElement.effect);
        this.effectText.setText(effectsSummary || "No bonus effect.");
        if (isTouch) {
            this.effectText.setY(Math.max(48, this.statText.y + this.statText.height + 4));
        }

        this.selectedName = name;
        this.selectedType = type;
        this.refreshAffordability();
    }

    update(name) {
        this.showDetails(name);
    }

    getItemCost(name) {
        return this.scene.coinMap?.[name]
            ?? this.scene.data?.core?.[name]?.cost
            ?? this.scene.data?.particle?.[name]?.cost
            ?? 0;
    }

    refreshAffordability() {
        if (!this.selectedName || !this.detailGroup?.visible) return;
        const type = this.selectedType;
        const cost = this.getItemCost(this.selectedName);
        const existingName = type ? this.scene.beam[type] : null;
        const existingCost = existingName ? this.getItemCost(existingName) : 0;
        const affordable = cost <= (this.scene.coinCount + existingCost);
        this.costText?.setColor(affordable ? colors.highlight : colors.fire);
    }

    shakePrice() {
        if (!this.costText) return;
        this.costText.setColor(colors.fire);
        const L = this.scene.getStripLayout?.();
        const baseX = (L?.detailsW ?? 240) - 10;
        this.costText.setX(baseX);
        if (getSetting("reduceFlashing") || !this.phaserScene?.tweens) return;
        this.phaserScene.tweens.add({
            targets: this.costText,
            x: { from: baseX - 4, to: baseX + 4 },
            duration: 45,
            yoyo: true,
            repeat: 3,
            onComplete: () => {
                if (this.costText?.active) this.costText.setX(baseX);
            }
        });
    }

    findSlottedSprite(type) {
        return this.scene.midContainer?.list?.find(child => child.getData?.('slotType') === type) || null;
    }

    buyItem(type, name) {
        if (this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return false;
        if (this.phaserScene?.tutorial && !this.phaserScene.tutorial.canInteract('tile', { type, name })) return false;
        if (this.scene.beam[type] === name) return true;

        const cost = this.getItemCost(name);
        const existingName = this.scene.beam[type];
        const existingCost = existingName ? this.getItemCost(existingName) : 0;

        if (cost > this.scene.coinCount + existingCost) {
            return false;
        }

        if (existingName) {
            const existingSprite = this.findSlottedSprite(type);
            if (existingSprite) {
                this.refundItem(existingSprite, true);
            } else {
                this.scene.coinCount += existingCost;
                this.scene.beam[type] = null;
            }
        }

        this.scene.coinCount -= cost;
        audioManager.playSfx(this.phaserScene, "option_buy");
        const L = this.scene.getStripLayout();
        this.scene.textBubbleVfx.showText(
            `-${cost}`,
            L.W * 0.54,
            56,
            800,
            undefined,
            "16px",
            null,
            colors.fire
        );

        const pos = type === "core"
            ? { x: L.coreSocketX, y: L.socketY }
            : { x: L.particleSocketX, y: L.socketY };

        const slotted = this.phaserScene.add.image(pos.x, pos.y, "beamSheet", name).setOrigin(0.5);
        slotted.setDisplaySize(L.socketSize, L.socketSize);
        const nearest = Phaser?.Textures?.FilterMode?.NEAREST;
        if (nearest !== undefined) {
            slotted.texture?.setFilter?.(nearest);
        }
        slotted.setData('slotType', type);
        slotted.setData('slotName', name);
        slotted.setInteractive({ useHandCursor: true });
        let slotTouchGesture = null;
        const cancelSlotTouch = () => {
            if (!slotTouchGesture) return;
            if (slotTouchGesture.timer) {
                slotTouchGesture.timer.remove(false);
                slotTouchGesture.timer = null;
            }
            slotTouchGesture.cancelled = true;
        };
        const clearSlotTouch = () => {
            if (!slotTouchGesture) return;
            if (slotTouchGesture.timer) {
                slotTouchGesture.timer.remove(false);
                slotTouchGesture.timer = null;
            }
            slotTouchGesture = null;
        };
        slotted.on('pointerover', (pointer) => {
            if (isTouchPointer(pointer)) return;
            this.scene.selectionSystem.previewHover(name);
        });
        slotted.on('pointerout', (pointer) => {
            if (isTouchPointer(pointer)) {
                if (slotTouchGesture && slotTouchGesture.pointerId === pointer.id && !slotTouchGesture.held) {
                    cancelSlotTouch();
                }
                return;
            }
            this.scene.selectionSystem.endHover();
        });
        slotted.on('pointerdown', (pointer, _lx, _ly, event) => {
            event?.stopPropagation?.();
            if (this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return;
            if (isTouchPointer(pointer)) {
                clearSlotTouch();
                const gesture = {
                    pointerId: pointer.id,
                    startX: pointer.x,
                    startY: pointer.y,
                    held: false,
                    cancelled: false,
                    timer: null
                };
                gesture.timer = this.phaserScene.time.delayedCall(350, () => {
                    gesture.timer = null;
                    if (slotTouchGesture !== gesture || gesture.cancelled) return;
                    gesture.held = true;
                    this.showDetails(name);
                    audioManager.playSfx(this.phaserScene, "option_select");
                });
                slotTouchGesture = gesture;
                return;
            }
            this.refundItem(slotted);
        });
        slotted.on('pointermove', (pointer) => {
            if (!slotTouchGesture || slotTouchGesture.pointerId !== pointer.id || slotTouchGesture.held) return;
            if (Math.hypot(pointer.x - slotTouchGesture.startX, pointer.y - slotTouchGesture.startY) > 14) {
                cancelSlotTouch();
            }
        });
        slotted.on('pointerup', (pointer, _lx, _ly, event) => {
            if (!slotTouchGesture || slotTouchGesture.pointerId !== pointer.id) return;
            const shouldRefund = !slotTouchGesture.cancelled && !slotTouchGesture.held;
            clearSlotTouch();
            if (shouldRefund) {
                event?.stopPropagation?.();
                this.refundItem(slotted);
            }
        });
        slotted.on('pointerupoutside', (pointer) => {
            if (slotTouchGesture && slotTouchGesture.pointerId === pointer.id) {
                clearSlotTouch();
            }
        });
        slotted.once('destroy', clearSlotTouch);

        this.scene.midContainer.add(slotted);
        if (!getSetting("reduceFlashing")) {
            const targetScaleX = slotted.scaleX;
            const targetScaleY = slotted.scaleY;
            slotted.setScale(targetScaleX * 1.18, targetScaleY * 1.18);
            this.phaserScene.tweens.add({
                targets: slotted,
                scaleX: targetScaleX,
                scaleY: targetScaleY,
                duration: 130,
                ease: "Back.easeOut"
            });
        }

        this.scene.beam[type] = name;
        this.scene.updateBeamPreview?.();
        this.scene.updateSelectionStates?.();
        this.scene.events.emit(`${type}_selected`, this.scene.coinCount);
        return true;
    }

    refundItem(el, silent = false) {
        if (!el || this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return;
        const type = el.getData('slotType');
        const name = el.getData('slotName');
        if (!type || !name || this.scene.beam[type] !== name) return;
        if (!silent && this.phaserScene?.tutorial && !this.phaserScene.tutorial.canInteract('refund', { type, name })) return;

        if (!silent) {
            audioManager.playSfx(this.phaserScene, "ui_click");
        }

        const cost = this.getItemCost(name);
        if (cost > 0) {
            this.scene.coinCount += cost;
            this.phaserScene.coinText?.setText(String(this.scene.coinCount));
            if (!silent) {
                this.scene.textBubbleVfx.showText(
                    `+${cost}`,
                    el.x,
                    el.y - 28,
                    750,
                    undefined,
                    "14px",
                    colors.panelFill,
                    colors.success
                );
            }
        }

        this.scene.beam[type] = null;
        this.scene.midContainer.remove(el);
        el.destroy();

        this.scene.updateBeamPreview?.();
        this.scene.updateRefreshButtons?.();
        this.scene.updateChargeButton?.();
        this.scene.updateSelectionStates?.();
        this.refreshAffordability();
        if (!silent) {
            this.phaserScene?.tutorial?.onPartRefunded?.(type, name);
        }
    }

    formatEffects(effects) {
        if (!Array.isArray(effects) || effects.length === 0) return '';
        const visible = effects.filter(ef => isEffectAllowedByRules(ef, gameState.rules));
        if (visible.length === 0) return '';
        return visible.map(ef => {
            switch (ef.type) {
                case 'cleanse':
                    return `Cleanse: ${(ef.removes || []).join(', ')}`;
                case 'heal':
                    return `Heal +${ef.value}`;
                case 'regen':
                    return `Regen +${ef.value}/t (${ef.duration}t)`;
                case 'spGain':
                    return `SP +${ef.value}`;
                case 'burn':
                    return `Burn ${ef.value}/t (${ef.duration}t)`;
                case 'poison':
                    return `Poison ${ef.value}/t (${ef.duration}t, stacks, -50% heal)`;
                case 'exposed':
                    return `Exposed -${Math.round((ef.value ?? 0.2) * 100)}% absorb (${ef.duration}t)`;
                case 'mired':
                    return `Mired: next hit -50% DMG`;
                case 'scalded':
                    return `Scalded: no shield/regen/leech (${ef.duration}t)`;
                case 'attack_up':
                    return `ATK +${ef.value}% (${ef.duration}t)`;
                case 'attack_down':
                    return `Enemy ATK -${ef.value}% (${ef.duration}t)`;
                case 'break_shield':
                    return `Break SP -${ef.value}`;
                default:
                    return ef.type;
            }
        }).join(' | ');
    }

    hideShop() {
        this.showEmptyHint();
    }
}
