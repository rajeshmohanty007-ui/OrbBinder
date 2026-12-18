const RECORDS_KEY = "ob_records";

function createDefaultRecords() {
    return {
        wins: 0,
        defeats: 0,
        bestStars: {},
        fastestTurns: {},
        highestLegacy: {
            fire: 0,
            water: 0,
            wind: 0,
            earth: 0
        }
    };
}

export function getRecords() {
    try {
        const raw = localStorage.getItem(RECORDS_KEY);
        if (!raw) return createDefaultRecords();
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return createDefaultRecords();
        const def = createDefaultRecords();
        return {
            wins: Number.isFinite(parsed.wins) ? parsed.wins : 0,
            defeats: Number.isFinite(parsed.defeats) ? parsed.defeats : 0,
            bestStars: parsed.bestStars && typeof parsed.bestStars === "object" ? { ...parsed.bestStars } : {},
            fastestTurns: parsed.fastestTurns && typeof parsed.fastestTurns === "object" ? { ...parsed.fastestTurns } : {},
            highestLegacy: {
                ...def.highestLegacy,
                ...(parsed.highestLegacy && typeof parsed.highestLegacy === "object" ? parsed.highestLegacy : {})
            }
        };
    } catch {
        return createDefaultRecords();
    }
}

export function recordResult({ level, won, stars = 0, turns = 0, hpPct = 0, legacyPeak = {} } = {}) {
    const rec = getRecords();

    if (won) {
        rec.wins += 1;
    } else {
        rec.defeats += 1;
    }

    const lvlKey = level != null ? String(level) : null;
    if (lvlKey && won) {
        const prevStars = Number(rec.bestStars[lvlKey] ?? 0);
        if (stars > prevStars) {
            rec.bestStars[lvlKey] = stars;
        }
        if (Number.isFinite(turns) && turns > 0) {
            const prevFastest = rec.fastestTurns[lvlKey];
            if (!Number.isFinite(prevFastest) || turns < prevFastest) {
                rec.fastestTurns[lvlKey] = turns;
            }
        }
    }

    if (legacyPeak && typeof legacyPeak === "object") {
        Object.keys(rec.highestLegacy).forEach((el) => {
            const val = Number(legacyPeak[el] ?? 0);
            if (Number.isFinite(val) && val > rec.highestLegacy[el]) {
                rec.highestLegacy[el] = val;
            }
        });
    }

    try {
        localStorage.setItem(RECORDS_KEY, JSON.stringify(rec));
    } catch {
        // Ignore storage errors
    }
    return rec;
}
