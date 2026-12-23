import Phaser from "phaser";
import audioManager from "./audioManager.js";

export default class selectionSystem {
    constructor(scene) {
        this.scene = scene; // BeamUI
        this.highlighted = null; // { type, name, el }
        this.highLighter = null;
    }

    isHighlighted(type, name) {
        return Boolean(
            this.highlighted &&
            this.highlighted.type === type &&
            this.highlighted.name === name
        );
    }

    /**
     * Two-step click/tap state flow:
     * 1) First click/tap (or different option): highlight + show details.
     * 2) Second click/tap on the SAME highlighted option: buy/equip (or shake price if unaffordable).
     */
    handleTileTap(type, name, el) {
        if (this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return;
        if (this.scene.scene?.tutorial && !this.scene.scene.tutorial.canInteract('tile', { type, name })) return;

        if (this.isHighlighted(type, name)) {
            const bought = this.scene.shop.buyItem(type, name);
            if (bought) {
                this.clearSelection();
            } else {
                audioManager.playSfx(this.scene.scene, "ui_error");
                this.scene.shop.shakePrice?.();
            }
            return;
        }

        const container = type === 'core' ? this.scene.coreContainer : this.scene.particleContainer;
        this.showHighLighter(type, name, el, container);
        audioManager.playSfx(this.scene.scene, "option_select");
    }

    selectCore(name, el) {
        this.handleTileTap('core', name, el);
    }

    selectParticle(name, el) {
        this.handleTileTap('particle', name, el);
    }

    showHighLighter(type, name, el, container) {
        if (!el || !container) return;
        this.destroyHighlighter();

        const size = el.btnW || this.scene.getStripLayout?.().tileSize || 48;
        this.highLighter = this.scene.add.image(el.x, el.y, 'highlighter');
        this.highLighter.setDisplaySize(size, size);
        this.highLighter.setOrigin(0, 0);
        const nearest = Phaser?.Textures?.FilterMode?.NEAREST;
        if (nearest !== undefined) {
            this.highLighter.texture?.setFilter?.(nearest);
        }
        container.add(this.highLighter);

        this.highlighted = { type, name, el };
        this.scene.shop.showDetails(name);
        this.scene.scene?.tutorial?.onTilePreviewed?.(type, name, el);
    }

    previewHover(name) {
        if (this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return;
        if (this.scene.scene?.tutorial && !this.scene.scene.tutorial.canHoverTile?.(name)) return;
        this.scene.shop.showDetails(name);
    }

    endHover() {
        if (this.highlighted) {
            this.scene.shop.showDetails(this.highlighted.name);
        } else {
            this.scene.shop.showEmptyHint();
        }
    }

    destroyHighlighter() {
        if (this.highLighter) {
            this.highLighter.destroy();
            this.highLighter = null;
        }
    }

    clearSelection() {
        this.highlighted = null;
        this.destroyHighlighter();
        this.scene.shop?.showEmptyHint?.();
    }
}
