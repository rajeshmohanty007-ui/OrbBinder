import { colors, textStyles, hexToInt } from "../ui/theme.js";
import { makeButton } from "../ui/uiKit.js";
import { getSetting } from "../ui/settings.js";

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

export default class Shop {
    constructor(scene) {
        this.scene = scene;
        this.container = scene.add.container(648, 358);
        this.container.setDepth(4);

        this.create();
    }

    create() {
        this.container.setVisible(false);

        const cardBg = this.scene.add.graphics();
        cardBg.fillStyle(0x111829, 0.96);
        cardBg.fillRoundedRect(4, 0, 296, 168, 6);
        cardBg.lineStyle(1.5, hexToInt(colors.panelEdge), 0.55);
        cardBg.strokeRoundedRect(4, 0, 296, 168, 6);

        // Part icon socket
        cardBg.fillStyle(0x090d16, 0.95);
        cardBg.fillRoundedRect(12, 10, 76, 76, 4);
        cardBg.lineStyle(1, 0x2b3654, 1);
        cardBg.strokeRoundedRect(12, 10, 76, 76, 4);

        this.shopElement = this.scene.add.image(50, 48, "beamSheet").setOrigin(0.5);
        this.elBadgeIcon = this.scene.add.image(76, 74, "icon_fire").setOrigin(0.5);
        this.elBadgeIcon.setDisplaySize(20, 20);
        this.elBadgeIcon.setVisible(false);

        this.name = this.scene.add.text(100, 10, "", {
            ...textStyles.LABEL,
            fontSize: "18px",
            color: colors.text
        }).setOrigin(0, 0);

        this.statIcon = this.scene.add.image(108, 42, "icon_fire").setOrigin(0.5);
        this.statIcon.setDisplaySize(16, 16);
        this.damageLabel = this.scene.add.text(122, 34, "Damage", {
            ...textStyles.SMALL,
            color: colors.muted
        }).setOrigin(0, 0);
        this.damageValue = this.scene.add.text(204, 34, "", {
            ...textStyles.SMALL,
            color: colors.highlight
        }).setOrigin(0, 0);

        this.effectText = this.scene.add.text(100, 56, "", {
            ...textStyles.SMALL,
            color: "#c7d6eb",
            wordWrap: { width: 192 }
        }).setOrigin(0, 0);

        const phaserScene = this.scene.scene || this.scene;
        this.buyBtn = makeButton(phaserScene, 196, 138, "Buy", {
            w: 184,
            h: 44,
            variant: "primary",
            onClick: () => {
                this.buyItem(
                    this.selectedType,
                    this.selectedName,
                    this.selectedItem
                );
            }
        });
        // Position label left of coin chip inside buyBtn
        this.buyBtn.labelText.setX(-26);
        this.coinIcon = this.scene.add.image(20, 0, "pauseCoin", 1).setOrigin(0.5);
        this.coinIcon.setDisplaySize(18, 18);
        this.costText = this.scene.add.text(34, 0, "", {
            ...textStyles.LABEL,
            color: colors.highlight
        }).setOrigin(0, 0.5);
        this.buyBtn.add([this.coinIcon, this.costText]);

        this.container.add([
            cardBg,
            this.shopElement,
            this.elBadgeIcon,
            this.name,
            this.statIcon,
            this.damageLabel,
            this.damageValue,
            this.effectText,
            this.buyBtn
        ]);
    }

    refreshAffordability() {
        if (!this.buyBtn || !this.selectedName) return;
        const cost = this.scene.coinMap?.[this.selectedName] ?? this.selectedCost ?? 0;
        const affordable = this.scene.coinCount >= cost;
        this.buyBtn.setEnabled(affordable);
        this.costText?.setColor(affordable ? colors.highlight : colors.danger);
    }

