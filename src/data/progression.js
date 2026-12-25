export const ENDLESS_UNLOCK_LEVEL = 5;
const LEVEL_STORAGE_KEY = "level";
const TUTORIAL_SEEN_KEY = "ob_tutorial_seen";

export function getClearedLevel() {
    try {
        if (typeof localStorage === "undefined") return 0;
        const parsed = Number(localStorage.getItem(LEVEL_STORAGE_KEY));
        return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
    } catch {
        return 0;
    }
}

export function hasClearedLevel(levelNumber) {
    const n = Number(levelNumber);
    if (!Number.isFinite(n) || n <= 0) return false;
    return getClearedLevel() >= Math.floor(n);
}

export function isEndlessUnlocked() {
    return getClearedLevel() >= ENDLESS_UNLOCK_LEVEL;
}

export function getSeenLessons() {
    try {
        if (typeof localStorage === "undefined") return new Set();
        const raw = localStorage.getItem(TUTORIAL_SEEN_KEY);
        if (!raw) return new Set();
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return new Set();
        return new Set(parsed.filter(id => typeof id === "string" && id.length > 0));
    } catch {
        return new Set();
    }
}

export function isLessonSeen(lessonId) {
    if (!lessonId || typeof lessonId !== "string") return false;
    return getSeenLessons().has(lessonId);
}

export function markLessonSeen(lessonId) {
    if (!lessonId || typeof lessonId !== "string") return;
    try {
        if (typeof localStorage === "undefined") return;
        const set = getSeenLessons();
        if (set.has(lessonId)) return;
        set.add(lessonId);
        localStorage.setItem(TUTORIAL_SEEN_KEY, JSON.stringify([...set]));
    } catch {
        // Ignore storage errors
    }
}

export function clearProgressionStorage() {
    try {
        if (typeof localStorage === "undefined") return;
        localStorage.removeItem(LEVEL_STORAGE_KEY);
        localStorage.removeItem(TUTORIAL_SEEN_KEY);
    } catch {
        // Ignore storage errors
    }
}
