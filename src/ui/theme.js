import Phaser from "phaser";
import visuals from "../data/visuals.json";

/**
 * Convert a '#rrggbb' hex string to a 0xrrggbb integer for Phaser tint/fill.
 * @param {string} hex
 * @returns {number}
 */
export function hexToInt(hex) {
    return parseInt(String(hex).replace("#", ""), 16);
}

export const colors = {
    panelFill: "#141a2b",
    panelEdge: "#e0a030",
    highlight: "#ffd27a",
    text: "#f2e6c9",
    muted: "#9aa3b8",
    danger: "#c0463c",
    success: "#5fb878",
    ...visuals.elementColors
};

export const FONT_FAMILY = "'Pixelify Sans', Arial, sans-serif";
export const CLEAN_FONT_FAMILY = "Inter, 'Segoe UI', Roboto, Arial, sans-serif";

export const textStyles = {
    TITLE: {
        fontFamily: FONT_FAMILY,
        fontSize: "32px",
        fontStyle: "bold",
        color: colors.text,
        stroke: "#090d16",
        strokeThickness: 5,
        shadow: {
            offsetX: 0,
            offsetY: 3,
            color: "#050810",
            blur: 0,
            fill: true
        }
    },
    LABEL: {
        fontFamily: FONT_FAMILY,
        fontSize: "16px",
        fontStyle: "bold",
        color: colors.text,
        stroke: "#090d16",
        strokeThickness: 3,
        shadow: {
            offsetX: 0,
            offsetY: 2,
            color: "#050810",
            blur: 0,
            fill: true
        }
    },
    SMALL: {
        fontFamily: CLEAN_FONT_FAMILY,
        fontSize: "12px",
        color: colors.text,
        stroke: "#090d16",
        strokeThickness: 2
    },
    CLEAN: {
        fontFamily: CLEAN_FONT_FAMILY,
        fontSize: "12px",
        color: colors.text,
        stroke: "#090d16",
        strokeThickness: 2
    },
    NUMBER: {
        fontFamily: CLEAN_FONT_FAMILY,
        fontSize: "14px",
        fontStyle: "bold",
        color: colors.text,
        stroke: "#090d16",
        strokeThickness: 3
    }
};

/**
 * Compute crisp text backing resolution matching devicePixelRatio and Scale Manager display zoom.
 * @param {Phaser.Scene} scene
 * @returns {number}
 */
export function getCleanTextResolution(scene) {
    const dpr = (typeof window !== "undefined" && Number.isFinite(window.devicePixelRatio))
        ? window.devicePixelRatio
        : 1;
    const canvas = scene?.sys?.game?.canvas;
    const baseW = scene?.scale?.width || 960;
    const displayScale = (canvas && canvas.clientWidth > 0 && baseW > 0)
        ? (canvas.clientWidth / baseW)
        : 1;
    return Math.min(4, Math.max(1, Number((dpr * Math.max(1, displayScale)).toFixed(2))));
}

/**
 * Apply linear texture filtering and current display resolution to a clean Text object.
 * Leaves icon/sprite textures untouched (nearest-neighbour).
 * @param {Phaser.Scene} scene
 * @param {Phaser.GameObjects.Text} textObj
 */
export function configureCleanText(scene, textObj) {
    if (!textObj || !textObj.active) return textObj;
    const res = getCleanTextResolution(scene);
    textObj.setResolution?.(res);
    const linear = Phaser?.Textures?.FilterMode?.LINEAR;
    if (linear !== undefined) {
        textObj.texture?.setFilter?.(linear);
    }
    return textObj;
}

/**
 * Shared HUD text factory supporting three styles:
 * - "pixel": Pixelify Sans for titles, buttons, and labels
 * - "clean": System sans stack with crisp DPR/Scale resolution and linear filtering
 * - "number": Bold system sans stack with the same crisp DPR/Scale resolution, linear filtering, and resize tracking
 * @param {Phaser.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {string} content
 * @param {"pixel"|"clean"|"number"} [variant]
 * @param {object} [styleOverrides]
 */
export function makeText(scene, x, y, content, variant = "clean", styleOverrides = {}) {
    const baseStyle = variant === "pixel"
        ? textStyles.LABEL
        : (variant === "number" ? textStyles.NUMBER : textStyles.CLEAN);
    const merged = { ...baseStyle, ...styleOverrides };
    const textObj = scene.add.text(x, y, content, merged);
    textObj.setData?.("textVariant", variant);

    if (variant === "clean" || variant === "number") {
        configureCleanText(scene, textObj);
        if (!scene._cleanTexts) {
            scene._cleanTexts = new Set();
        }
        scene._cleanTexts.add(textObj);
        textObj.once?.("destroy", () => {
            scene._cleanTexts?.delete(textObj);
        });
    }
    return textObj;
}

/**
 * Re-apply resolution and linear filtering to all tracked clean Text objects on resize.
 * @param {Phaser.Scene} scene
 */
export function refreshCleanTexts(scene) {
    if (!scene?._cleanTexts) return;
    for (const txt of scene._cleanTexts) {
        if (txt && txt.active) {
            configureCleanText(scene, txt);
        } else {
            scene._cleanTexts.delete(txt);
        }
    }
}

export const spacing = {
    unit: 8,
    xs: 8,
    sm: 16,
    md: 24,
    lg: 32,
    xl: 48,
    grid: (n) => n * 8
};
