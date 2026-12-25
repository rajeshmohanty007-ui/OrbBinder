import { getClientIpHash } from "../_shared/auth.ts";
import {
    MIN_KILL_INTERVAL_SECONDS,
    RATE_LIMIT_WINDOW_SECONDS,
    RECORD_KILL_RATE_LIMIT,
    UUID_RE
} from "../_shared/config.ts";
import { sha256Hex } from "../_shared/crypto.ts";
import { checkRateLimit, prepareRequest } from "../_shared/handler.ts";
import { errorResponse, jsonResponse, readJsonBody } from "../_shared/http.ts";

Deno.serve(async (req: Request) => {
    try {
        const ctx = prepareRequest(req, "POST");
        if (!ctx.ok) return ctx.response;

        const body = await readJsonBody(req);
        if (!body.ok) return body.response;

        const { runId, token, killNumber } = body.data;

        if (typeof runId !== "string" || !UUID_RE.test(runId)) {
            return errorResponse(400, "Invalid runId");
        }
        if (typeof token !== "string" || token.length === 0 || token.length > 256) {
            return errorResponse(400, "Invalid token");
        }
        if (
            typeof killNumber !== "number" ||
            !Number.isInteger(killNumber) ||
            killNumber < 1 ||
            killNumber > 1_000_000
        ) {
            return errorResponse(400, "Invalid killNumber");
        }

        const ipHash = await getClientIpHash(req, ctx.config.ipHashSecret);
        const rateLimitErr = await checkRateLimit(
            ctx.supabase,
            `record_kill:${ipHash}`,
            RECORD_KILL_RATE_LIMIT,
            RATE_LIMIT_WINDOW_SECONDS
        );
        if (rateLimitErr) return rateLimitErr;

        const tokenHash = await sha256Hex(token);
        const { data, error } = await ctx.supabase.rpc("record_run_kill", {
            p_run_id: runId,
            p_token_hash: tokenHash,
            p_kill_number: killNumber,
            p_min_interval_seconds: MIN_KILL_INTERVAL_SECONDS
        });

        if (error) {
            console.error("record_run_kill RPC failed:", error.message);
            return errorResponse(500, "Internal server error");
        }

        const row = Array.isArray(data) ? data[0] : data;
        if (!row?.outcome) {
            return errorResponse(500, "Internal server error");
        }

        switch (row.outcome) {
            case "recorded":
                return jsonResponse({ kills: row.kills, recorded: true }, 200);
            case "already_recorded":
                return jsonResponse({ kills: row.kills, recorded: false }, 200);
            case "rate_limited": {
                const retryAfter = Math.max(1, Number(row.retry_after_seconds) || MIN_KILL_INTERVAL_SECONDS);
                return errorResponse(429, "Kill submitted too soon", {
                    "Retry-After": String(retryAfter)
                });
            }
            case "not_found":
                return errorResponse(404, "Run not found");
            case "invalid_token":
                return errorResponse(401, "Invalid run credentials");
            case "ended":
                return errorResponse(409, "Run has already ended");
            case "invalid_kill_number":
                return errorResponse(409, "Invalid kill sequence");
            default:
                return errorResponse(500, "Internal server error");
        }
    } catch (err) {
        console.error("record-kill error:", err);
        return errorResponse(500, "Internal server error");
    }
});
