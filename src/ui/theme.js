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
        fontFamily: FONT_FAMILY,
        fontSize: "14px",
        color: colors.text,
        stroke: "#090d16",
        strokeThickness: 3,
        shadow: {
            offsetX: 0,
            offsetY: 1,
            color: "#050810",
            blur: 0,
            fill: true
        }
    }
};

export const spacing = {
    unit: 8,
    xs: 8,
    sm: 16,
    md: 24,
    lg: 32,
    xl: 48,
    grid: (n) => n * 8
};
