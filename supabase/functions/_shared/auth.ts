import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { hmacSha256Hex, timingSafeEqual } from "./crypto.ts";
import { errorResponse } from "./http.ts";

export interface SupabaseEnvConfig {
    url: string;
    publishableKey: string;
    secretKey: string;
    ipHashSecret: string;
}

function readKeyFromJsonEnv(envName: string): string | null {
    const raw = Deno.env.get(envName);
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const val = parsed?.default;
        return typeof val === "string" && val.length > 0 ? val : null;
    } catch {
        return null;
    }
}

export function getSupabaseConfig(): SupabaseEnvConfig | null {
    const url = Deno.env.get("SUPABASE_URL");
    const publishableKey = readKeyFromJsonEnv("SUPABASE_PUBLISHABLE_KEYS");
    const secretKey = readKeyFromJsonEnv("SUPABASE_SECRET_KEYS");
    if (!url || !publishableKey || !secretKey) {
        return null;
    }
    const ipHashSecret = Deno.env.get("IP_HASH_SECRET") || secretKey;
    return { url, publishableKey, secretKey, ipHashSecret };
}

export function requirePublishableKey(req: Request, expectedKey: string): Response | null {
    const provided = req.headers.get("apikey");
    if (!provided || !timingSafeEqual(provided, expectedKey)) {
        return errorResponse(401, "Invalid or missing API key");
    }
    return null;
}

export function createAdminClient(url: string, secretKey: string): SupabaseClient {
    return createClient(url, secretKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false
        }
    });
}

export function getClientIp(req: Request): string {
    const cfIp = req.headers.get("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp;
    const forwardedFor = req.headers.get("x-forwarded-for");
    if (forwardedFor) {
        const first = forwardedFor.split(",")[0]?.trim();
        if (first) return first;
    }
    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    return "unknown";
}

export async function getClientIpHash(req: Request, ipHashSecret: string): Promise<string> {
    const ip = getClientIp(req);
    return await hmacSha256Hex(ipHashSecret, ip);
}
