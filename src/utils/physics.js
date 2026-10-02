export function projectileMotion(start, end, progress, arcHeight = 50) {
    const x = Phaser.Math.Linear(start.x, end.x, progress);
    const y = Phaser.Math.Linear(start.y, end.y, progress);
    const arc = Math.sin(progress * Math.PI) * arcHeight;
    return { x, y: y - arc };
}