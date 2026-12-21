import visuals from "../data/visuals.json";
import enemyAnims from "../data/enemyAnims.json";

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
    const hasManifestVariant = Object.prototype.hasOwnProperty.call(enemyAnims.variants, variant);
    if (!hasManifestVariant && !Object.prototype.hasOwnProperty.call(visuals.variants, variant)) {
        console.warn(`Unknown enemy variant "${variant}", falling back to "grunt".`);
        variant = "grunt";
    }

    if (hasManifestVariant) {
        const mCfg = enemyAnims.variants[variant];
        const fxTexture = `${variant}Fx_${element}`;

        const getMoveVisual = (move) => {
            const resolvedMove = Object.prototype.hasOwnProperty.call(mCfg.moves, move)
                ? move
                : mCfg.fallbackMove;
            const moveCfg = mCfg.moves[resolvedMove];
            return {
                anim: `${variant}-${element}-${resolvedMove}`,
                fps: moveCfg.fps,
                delivery: moveCfg.delivery,
                launchFrames: moveCfg.launchFrames ?? null,
                fxTexture: moveCfg.fx ? fxTexture : null,
                fxAnim: moveCfg.fx ? `${variant}Fx-${element}-${moveCfg.fx.name}` : null,
                flightMs: moveCfg.flightMs ?? null,
                lungePx: moveCfg.lungePx ?? null,
                impactFrame: moveCfg.impactFrame ?? null,
                shake: moveCfg.shake ?? null
            };
        };

        return {
            texture: `${variant}_${element}`,
            idleAnim: `${variant}-${element}-idle`,
            scale: mCfg.scale,
            yOffset: mCfg.yOffset ?? 0,
            idleTimeScale: 1,
            variant,
            element,
            getMoveVisual
        };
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
