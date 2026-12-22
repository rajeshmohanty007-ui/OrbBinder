import "@fontsource/pixelify-sans/400.css";
import "@fontsource/pixelify-sans/700.css";
import Phaser from "phaser";
import BootScene from "./scenes/bootScene.js";
import StartScene from "./scenes/start.js";
import LevelsScene from "./scenes/levels.js";
import GameScene from "./scenes/gameScene.js";
import EndScene from "./scenes/end.js";
import uiScene from "./scenes/uiScene.js";
import PauseScene from "./scenes/pause.js";
import { endlessSync } from "./net/endlessSync.js";
import { isTouch } from "./utils/device.js";

if (typeof window !== "undefined") {
    endlessSync.resumeFromStorage();
}

const config = {
    type: Phaser.AUTO,
    parent: "game-root",
    width: 960,
    height: 540,
    pixelArt: true,
    antialias: false,
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        fullscreenTarget: typeof document !== "undefined" ? document.documentElement : undefined
    },
    physics: {
        default: 'arcade',
        arcade: { gravity: { x: 0, y: 800 }, debug: false }
    },
    scene: [
        BootScene,
        StartScene,
        LevelsScene,
        GameScene,
        uiScene,
        EndScene,
        PauseScene
    ]
};
const game = new Phaser.Game(config);

if (typeof document !== "undefined") {
    document.addEventListener("contextmenu", (e) => {
        const tag = e.target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
    });
}

if (typeof window !== "undefined" && window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
        game.scale.getParentBounds();
        game.scale.refresh();
    });
}

if (isTouch && typeof window !== "undefined" && typeof document !== "undefined") {
    const rotateOverlay = document.getElementById("rotate-overlay");
    const syncPortraitOverlay = () => {
        const portrait = window.innerHeight > window.innerWidth;
        if (rotateOverlay) {
            rotateOverlay.classList.toggle("is-visible", portrait);
            rotateOverlay.setAttribute("aria-hidden", portrait ? "false" : "true");
        }
        if (portrait) {
            const ui = game.scene?.getScene?.("uiScene");
            const gs = game.scene?.getScene?.("GameScene");
            if (ui?.sys?.isActive() && gs?.sys?.isActive()) {
                ui.openPauseMenu?.();
            }
        }
    };

    window.addEventListener("resize", syncPortraitOverlay);
    window.addEventListener("orientationchange", syncPortraitOverlay);
    window.visualViewport?.addEventListener("resize", syncPortraitOverlay);
    syncPortraitOverlay();
}
