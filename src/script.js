import StartScene from "./scenes/start.js"
import LevelsScene from "./scenes/levels.js";
import GameScene from "./scenes/gameScene.js";
import BeamScene from "./scenes/beam.js";
import EnemyReactScene from "./scenes/EnemyReact.js";
import EndScene from "./scenes/end.js";
import uiScene from "./scenes/uiScene.js";
import PauseScene from "./scenes/pause.js";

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
        StartScene,
        LevelsScene,
        GameScene,
        uiScene,
        BeamScene,
        EnemyReactScene,
        EndScene,
        PauseScene
    ]
};
new Phaser.Game(config);

