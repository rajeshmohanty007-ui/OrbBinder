import { getClientIp, getClientIpHash } from "../_shared/auth.ts";
import {
    CURRENT_SEASON,
    LEADERBOARD_LIMIT,
    LEADERBOARD_RATE_LIMIT,
    RATE_LIMIT_WINDOW_SECONDS
} from "../_shared/config.ts";
import { timingSafeEqual } from "../_shared/crypto.ts";
import { checkRateLimit, prepareRequest } from "../_shared/handler.ts";
import { errorResponse, jsonResponse } from "../_shared/http.ts";

const IP_HEADER_NAMES = [
    "cf-connecting-ip",
    "x-forwarded-for",
    "x-real-ip",
    "true-client-ip",
    "x-envoy-external-address",
    "x-client-ip",
    "fly-client-ip",
    "forwarded"
];

function collectIpHeaders(req: Request): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    for (const name of IP_HEADER_NAMES) {
        out[name] = req.headers.get(name);
    }
    return out;
}

Deno.serve(async (req: Request) => {
    try {
        const ctx = prepareRequest(req, "GET");
        if (!ctx.ok) return ctx.response;

        const ipHeaders = collectIpHeaders(req);
        const debugSecret = Deno.env.get("IP_DEBUG_SECRET");
        const providedDebugSecret = req.headers.get("x-debug-ip-secret") ?? "";
        if (debugSecret && providedDebugSecret && timingSafeEqual(providedDebugSecret, debugSecret)) {
            return jsonResponse({
                ipHeaders,
                resolvedIp: getClientIp(req)
            }, 200);
        }
        if (req.headers.get("x-debug-ip") === "1") {
            console.info("ip-header-probe", JSON.stringify({
                ipHeaders,
                resolvedIp: getClientIp(req)
            }));
        }

        const ipHash = await getClientIpHash(req, ctx.config.ipHashSecret);
        const rateLimitErr = await checkRateLimit(
            ctx.supabase,
            `leaderboard:${ipHash}`,
            LEADERBOARD_RATE_LIMIT,
            RATE_LIMIT_WINDOW_SECONDS
        );
        if (rateLimitErr) return rateLimitErr;

        const { data, error } = await ctx.supabase
            .from("runs")
            .select("nickname, kills")
            .eq("status", "ended")
            .eq("hidden", false)
            .eq("season", CURRENT_SEASON)
            .gt("kills", 0)
            .order("kills", { ascending: false })
            .order("ended_at", { ascending: true })
            .limit(LEADERBOARD_LIMIT);

        if (error) {
            console.error("Leaderboard query failed:", error.message);
            return errorResponse(500, "Failed to load leaderboard");
        }

        const entries = (data ?? []).map((row, idx) => ({
            rank: idx + 1,
            nickname: row.nickname,
            kills: row.kills
        }));

        return jsonResponse({ entries }, 200);
    } catch (err) {
        console.error("leaderboard error:", err);
        return errorResponse(500, "Internal server error");
    }
});
