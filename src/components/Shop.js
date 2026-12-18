export default class Shop {
    constructor(scene) {
        this.scene = scene;
        this.container = scene.add.container(648, 358);

        this.create();
    }

    create() {
        this.container.setVisible(false);
        this.shopElement = this.scene.add.image(0, 0);
        this.shopElement.setOrigin(0, 0);
        this.shopElement.setScale(2);

        this.name = this.scene.add.text(132, 16, '', { color: "#7ee326ff", backgroundColor: "#000000", padding: { x: 10, y: 5 } });

        this.damageLabel = this.scene.add.text(132, 48, 'Damage', { color: '#eece2eff', backgroundColor: "#000000", padding: { x: 10, y: 5 } });

        this.damageValue = this.scene.add.text(200, 48, '', { color: '#eece2eff', backgroundColor: "#000000", padding: { x: 10, y: 5 } });

        this.effectText = this.scene.add.text(132, 74, '', {
            fontSize: '11px',
            fontFamily: 'Arial',
            color: '#bfe8ff',
            backgroundColor: '#000000cc',
            padding: { x: 6, y: 3 },
            wordWrap: { width: 176 }
        });

        this.buyBtn = this.scene.add.rectangle(
            132, 108, 100, 40, 0x1d5f00
        );
        this.buyBtn.setOrigin(0, 0);
        this.buyBtn.setInteractive({
            useHandCursor: true
        });

        this.buyBtn.on('pointerdown', () => {
            this.buyItem(
                this.selectedType,
                this.selectedName,
                this.selectedItem
            );
        });
        this.buyBtnText = this.scene.add.text(136, 118, 'Buy');
        this.costText = this.scene.add.text(180, 118, '');
        this.coinIcon = this.scene.add.image(210, 126, 'pauseCoin', 1);
        this.coinIcon.setScale(0.5);

        this.container.add([
            this.shopElement,
            this.name,
            this.damageLabel,
            this.damageValue,
            this.effectText,
            this.buyBtn,
            this.buyBtnText,
            this.costText,
            this.coinIcon
        ]);
    }
    update(name, el) {
        const elementColor = {
            fire: "#ff4400ff",
            earth: "#eeee09ff",
            water: "#14cfefff",
            wind: "#f7f6e7ff"
        }
        this.selectedItem = el;
        this.container.setVisible(true);

        const currentElement =
            this.scene.data.core[name] ||
            this.scene.data.particle[name] ||
            this.scene.data.rings[name];
        let type = '';

        if (this.scene.data.core[name]) type = 'core';
        else if (this.scene.data.particle[name]) type = 'particle';
        else if (this.scene.data.rings[name]) type = 'ring';

        this.shopElement.setTexture(
            el.texture.key,
            el.frame.name
        );

        this.name.setText(name);
        this.name.setColor(elementColor[currentElement.element] || "#ffffffff");
        if (type === 'particle') {
            this.damageLabel.setText('Core Dmg');
            this.damageValue.setText(`+${currentElement.damage}%`);
            this.damageValue.setX(210);
        } else {
            this.damageLabel.setText('Damage');
            this.damageValue.setText(currentElement.damage);
            this.damageValue.setX(200);
        }
        this.costText.setText(currentElement.cost);
        const effectsSummary = this.formatEffects(currentElement.effect);
        this.effectText.setText(effectsSummary);
        this.effectText.setVisible(Boolean(effectsSummary));

        this.selectedName = name;
        this.selectedType = type;
        this.selectedItem = el;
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
            this.scene.textBubbleVfx.showText("Already Selected " + type, 790, 454, 1000, "arial", "24px", "#000", "#ff0000");
            return;
        }
        else if (!(cost <= this.scene.coinCount)) {
            this.scene.textBubbleVfx.showText("Not Enough Money", 790, 454, 1000, "arial", "24px", "#000", "#ff0000");
            return;
        }
        else {
            this.scene.coinCount -= cost;
            this.scene.textBubbleVfx.showText(`-${cost}`, 658 + 132, 358 + 96, 1000, "Fantasy", "32px", null, "#ef2828ff");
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
            el.setScale(0.9);
            el.setInteractive({ useHandCursor: true });
            el.removeAllListeners('pointerdown');
            el.on('pointerdown', () => this.refundItem(el));

            this.scene.midContainer.add(el);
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
            this.scene.textBubbleVfx.showText(`+${cost}`, originX + el.x, originY + el.y, 800, "Arial", "20px", "#000", "#66ff99");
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