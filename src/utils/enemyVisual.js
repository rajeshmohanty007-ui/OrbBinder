import visuals from "../data/visuals.json";

export const ENEMY_ELEMENTS = ["fire", "water", "wind", "earth"];

/**
 * Resolve element-specific sprite/projectile textures, animations, and variant scaling.
 * @param {object} enemy
 */
export function getEnemyVisual(enemy) {
    let element = enemy?.element;
    if (!ENEMY_ELEMENTS.includes(element)) {
        console.warn(`Unknown enemy element "${element}", falling back to "fire".`);
        element = "fire";
    }

    let variant = enemy?.variant || "grunt";
    if (!Object.prototype.hasOwnProperty.call(visuals.variants, variant)) {
        console.warn(`Unknown enemy variant "${variant}", falling back to "grunt".`);
        variant = "grunt";
    }

    const vCfg = visuals.variants[variant];

    return {
        texture: `creeper_${element}`,
        idleAnim: `creeper-${element}-idle`,
        attackAnim: `creeper-${element}-attack`,
        ballTexture: `poisonBall_${element}`,
        ballAnim: `poisonBall-${element}`,
        scale: vCfg.scale,
        ballScale: vCfg.ballScale,
        idleTimeScale: vCfg.idleTimeScale,
        variant,
        element
    };
}
