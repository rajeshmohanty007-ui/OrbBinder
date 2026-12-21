import { getClientIpHash } from "../_shared/auth.ts";
import {
    CURRENT_SEASON,
    RATE_LIMIT_WINDOW_SECONDS,
    START_RUN_RATE_LIMIT
} from "../_shared/config.ts";
import { generateRandomSeed, generateRandomToken, sha256Hex } from "../_shared/crypto.ts";
import { checkRateLimit, prepareRequest } from "../_shared/handler.ts";
import { errorResponse, jsonResponse, readJsonBody } from "../_shared/http.ts";

Deno.serve(async (req: Request) => {
    try {
        const ctx = prepareRequest(req, "POST");
        if (!ctx.ok) return ctx.response;

        const body = await readJsonBody(req, { allowEmpty: true });
        if (!body.ok) return body.response;

        const ipHash = await getClientIpHash(req, ctx.config.ipHashSecret);
        const rateLimitErr = await checkRateLimit(
            ctx.supabase,
            `start_run:${ipHash}`,
            START_RUN_RATE_LIMIT,
            RATE_LIMIT_WINDOW_SECONDS
        );
        if (rateLimitErr) return rateLimitErr;

        const token = generateRandomToken();
        const tokenHash = await sha256Hex(token);
        const seed = generateRandomSeed();

        const { data, error } = await ctx.supabase
            .from("runs")
            .insert({
                token_hash: tokenHash,
                seed,
                season: CURRENT_SEASON,
                status: "active"
            })
            .select("id")
            .single();

        if (error || !data?.id) {
            console.error("Failed to create run:", error?.message ?? "No row returned");
            return errorResponse(500, "Failed to create run");
        }

        return jsonResponse({
            runId: data.id,
            token,
            seed
        }, 201);
    } catch (err) {
        console.error("start-run error:", err);
        return errorResponse(500, "Internal server error");
    }
});
