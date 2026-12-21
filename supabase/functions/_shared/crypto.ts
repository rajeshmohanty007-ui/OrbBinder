const encoder = new TextEncoder();

export function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateRandomToken(): string {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
}

export function generateRandomSeed(): number {
    const words = new Uint32Array(2);
    crypto.getRandomValues(words);
    // 48-bit unsigned positive integer: fits safely in both Postgres bigint and JS number
    const high16 = words[0] & 0xffff;
    const seed = high16 * 0x100000000 + words[1];
    return seed === 0 ? 1 : seed;
}

export async function sha256Hex(value: string): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
    return bytesToHex(new Uint8Array(digest));
}

export async function hmacSha256Hex(secret: string, value: string): Promise<string> {
    const key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    );
    const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
    return bytesToHex(new Uint8Array(sig));
}

export function timingSafeEqual(a: string, b: string): boolean {
    const aBytes = encoder.encode(a);
    const bBytes = encoder.encode(b);
    const maxLen = Math.max(aBytes.length, bBytes.length);
    let diff = aBytes.length ^ bBytes.length;
    for (let i = 0; i < maxLen; i++) {
        diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
    }
    return diff === 0;
}
