import Phaser from "phaser";
import { colors, textStyles, hexToInt, spacing } from "./theme.js";
import audioManager from "../systems/audioManager.js";

const PHASER_MINOR = Number((Phaser.VERSION || "3.0.0").split(".")[1] || 0);
const SUPPORTS_NINESLICE = PHASER_MINOR >= 60;

const VARIANT_STYLES = {
    primary: {
        normalTint: 0xffffff,
        hoverTint: 0xffe4a8,
        pressTint: 0xc9b489,
        labelColor: colors.highlight
    },
    secondary: {
        normalTint: 0xc8d4ea,
        hoverTint: 0xe6efff,
        pressTint: 0x9aa6bd,
        labelColor: colors.text
    },
    danger: {
        normalTint: 0xe07068,
        hoverTint: 0xff938a,
        pressTint: 0xb04840,
        labelColor: colors.text
    }
};

/**
 * Create a 9-slice stone panel container.
 * @param {Phaser.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {object} [opts]
 * @returns {Phaser.GameObjects.Container}
 */
export function makePanel(scene, x, y, w, h, opts = {}) {
    const phaserScene = scene?.textures ? scene : (scene?.scene || scene);
    const { alpha = 1, tint = null, originX = 0.5, originY = 0.5 } = opts;
    const container = phaserScene.add.container(x, y);
    const offsetX = (0.5 - originX) * w;
    const offsetY = (0.5 - originY) * h;

    if (SUPPORTS_NINESLICE && phaserScene.textures?.exists("panel_stone") && typeof phaserScene.add.nineslice === "function") {
        const bg = phaserScene.add.nineslice(offsetX, offsetY, "panel_stone", null, w, h, 12, 12, 12, 12);
        bg.setOrigin(0.5);
        bg.setAlpha(alpha);
        if (tint !== null) bg.setTint(tint);
        container.add(bg);
        container.bg = bg;
    } else {
        const g = scene.add.graphics();
        g.fillStyle(hexToInt(colors.panelFill), alpha);
        g.fillRoundedRect(offsetX - w / 2, offsetY - h / 2, w, h, 6);
        g.lineStyle(3, hexToInt(colors.panelEdge), alpha);
        g.strokeRoundedRect(offsetX - w / 2, offsetY - h / 2, w, h, 6);
        container.add(g);
        container.bg = g;
    }

    container.panelWidth = w;
    container.panelHeight = h;
    return container;
}

/**
 * Create an interactive 9-slice button with normal/hover/pressed/disabled states in code.
 * Minimum hit area is 44x44px.
 * @param {Phaser.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {string} label
 * @param {object} [opts]
 * @returns {Phaser.GameObjects.Container}
 */
