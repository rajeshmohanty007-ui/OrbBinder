const REQUEST_TIMEOUT_MS = 8000;

const SUBJECT_MAP = {
    feedback: "Feedback",
    leaderboard: "Leaderboard",
    score: "Score submission",
    sync: "Score sync"
};

/**
 * Map an API failure (or raw error) to a safe, player-friendly message.
 * Keeps the original technical detail in console.warn for debugging.
 * @param {object|string|Error|null} err
 * @param {"feedback"|"leaderboard"|"score"|"sync"} [subject="feedback"]
 * @returns {string}
 */
export function getFriendlyErrorMessage(err, subject = "feedback") {
    const label = SUBJECT_MAP[subject] || "This feature";
    const status = typeof err === "object" && err !== null ? Number(err.status ?? 0) : 0;
    const raw = typeof err === "string"
        ? err
        : (err?.rawError ?? err?.error ?? err?.message ?? "");
    const text = String(raw).toLowerCase();

    if (err !== null && err !== undefined) {
        console.warn(`[api:${subject}]`, { status, error: raw || err });
    }

    if (status === 429 || text.includes("rate limit") || text.includes("too many")) {
        return "Too many tries. Please wait a while and try again.";
    }

    if (
        text.includes("timed out") ||
        text.includes("timeout") ||
        text.includes("aborterror") ||
        err?.name === "AbortError"
    ) {
        return "That took too long. Please try again.";
    }

    if (
        text.includes("message") &&
        (text.includes("1000") || text.includes("length") || text.includes("character") || text.includes("empty"))
    ) {
        return "Please keep your message between 1 and 1000 characters.";
    }

    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (
        isOffline ||
        text.includes("network error") ||
        text.includes("failed to fetch") ||
        text.includes("networkerror") ||
        text.includes("load failed") ||
        text.includes("offline")
    ) {
        return "Can't connect. Check your internet and try again.";
    }

    return `${label} is unavailable right now. Please try again later.`;
}

function getConfig() {
    const env = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};
    const rawUrl = typeof env.VITE_SUPABASE_URL === "string" ? env.VITE_SUPABASE_URL.trim() : "";
    const publishableKey = typeof env.VITE_SUPABASE_PUBLISHABLE_KEY === "string"
        ? env.VITE_SUPABASE_PUBLISHABLE_KEY.trim()
        : "";
    const baseUrl = rawUrl.replace(/\/+$/, "");
    if (!baseUrl || !publishableKey) {
        return null;
    }
    return { baseUrl, publishableKey };
}

async function requestFunction(name, { method = "GET", body, subject = "feedback" } = {}) {
    const config = getConfig();
    if (!config) {
        const rawError = "Supabase client is not configured";
        return {
            ok: false,
            status: 0,
            data: null,
            rawError,
            error: getFriendlyErrorMessage({ status: 0, error: rawError }, subject)
        };
    }

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;

    try {
        const headers = {
            apikey: config.publishableKey
        };
        const init = {
            method,
            headers,
            ...(controller ? { signal: controller.signal } : {})
        };

        if (method !== "GET" && body !== undefined) {
            headers["content-type"] = "application/json";
            init.body = JSON.stringify(body);
        }

        const res = await fetch(`${config.baseUrl}/functions/v1/${name}`, init);
        const text = await res.text();
        let parsed = null;
        if (text) {
            try {
                parsed = JSON.parse(text);
            } catch {
                parsed = null;
            }
        }

        if (res.ok) {
            return {
                ok: true,
                status: res.status,
                data: parsed,
                error: null
            };
        }

        const rawError = (parsed && typeof parsed.error === "string" && parsed.error) || res.statusText || "Request failed";
        return {
            ok: false,
            status: res.status,
            data: null,
            rawError,
            error: getFriendlyErrorMessage({ status: res.status, error: rawError }, subject)
        };
    } catch (err) {
        const isAbort = err && err.name === "AbortError";
        const rawError = isAbort ? "Request timed out" : (err?.message || "Network error");
        return {
            ok: false,
            status: 0,
            data: null,
            rawError,
            error: getFriendlyErrorMessage({ status: 0, error: rawError, name: err?.name }, subject)
        };
    } finally {
        if (timer !== null) {
            clearTimeout(timer);
        }
    }
}

export async function startRun() {
    return await requestFunction("start-run", { method: "POST", body: {}, subject: "sync" });
}

export async function recordKill(runIdOrPayload, token, killNumber) {
    const payload = (runIdOrPayload && typeof runIdOrPayload === "object")
        ? {
            runId: runIdOrPayload.runId,
            token: runIdOrPayload.token,
            killNumber: runIdOrPayload.killNumber
        }
        : { runId: runIdOrPayload, token, killNumber };

    return await requestFunction("record-kill", { method: "POST", body: payload, subject: "sync" });
}

export async function endRun(runIdOrPayload, token, nickname) {
    const payload = (runIdOrPayload && typeof runIdOrPayload === "object")
        ? {
            runId: runIdOrPayload.runId,
            token: runIdOrPayload.token,
            nickname: runIdOrPayload.nickname
        }
        : { runId: runIdOrPayload, token, nickname };

    return await requestFunction("end-run", { method: "POST", body: payload, subject: "score" });
}

export async function getLeaderboard() {
    return await requestFunction("leaderboard", { method: "GET", subject: "leaderboard" });
}

export async function sendFeedback(messageOrPayload) {
    const payload = (messageOrPayload && typeof messageOrPayload === "object")
        ? { message: messageOrPayload.message }
        : { message: messageOrPayload };

    return await requestFunction("feedback", { method: "POST", body: payload, subject: "feedback" });
}
