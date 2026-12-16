import balance from "./balance.json";
import level1 from "./levels/level1.json";
import level2 from "./levels/level2.json";
import level3 from "./levels/level3.json";
import level4 from "./levels/level4.json";
import level5 from "./levels/level5.json";
import level6 from "./levels/level6.json";
import level7 from "./levels/level7.json";
import level8 from "./levels/level8.json";
import level9 from "./levels/level9.json";
import level10 from "./levels/level10.json";

const VALID_ELEMENTS = new Set(Object.keys(balance.elementMatrix));

export const levels = {
    1: level1,
    2: level2,
    3: level3,
    4: level4,
    5: level5,
    6: level6,
    7: level7,
    8: level8,
    9: level9,
    10: level10
};

export function validateLevelElements(levelData, levelNumber) {
    if (!Array.isArray(levelData)) return levelData;
    levelData.forEach((enemy, index) => {
        if (!enemy || !VALID_ELEMENTS.has(enemy.element)) {
            console.warn(
                `Invalid enemy element "${enemy?.element}" in level ${levelNumber ?? "?"} (enemy #${index + 1}: ${enemy?.name ?? "unknown"}). Expected one of: ${[...VALID_ELEMENTS].join(", ")}. Using multiplier 1.`
            );
        }
    });
    return levelData;
}

export function getLevel(levelNumber) {
    const levelData = levels[levelNumber] || level1;
    return validateLevelElements(levelData, levelNumber);
}

export default levels;
