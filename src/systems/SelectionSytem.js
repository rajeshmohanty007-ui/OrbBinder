import audioManager from "./audioManager.js";

export default class selectionSystem {
    constructor(scene) {
        this.scene = scene; // BeamUI
    }

    /**
     * One-tap buy/equip flow:
     * - If affordable: buy/equip immediately.
     * - If unaffordable: show details, play error sound, and shake the price.
     */
    handleTileTap(type, name, el) {
        if (this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return;
        if (this.scene.scene?.tutorial && !this.scene.scene.tutorial.canInteract('tile', { type, name })) return;

        const bought = this.scene.shop.buyItem(type, name);
        if (bought) {
            this.clearSelection();
        } else {
            this.scene.shop.showDetails(name);
            audioManager.playSfx(this.scene.scene, "ui_error");
            this.scene.shop.shakePrice?.();
            this.scene.scene?.tutorial?.onTilePreviewed?.(type, name, el);
        }
    }

    selectCore(name, el) {
        this.handleTileTap('core', name, el);
    }

    selectParticle(name, el) {
        this.handleTileTap('particle', name, el);
    }

    showHoldDetails(type, name, el) {
        if (this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return;
        if (this.scene.scene?.tutorial && !this.scene.scene.tutorial.canHoverTile?.(name)) return;
        this.scene.shop.showDetails(name);
        audioManager.playSfx(this.scene.scene, "option_select");
        this.scene.scene?.tutorial?.onTilePreviewed?.(type, name, el);
    }

    previewHover(name) {
        if (this.scene.beamAnimationRunning || this.scene.menuEnabled === false) return;
        if (this.scene.scene?.tutorial && !this.scene.scene.tutorial.canHoverTile?.(name)) return;
        this.scene.shop.showDetails(name);
    }

    endHover() {
        this.scene.shop.showEmptyHint();
    }

    clearSelection() {
        this.scene.shop?.showEmptyHint?.();
    }
}
