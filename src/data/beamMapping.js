import db from "./db.json";

/**
 * Maps every core defined in db.json to its organized beam spritesheet paths,
 * Phaser texture keys, and animation keys.
 */
export const BEAM_ASSET_MAP = Object.fromEntries(
    Object.entries(db.core).map(([core, meta]) => {
        const element = meta.element;
        const basePath = `/src/assets/beams/${element}/${core}/${core}`;
        return [
            core,
            {
                core,
                element,
                textures: {
                    start: `${core}Srt`,
                    mid: `${core}Mid`,
                    end: `${core}End`
                },
                paths: {
                    start: `${basePath}Start.png`,
                    mid: `${basePath}Mid.png`,
                    end: `${basePath}End.png`
                },
                anims: {
                    startInit: `${core}-start-init`,
                    startRep: `${core}-start-rep`,
                    mid: `${core}-mid`,
                    end: `${core}-end`
                }
            }
        ];
    })
);

/**
 * Returns the beam configuration for a given core key, defaulting to pyro.
 * @param {string | null | undefined} core
 */
export function getBeamConfig(core) {
    return BEAM_ASSET_MAP[core] || BEAM_ASSET_MAP.pyro;
}