export function makeButton(scene, x, y, label, opts = {}) {
    const {
        w = 160,
        h = 48,
        variant = "primary",
        icon = null,
        onClick = null,
        fontSize = null,
        clickSfx = "ui_click"
    } = opts;

    const phaserScene = scene?.textures ? scene : (scene?.scene || scene);
    const btnW = Math.max(44, w);
    const btnH = Math.max(44, h);
    const styleCfg = VARIANT_STYLES[variant] || VARIANT_STYLES.primary;

    const container = phaserScene.add.container(x, y);
    const inner = phaserScene.add.container(0, 0);
    container.add(inner);

    let bg;
    if (SUPPORTS_NINESLICE && phaserScene.textures?.exists("btn_base") && typeof phaserScene.add.nineslice === "function") {
        bg = phaserScene.add.nineslice(0, 0, "btn_base", null, btnW, btnH, 10, 10, 10, 10);
        bg.setOrigin(0.5);
        bg.setTint(styleCfg.normalTint);
    } else {
        bg = phaserScene.add.rectangle(0, 0, btnW, btnH, hexToInt(colors.panelFill), 1);
        bg.setStrokeStyle(2, hexToInt(variant === "danger" ? colors.danger : colors.panelEdge), 1);
    }
    inner.add(bg);

    const labelStyle = {
        ...textStyles.LABEL,
        color: styleCfg.labelColor,
        ...(fontSize ? { fontSize: typeof fontSize === "number" ? `${fontSize}px` : fontSize } : {})
    };

    const textObj = phaserScene.add.text(0, 0, label, labelStyle).setOrigin(0.5);
    let iconObj = null;
    if (icon && phaserScene.textures?.exists(icon)) {
        iconObj = phaserScene.add.image(0, 0, icon).setOrigin(0.5);
        const iconSize = Math.min(24, btnH - 16);
        iconObj.setDisplaySize(iconSize, iconSize);
        const gap = spacing.xs;
        const totalW = iconSize + gap + textObj.width;
        iconObj.setX(-totalW / 2 + iconSize / 2);
        textObj.setX(-totalW / 2 + iconSize + gap + textObj.width / 2);
        inner.add(iconObj);
    }
    inner.add(textObj);

    const hitZone = scene.add.zone(0, 0, Math.max(44, btnW), Math.max(44, btnH)).setInteractive({ useHandCursor: true });
    container.add(hitZone);

    let isEnabled = true;
    let isHovered = false;
    let isPressed = false;

    const applyVisualState = () => {
        if (!isEnabled) {
            container.setAlpha(0.45);
            inner.setY(0);
            if (bg.setTint) bg.setTint(styleCfg.normalTint);
            return;
        }
        container.setAlpha(1);
        if (isPressed) {
            inner.setY(2);
            if (bg.setTint) bg.setTint(styleCfg.pressTint);
        } else if (isHovered) {
            inner.setY(0);
            if (bg.setTint) bg.setTint(styleCfg.hoverTint);
        } else {
            inner.setY(0);
            if (bg.setTint) bg.setTint(styleCfg.normalTint);
        }
    };

    hitZone.on("pointerover", () => {
        if (!isEnabled) return;
        isHovered = true;
        applyVisualState();
    });

    hitZone.on("pointerout", () => {
        isHovered = false;
        isPressed = false;
        applyVisualState();
    });

    hitZone.on("pointerdown", () => {
        if (!isEnabled) return;
        isPressed = true;
        applyVisualState();
    });

    hitZone.on("pointerup", () => {
        if (!isEnabled) return;
        const wasPressed = isPressed;
        isPressed = false;
        applyVisualState();
        if (wasPressed && typeof onClick === "function") {
            if (clickSfx) {
                audioManager.playSfx(phaserScene, clickSfx);
            }
            onClick();
        }
    });

    container.setEnabled = (enabled) => {
        isEnabled = Boolean(enabled);
        isHovered = false;
        isPressed = false;
        if (isEnabled) {
            hitZone.setInteractive({ useHandCursor: true });
        } else {
            hitZone.disableInteractive();
        }
        applyVisualState();
        return container;
    };

    container.setLabel = (newLabel) => {
        textObj.setText(newLabel);
        if (iconObj) {
            const gap = spacing.xs;
            const iconSize = iconObj.displayWidth;
            const totalW = iconSize + gap + textObj.width;
            iconObj.setX(-totalW / 2 + iconSize / 2);
            textObj.setX(-totalW / 2 + iconSize + gap + textObj.width / 2);
        }
        return container;
    };

    container.bg = bg;
    container.labelText = textObj;
    container.hitZone = hitZone;
    return container;
}

/**
 * Create a title plate with centered title text.
 * @param {Phaser.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {string} text
 * @param {object} [opts]
 * @returns {Phaser.GameObjects.Container}
 */
export function makeTitle(scene, x, y, text, opts = {}) {
    const phaserScene = scene?.textures ? scene : (scene?.scene || scene);
    const { w = 320, h = 64, color = colors.highlight, fontSize = "32px" } = opts;
    const container = phaserScene.add.container(x, y);

    if (phaserScene.textures?.exists("title_plate")) {
        const plate = phaserScene.add.image(0, 0, "title_plate").setOrigin(0.5);
        plate.setDisplaySize(w, h);
        container.add(plate);
        container.plate = plate;
    }

    const titleText = scene.add.text(0, -1, text, {
        ...textStyles.TITLE,
        fontSize,
        color
    }).setOrigin(0.5);
    container.add(titleText);
    container.titleText = titleText;

    return container;
}
