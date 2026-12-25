import { getClientIpHash } from "../_shared/auth.ts";
import {
    END_RUN_RATE_LIMIT,
    RATE_LIMIT_WINDOW_SECONDS,
    UUID_RE
} from "../_shared/config.ts";
import { sha256Hex } from "../_shared/crypto.ts";
import { checkRateLimit, prepareRequest } from "../_shared/handler.ts";
import { errorResponse, jsonResponse, readJsonBody } from "../_shared/http.ts";
import { validateNickname } from "../_shared/nickname.ts";

Deno.serve(async (req: Request) => {
    try {
        const ctx = prepareRequest(req, "POST");
        if (!ctx.ok) return ctx.response;

        const body = await readJsonBody(req);
        if (!body.ok) return body.response;

        const { runId, token, nickname } = body.data;

        if (typeof runId !== "string" || !UUID_RE.test(runId)) {
            return errorResponse(400, "Invalid runId");
        }
        if (typeof token !== "string" || token.length === 0 || token.length > 256) {
            return errorResponse(400, "Invalid token");
        }

        const nickResult = validateNickname(nickname);
        if (!nickResult.ok) {
            return errorResponse(400, nickResult.error);
        }

        const ipHash = await getClientIpHash(req, ctx.config.ipHashSecret);
        const rateLimitErr = await checkRateLimit(
            ctx.supabase,
            `end_run:${ipHash}`,
            END_RUN_RATE_LIMIT,
            RATE_LIMIT_WINDOW_SECONDS
        );
        if (rateLimitErr) return rateLimitErr;

        const tokenHash = await sha256Hex(token);
        const { data, error } = await ctx.supabase.rpc("end_run_atomic", {
            p_run_id: runId,
            p_token_hash: tokenHash,
            p_nickname: nickResult.nickname
        });

        if (error) {
            console.error("end_run_atomic RPC failed:", error.message);
            return errorResponse(500, "Internal server error");
        }

        const row = Array.isArray(data) ? data[0] : data;
        if (!row?.outcome) {
            return errorResponse(500, "Internal server error");
        }

        switch (row.outcome) {
            case "ended":
                return jsonResponse({
                    runId: row.run_id,
                    status: row.status,
                    nickname: row.nickname,
                    kills: row.kills,
                    endedAt: row.ended_at
                }, 200);
            case "not_found":
                return errorResponse(404, "Run not found");
            case "invalid_token":
                return errorResponse(401, "Invalid run credentials");
            default:
                return errorResponse(500, "Internal server error");
        }
    } catch (err) {
        console.error("end-run error:", err);
        return errorResponse(500, "Internal server error");
    }
});