    update(name, el) {
        this.selectedItem = el;
        this.container.setVisible(true);

        const currentElement =
            this.scene.data.core[name] ||
            this.scene.data.particle[name] ||
            this.scene.data.rings[name];
        let type = "";

        if (this.scene.data.core[name]) type = "core";
        else if (this.scene.data.particle[name]) type = "particle";
        else if (this.scene.data.rings[name]) type = "ring";

        this.shopElement.setTexture(el.texture.key, el.frame.name);
        this.shopElement.setDisplaySize(64, 64);

        const phaserScene = this.scene.scene || this.scene;
        const elKey = currentElement?.element;
        const elIconKey = ELEMENT_ICON_KEYS[elKey];
        if (elIconKey && phaserScene.textures?.exists(elIconKey)) {
            this.elBadgeIcon.setTexture(elIconKey).setDisplaySize(20, 20).setVisible(true);
            this.statIcon.setTexture(elIconKey).setDisplaySize(16, 16).setVisible(true);
        } else {
            this.elBadgeIcon.setVisible(false);
            this.statIcon.setVisible(false);
        }

        this.name.setText(capWord(name));
        this.name.setColor(colors[elKey] || colors.text);

        if (type === "particle") {
            this.damageLabel.setText("Core DMG");
            this.damageValue.setText(`+${currentElement.damage}%`);
            this.damageValue.setX(202);
        } else {
            this.damageLabel.setText("Damage");
            this.damageValue.setText(String(currentElement.damage ?? 0));
            this.damageValue.setX(188);
        }

        this.selectedCost = currentElement.cost;
        this.costText.setText(String(currentElement.cost));

        const effectsSummary = this.formatEffects(currentElement.effect);
        this.effectText.setText(effectsSummary || "No bonus effect.");
        this.effectText.setVisible(true);

        this.selectedName = name;
        this.selectedType = type;
        this.selectedItem = el;
        this.refreshAffordability();
    }
    buyItem(type, name, el) {
        if (this.scene.beamAnimationRunning) return;
        const containerHelper = {
            core: this.scene.coreContainer,
            particle: this.scene.particleContainer,
            ring: this.scene.ringContainer
        }
        const posHelper = {
            core: [45, 15],
            particle: [16, 71],
            ring: [76, 72]
        }
        const cost = this.scene.coinMap[name];
        if (this.scene.beam[type]) {
            this.scene.textBubbleVfx.showText("Already Selected " + type, 790, 454, 1000, textStyles.LABEL.fontFamily, "18px", colors.panelFill, colors.danger);
            return;
        }
        else if (!(cost <= this.scene.coinCount)) {
            this.scene.textBubbleVfx.showText("Not Enough Money", 790, 454, 1000, textStyles.LABEL.fontFamily, "18px", colors.panelFill, colors.danger);
            return;
        }
        else {
            this.scene.coinCount -= cost;
            this.scene.textBubbleVfx.showText(`-${cost}`, 658 + 132, 358 + 96, 1000, textStyles.LABEL.fontFamily, "24px", null, colors.danger);
            this.scene.textBubbleVfx.BreatheStop(el);
            el.clearTint?.();
            el.setData('slotType', type);
            el.setData('slotName', name);
            el.setData('shopGen', this.scene.getRowGen(type));
            el.setData('shopX', el.x);
            el.setData('shopY', el.y);
            el.setData('shopScaleX', el.scaleX);
            el.setData('shopScaleY', el.scaleY);

            containerHelper[type].remove(el);
            el.setPosition(posHelper[type][0], posHelper[type][1]);
            el.setInteractive({ useHandCursor: true });
            el.removeAllListeners('pointerdown');
            el.on('pointerdown', () => this.refundItem(el));

            this.scene.midContainer.add(el);
            if (getSetting("reduceFlashing")) {
                el.setScale(0.9);
            } else {
                el.setScale(1.18);
                this.scene.scene.tweens.add({
                    targets: el,
                    scale: 0.9,
                    duration: 150,
                    ease: "Back.easeOut"
                });
            }
            this.scene.beam[type] = name;
            this.scene.updateBeamPreview?.();
            this.scene.events.emit(`${type}_selected`, this.scene.coinCount);
        }
        this.selectedItem = null;
        this.hideShop();
        this.scene.selectionSystem.clearSelection();

    }
    refundItem(el) {
        if (!el || this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return;
        const type = el.getData('slotType');
        const name = el.getData('slotName');
        if (!type || !name || this.scene.beam[type] !== name) return;

        const containerHelper = {
            core: this.scene.coreContainer,
            particle: this.scene.particleContainer,
            ring: this.scene.ringContainer
        };

        const cost = this.scene.coinMap?.[name] ?? 0;
        if (cost > 0) {
            this.scene.coinCount += cost;
            this.scene.scene.coinText?.setText(this.scene.coinCount);
            const originX = this.scene.beamMakerContainer?.x ?? 96;
            const originY = this.scene.beamMakerContainer?.y ?? 344;
            this.scene.textBubbleVfx.showText(`+${cost}`, originX + el.x, originY + el.y, 800, textStyles.LABEL.fontFamily, "18px", colors.panelFill, colors.success);
        }

        this.scene.beam[type] = null;
        this.scene.midContainer.remove(el);
        el.removeAllListeners('pointerdown');

        const targetContainer = containerHelper[type];
        if (el.getData('shopGen') === this.scene.getRowGen(type) && targetContainer?.scene) {
            el.setPosition(el.getData('shopX'), el.getData('shopY'));
            el.setScale(el.getData('shopScaleX') ?? 1, el.getData('shopScaleY') ?? 1);
            const baseTint = el.getData('baseTint');
            if (baseTint !== null && baseTint !== undefined) {
                el.setTint(baseTint);
            } else {
                el.clearTint?.();
            }
            if (type === 'core' && (this.scene.data.core[name]?.cost ?? 0) >= 10) {
                this.scene.textBubbleVfx.Breathe(el);
            }
            this.scene.partRender.bindPartSelectHandler(type, name, el);
            targetContainer.add(el);
        } else {
            el.destroy();
        }

        this.scene.updateBeamPreview?.();
        this.scene.updateRefreshButtons?.();
        this.scene.updateChargeButton?.();
        this.refreshAffordability();
    }
    formatEffects(effects) {
        if (!Array.isArray(effects) || effects.length === 0) return '';
        return effects.map(ef => {
            switch (ef.type) {
                case 'cleanse':
                    return `Cleanse: ${(ef.removes || []).join(', ')}`;
                case 'heal':
                    return `Heal +${ef.value}`;
                case 'spGain':
                    return `SP +${ef.value}`;
                case 'burn':
                    return `Burn ${ef.value}/t (${ef.duration}t)`;
                case 'poison':
                    return `Poison ${ef.value}/t (${ef.duration}t)`;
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
        this.container.setVisible(false);
    }
}