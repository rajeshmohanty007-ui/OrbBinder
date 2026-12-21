import { getClientIpHash } from "../_shared/auth.ts";
import { FEEDBACK_RATE_LIMIT, RATE_LIMIT_WINDOW_SECONDS } from "../_shared/config.ts";
import { checkRateLimit, prepareRequest } from "../_shared/handler.ts";
import { errorResponse, jsonResponse, readJsonBody } from "../_shared/http.ts";

Deno.serve(async (req: Request) => {
    try {
        const ctx = prepareRequest(req, "POST");
        if (!ctx.ok) return ctx.response;

        const body = await readJsonBody(req);
        if (!body.ok) return body.response;

        const { message } = body.data;
        if (typeof message !== "string") {
            return errorResponse(400, "Invalid message");
        }

        const trimmed = message.trim();
        if (trimmed.length < 1 || trimmed.length > 1000) {
            return errorResponse(400, "Message must be 1-1000 characters");
        }

        const ipHash = await getClientIpHash(req, ctx.config.ipHashSecret);
        const rateLimitErr = await checkRateLimit(
            ctx.supabase,
            `feedback:${ipHash}`,
            FEEDBACK_RATE_LIMIT,
            RATE_LIMIT_WINDOW_SECONDS
        );
        if (rateLimitErr) return rateLimitErr;

        const { error } = await ctx.supabase
            .from("feedback")
            .insert({
                message: trimmed,
                ip_hash: ipHash
            });

        if (error) {
            console.error("Failed to insert feedback:", error.message);
            return errorResponse(500, "Failed to submit feedback");
        }

        return jsonResponse({ ok: true }, 201);
    } catch (err) {
        console.error("feedback error:", err);
        return errorResponse(500, "Internal server error");
    }
});
