const REQUEST_TIMEOUT_MS = 8000;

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

async function requestFunction(name, { method = "GET", body } = {}) {
    const config = getConfig();
    if (!config) {
        return {
            ok: false,
            status: 0,
            data: null,
            error: "Supabase client is not configured"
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

        return {
            ok: false,
            status: res.status,
            data: null,
            error: (parsed && typeof parsed.error === "string" && parsed.error) || res.statusText || "Request failed"
        };
    } catch (err) {
        const isAbort = err && err.name === "AbortError";
        return {
            ok: false,
            status: 0,
            data: null,
            error: isAbort ? "Request timed out" : "Network error"
        };
    } finally {
        if (timer !== null) {
            clearTimeout(timer);
        }
    }
}

export async function startRun() {
    return await requestFunction("start-run", { method: "POST", body: {} });
}

export async function recordKill(runIdOrPayload, token, killNumber) {
    const payload = (runIdOrPayload && typeof runIdOrPayload === "object")
        ? {
            runId: runIdOrPayload.runId,
            token: runIdOrPayload.token,
            killNumber: runIdOrPayload.killNumber
        }
        : { runId: runIdOrPayload, token, killNumber };

    return await requestFunction("record-kill", { method: "POST", body: payload });
}

export async function endRun(runIdOrPayload, token, nickname) {
    const payload = (runIdOrPayload && typeof runIdOrPayload === "object")
        ? {
            runId: runIdOrPayload.runId,
            token: runIdOrPayload.token,
            nickname: runIdOrPayload.nickname
        }
        : { runId: runIdOrPayload, token, nickname };

    return await requestFunction("end-run", { method: "POST", body: payload });
}

export async function getLeaderboard() {
    return await requestFunction("leaderboard", { method: "GET" });
}

export async function sendFeedback(messageOrPayload) {
    const payload = (messageOrPayload && typeof messageOrPayload === "object")
        ? { message: messageOrPayload.message }
        : { message: messageOrPayload };

    return await requestFunction("feedback", { method: "POST", body: payload });
}
