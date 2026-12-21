import { NICKNAME_RE, UUID_RE } from "../_shared/config.ts";
import { sha256Hex } from "../_shared/crypto.ts";
import { prepareRequest } from "../_shared/handler.ts";
import { errorResponse, jsonResponse, readJsonBody } from "../_shared/http.ts";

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
        if (typeof nickname !== "string") {
            return errorResponse(400, "Invalid nickname");
        }

        const cleanNickname = nickname.trim();
        if (!NICKNAME_RE.test(cleanNickname)) {
            return errorResponse(
                400,
                "Nickname must be 3-16 characters (letters, digits, space, _ or -)"
            );
        }

        const tokenHash = await sha256Hex(token);
        const { data, error } = await ctx.supabase.rpc("end_run_atomic", {
            p_run_id: runId,
            p_token_hash: tokenHash,
            p_nickname: cleanNickname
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
