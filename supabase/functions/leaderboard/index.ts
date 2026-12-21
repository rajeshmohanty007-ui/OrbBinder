import { CURRENT_SEASON, LEADERBOARD_LIMIT } from "../_shared/config.ts";
import { prepareRequest } from "../_shared/handler.ts";
import { errorResponse, jsonResponse } from "../_shared/http.ts";

Deno.serve(async (req: Request) => {
    try {
        const ctx = prepareRequest(req, "GET");
        if (!ctx.ok) return ctx.response;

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
