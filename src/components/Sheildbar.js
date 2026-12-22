import { colors, hexToInt } from "../ui/theme.js";
import { ResourceBar } from "./Healthbar.js";
import { isTouch } from "../utils/device.js";

export default class SPbar extends ResourceBar {
    constructor(scene, x, y, width, height, maxSP, opts = {}) {
        super(scene, x, y, width, height, maxSP, {
            fillColor: hexToInt(colors.water),
            bgColor: 0x0b101d,
            borderColor: hexToInt(colors.panelEdge),
            showText: opts.showText ?? true,
            showMax: false,
            fontSize: Math.max(isTouch ? 13 : 9, Math.min(isTouch ? 13 : 11, Math.round(height * 0.78))),
            ...opts
        });
    }

    get maxSP() { return this.maxVal; }
    set maxSP(v) { this.maxVal = Math.max(1, v || 1); }
    get currentSP() { return this.currentVal; }
    set currentSP(v) { this.currentVal = v; }

    setSP(value, duration = 600) {
        this.setValue(value, duration);
    }

    damage(amount) {
        this.setSP(this.currentVal - amount);
    }
}