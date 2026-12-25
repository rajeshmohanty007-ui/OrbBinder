import { NICKNAME_RE } from "./config.ts";

const EXACT_BLOCKED_TOKENS = new Set([
    "ass",
    "asshole",
    "bastard",
    "bitch",
    "cock",
    "cunt",
    "dick",
    "fag",
    "faggot",
    "fuck",
    "nigger",
    "nigga",
    "pussy",
    "retard",
    "shit",
    "slut",
    "twat",
    "whore"
]);

const SUBSTRING_BLOCKED = [
    "asshole",
    "bitch",
    "faggot",
    "fuck",
    "nigger",
    "nigga",
    "retard",
    "whore"
];

function normalizeLeet(str: string): string {
    return str
        .toLowerCase()
        .replace(/0/g, "o")
        .replace(/1/g, "i")
        .replace(/3/g, "e")
        .replace(/4/g, "a")
        .replace(/5/g, "s")
        .replace(/7/g, "t");
}

function isProfane(nickname: string): boolean {
    const tokens = nickname.toLowerCase().split(/[\s_-]+/).filter(Boolean);
    for (const token of tokens) {
        if (EXACT_BLOCKED_TOKENS.has(token) || EXACT_BLOCKED_TOKENS.has(normalizeLeet(token))) {
            return true;
        }
    }
    const collapsed = normalizeLeet(nickname.replace(/[\s_-]+/g, ""));
    for (const word of SUBSTRING_BLOCKED) {
        if (collapsed.includes(word)) {
            return true;
        }
    }
    return false;
}

export function normalizeNickname(raw: string): string {
    return raw.trim().replace(/\s+/g, " ");
}

export function validateNickname(
    raw: unknown
): { ok: true; nickname: string } | { ok: false; error: string } {
    if (typeof raw !== "string") {
        return { ok: false, error: "Invalid nickname" };
    }
    const clean = normalizeNickname(raw);
    if (!NICKNAME_RE.test(clean)) {
        return {
            ok: false,
            error: "Nickname must be 3-16 characters (letters, digits, space, _ or -)"
        };
    }
    if (!/[A-Za-z0-9]/.test(clean)) {
        return {
            ok: false,
            error: "Nickname must include at least one letter or digit"
        };
    }
    if (isProfane(clean)) {
        return {
            ok: false,
            error: "Please choose a different nickname"
        };
    }
    return { ok: true, nickname: clean };
}
