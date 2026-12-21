import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
    createAdminClient,
    getSupabaseConfig,
    requirePublishableKey,
    type SupabaseEnvConfig
} from "./auth.ts";
import { errorResponse, handleCors, requireMethod } from "./http.ts";

export type PreparedContext =
    | { ok: true; config: SupabaseEnvConfig; supabase: SupabaseClient }
    | { ok: false; response: Response };

export function prepareRequest(req: Request, method: "GET" | "POST"): PreparedContext {
    const cors = handleCors(req);
    if (cors) return { ok: false, response: cors };

    const methodErr = requireMethod(req, method);
    if (methodErr) return { ok: false, response: methodErr };

    const config = getSupabaseConfig();
    if (!config) {
        console.error("Missing required Supabase environment configuration");
        return { ok: false, response: errorResponse(500, "Service unavailable") };
    }

    const authErr = requirePublishableKey(req, config.publishableKey);
    if (authErr) return { ok: false, response: authErr };

    const supabase = createAdminClient(config.url, config.secretKey);
    return { ok: true, config, supabase };
}

export async function checkRateLimit(
    supabase: SupabaseClient,
    key: string,
    limit: number,
    windowSeconds: number
): Promise<Response | null> {
    const { data, error } = await supabase.rpc("check_rate_limit", {
        p_key: key,
        p_limit: limit,
        p_window_seconds: windowSeconds
    });

    if (error) {
        console.error("Rate limit RPC failed:", error.message);
        return errorResponse(500, "Internal server error");
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.allowed !== "boolean") {
        console.error("Unexpected rate limit RPC response");
        return errorResponse(500, "Internal server error");
    }

    if (!row.allowed) {
        const retryAfter = Math.max(1, Number(row.retry_after_seconds) || 60);
        return errorResponse(429, "Rate limit exceeded", {
            "Retry-After": String(retryAfter)
        });
    }

    return null;
}
