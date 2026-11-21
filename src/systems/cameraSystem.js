export default class CameraSystem {
    constructor(scene) {
        this.scene = scene;
        this.camera = scene.cameras.main;
        this.camShotRunning = false;
    }

    setup(target, worldWidth = 2880, worldHeight = 540) {
        this.camera.setRoundPixels(true);
        this.setBounds(0, 0, worldWidth, worldHeight);
        if (target) {
            this.startFollow(target, 0.08, 0.08);
        }
        this.camShotRunning = false;
    }

    setBounds(x, y, width, height) {
        this.camera.setBounds(x, y, width, height);
    }

    startFollow(target, lerpX = 0.08, lerpY = 0.08) {
        this.camera.startFollow(target, true, lerpX, lerpY);
    }

    stopFollow() {
        this.camera.stopFollow();
    }

    camShot(player, enemy) {
        this.scene.pauseState = true;
        this.camShotRunning = true;
        this.stopFollow();
        this.camera.pan(enemy.x, enemy.y, 600, 'Sine.easeInOut');
        this.camera.zoomTo(1.4, 600, 'Sine.easeInOut');
        this.scene.time.delayedCall(700, () => {
            this.fitInCamera(player, enemy);
        });
    }

    fitInCamera(player, enemy) {
        const midX = (player.x + enemy.x) / 2;
        const midY = (player.y + enemy.y) / 2;
        this.camera.pan(midX, midY, 500, 'Sine.easeInOut');
        this.camera.zoomTo(1, 500, 'Sine.easeInOut');
    }

    resetCamera(target) {
        const followTarget = target || this.scene.hero;
        if (followTarget) {
            this.camera.startFollow(followTarget, true, 0.5, 0.5);
        }
        this.camShotRunning = false;
        this.scene.pauseState = false;
    }
}
