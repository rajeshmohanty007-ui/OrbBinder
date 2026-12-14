import { BEAM_ASSET_MAP } from "../data/beamMapping";

function createAnimIfMissing(scene, config) {
    if (!scene.anims.exists(config.key)) {
        scene.anims.create(config);
    }
}

/**
 * Registers start-init, start-rep, mid, and end animations for every core in db.json.
 * @param {Phaser.Scene} scene
 */
export function registerBeamAnimations(scene) {
    Object.values(BEAM_ASSET_MAP).forEach(({ textures, anims }) => {
        createAnimIfMissing(scene, {
            key: anims.startInit,
            frames: scene.anims.generateFrameNumbers(textures.start, { start: 0, end: 1 }),
            frameRate: 2,
            repeat: 0
        });
        createAnimIfMissing(scene, {
            key: anims.startRep,
            frames: scene.anims.generateFrameNumbers(textures.start, { start: 2, end: 5 }),
            frameRate: 6,
            repeat: -1
        });
        createAnimIfMissing(scene, {
            key: anims.mid,
            frames: scene.anims.generateFrameNumbers(textures.mid, { start: 0, end: 5 }),
            frameRate: 6,
            repeat: -1
        });
        createAnimIfMissing(scene, {
            key: anims.end,
            frames: scene.anims.generateFrameNumbers(textures.end, { start: 0, end: 3 }),
            frameRate: 6,
            repeat: -1
        });
    });
}

