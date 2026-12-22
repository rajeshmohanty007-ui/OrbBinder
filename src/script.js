import "@fontsource/pixelify-sans/400.css";
import "@fontsource/pixelify-sans/700.css";
import BootScene from "./scenes/bootScene.js";
import StartScene from "./scenes/start.js";
import LevelsScene from "./scenes/levels.js";
import GameScene from "./scenes/gameScene.js";
import EndScene from "./scenes/end.js";
import uiScene from "./scenes/uiScene.js";
import PauseScene from "./scenes/pause.js";
import { endlessSync } from "./net/endlessSync.js";

if (typeof window !== "undefined") {
    endlessSync.resumeFromStorage();
}

const config = {
    type: Phaser.AUTO,
    width: 960,
    height: 540,
    pixelArt: true,
    antialias: false,
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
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
new Phaser.Game(config);

