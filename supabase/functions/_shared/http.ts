import { MAX_BODY_BYTES } from "./config.ts";

export const CORS_HEADERS: Record<string, string> = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "content-type, apikey",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400"
};

export function jsonResponse(
    body: unknown,
    status = 200,
    extraHeaders: Record<string, string> = {}
): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            ...CORS_HEADERS,
            "Content-Type": "application/json; charset=utf-8",
            ...extraHeaders
        }
    });
}

export function errorResponse(
    status: number,
    error: string,
    extraHeaders: Record<string, string> = {}
): Response {
    return jsonResponse({ error }, status, extraHeaders);
}

export function handleCors(req: Request): Response | null {
    if (req.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    return null;
}

export function requireMethod(req: Request, method: "GET" | "POST"): Response | null {
    if (req.method !== method) {
        return errorResponse(405, "Method not allowed");
    }
    return null;
}

export async function readJsonBody(
    req: Request,
    { allowEmpty = false }: { allowEmpty?: boolean } = {}
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; response: Response }> {
    const contentLengthHeader = req.headers.get("content-length");
    if (contentLengthHeader !== null) {
        const declaredLength = Number(contentLengthHeader);
        if (!Number.isFinite(declaredLength) || declaredLength < 0) {
            return { ok: false, response: errorResponse(400, "Invalid content-length") };
        }
        if (declaredLength > MAX_BODY_BYTES) {
            return { ok: false, response: errorResponse(413, "Payload too large") };
        }
    }

    if (!req.body) {
        if (allowEmpty) {
            return { ok: true, data: {} };
        }
        return { ok: false, response: errorResponse(400, "Request body is required") };
    }

    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
            totalBytes += value.byteLength;
            if (totalBytes > MAX_BODY_BYTES) {
                try {
                    await reader.cancel();
                } catch {
                    // Ignore cancel errors
                }
                return { ok: false, response: errorResponse(413, "Payload too large") };
            }
            chunks.push(value);
        }
    }

    if (totalBytes === 0) {
        if (allowEmpty) {
            return { ok: true, data: {} };
        }
        return { ok: false, response: errorResponse(400, "Request body is required") };
    }

    const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.includes("application/json")) {
        return { ok: false, response: errorResponse(415, "Content-Type must be application/json") };
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
    }

    const rawText = new TextDecoder().decode(combined);
    let parsed: unknown;
    try {
        parsed = JSON.parse(rawText);
    } catch {
        return { ok: false, response: errorResponse(400, "Invalid JSON body") };
    }

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return { ok: false, response: errorResponse(400, "JSON body must be an object") };
    }

    return { ok: true, data: parsed as Record<string, unknown> };
}
