import visuals from "../data/visuals.json";
import enemyAnims from "../data/enemyAnims.json";
import bossAnims from "../data/bossAnims.json";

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
    const bossSpriteKey = enemy?.bossSprite;
    if (bossSpriteKey && Object.prototype.hasOwnProperty.call(bossAnims, bossSpriteKey)) {
        const bCfg = bossAnims[bossSpriteKey];
        const bossEl = bCfg.element || element;
        const fxTexture = `${bossSpriteKey}Fx_${bossEl}`;

        const getMoveVisual = (move) => {
            const resolvedMove = Object.prototype.hasOwnProperty.call(bCfg.moves, move)
                ? move
                : bCfg.fallbackMove;
            const moveCfg = bCfg.moves[resolvedMove];
            return {
                anim: `${bossSpriteKey}-${bossEl}-${resolvedMove}`,
                fps: moveCfg.fps,
                delivery: moveCfg.delivery,
                launchFrames: moveCfg.launchFrames ?? null,
                launchPoint: moveCfg.launchPoint ?? null,
                fxTexture: moveCfg.fx ? fxTexture : null,
                fxAnim: moveCfg.fx ? `${bossSpriteKey}Fx-${bossEl}-${moveCfg.fx.name}` : null,
                fxScale: moveCfg.fx?.scale ?? 1,
                flightMs: moveCfg.flightMs ?? null,
                lungePx: moveCfg.lungePx ?? null,
                impactFrame: moveCfg.impactFrame ?? null,
                shake: moveCfg.shake ?? null
            };
        };

        return {
            texture: `${bossSpriteKey}_${bossEl}`,
            idleAnim: `${bossSpriteKey}-${bossEl}-idle`,
            entryAnim: `${bossSpriteKey}-${bossEl}-entry`,
            entryStartFrame: bCfg.entry?.start ?? 8,
            entryShakeFrame: bCfg.entry?.shakeFrame ?? 4,
            bannerName: bCfg.name,
            isBossSprite: true,
            isScaledBoss: false,
            frameWidth: bCfg.frameWidth ?? 128,
            frameHeight: bCfg.frameHeight ?? 128,
            feetOffset: bCfg.feetOffset ?? 4,
            scale: bCfg.scale ?? 1,
            yOffset: 0,
            idleTimeScale: 1,
            variant,
            element: bossEl,
            getMoveVisual
        };
    }

    const isScaledBoss = enemy?.tier === "boss";
    const bossScaleMult = isScaledBoss ? 1.5 : 1;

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
                launchPoint: null,
                fxTexture: moveCfg.fx ? fxTexture : null,
                fxAnim: moveCfg.fx ? `${variant}Fx-${element}-${moveCfg.fx.name}` : null,
                fxScale: bossScaleMult,
                flightMs: moveCfg.flightMs ?? null,
                lungePx: moveCfg.lungePx ?? null,
                impactFrame: moveCfg.impactFrame ?? null,
                shake: moveCfg.shake ?? null
            };
        };

        return {
            texture: `${variant}_${element}`,
            idleAnim: `${variant}-${element}-idle`,
            bannerName: isScaledBoss ? "BOSS" : null,
            isBossSprite: false,
            isScaledBoss,
            frameWidth: 64,
            frameHeight: 64,
            feetOffset: 0,
            scale: mCfg.scale * bossScaleMult,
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
        bannerName: isScaledBoss ? "BOSS" : null,
        isBossSprite: false,
        isScaledBoss,
        frameWidth: 64,
        frameHeight: 64,
        feetOffset: 0,
        scale: vCfg.scale * bossScaleMult,
        ballScale: vCfg.ballScale * bossScaleMult,
        heavyBallScale: visuals.heavyBallScale * bossScaleMult,
        idleTimeScale: vCfg.idleTimeScale,
        variant,
        element
    };
}
