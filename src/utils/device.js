export const isTouch = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(pointer: coarse)").matches
    : false;

export function isTouchPointer(pointer) {
    const pt = pointer?.event?.pointerType;
    if (pt === "touch" || pt === "pen") return true;
    if (pt === "mouse") return false;
    return Boolean(pointer?.wasTouch);
}
