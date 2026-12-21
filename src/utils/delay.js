export function delay(scene, ms) {
    if (!scene?.time) {
        return Promise.resolve();
    }
    return new Promise(resolve => {
        scene.time.delayedCall(ms, resolve);
    });
}