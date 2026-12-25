const UI_FONT = "Arial";

export default class VariantFx {
    constructor(scene) {
        this.scene = scene;
        this.objects = new Set();
        this.tweens = new Set();
        this.strikerRing = null;
        this.strikerRingTween = null;
        this.recoilTween = null;
    }

    trackObject(obj) {
        if (obj) this.objects.add(obj);
        return obj;
    }

    trackTween(tween) {
        if (tween) this.tweens.add(tween);
        return tween;
    }

    spawnFloatingText(targetScene, x, y, message, color, fontSize = "18px") {
        if (!targetScene?.sys?.isActive()) return null;
        const txt = this.trackObject(targetScene.add.text(x, y, message, {
            fontFamily: UI_FONT,
            fontSize,
            fontStyle: "bold",
            color,
            stroke: "#000000",
            strokeThickness: 4
        }).setOrigin(0.5));
        txt.setDepth(30);

        const tween = this.trackTween(targetScene.tweens.add({
            targets: txt,
            y: y - 40,
            alpha: 0,
            duration: 900,
            ease: "Sine.easeOut",
            onComplete: () => {
                this.tweens.delete(tween);
                this.objects.delete(txt);
                if (txt.active) txt.destroy();
            }
        }));
        return txt;
    }

    startStrikerTelegraph(enemySprite) {
        if (!this.scene?.sys?.isActive() || !enemySprite?.active) return;

        // One-time head recoil on the turn charging starts
        if (this.recoilTween) {
            this.recoilTween.stop();
            this.recoilTween = null;
        }
        const baseX = enemySprite.x;
        this.recoilTween = this.trackTween(this.scene.tweens.add({
            targets: enemySprite,
            x: baseX + 8,
            duration: 250,
            yoyo: true,
            ease: "Sine.easeOut",
            onComplete: () => {
                if (enemySprite.active) enemySprite.x = baseX;
                this.tweens.delete(this.recoilTween);
                this.recoilTween = null;
            }
        }));

        // Pulsing red ring on the floor under the enemy
        this.stopStrikerTelegraph();
        const floorY = enemySprite.getBottomCenter().y - 2;
        const ringW = Math.max(80, Math.round(Math.abs(enemySprite.displayWidth || 64) * 1.15));
        const ringH = Math.max(24, Math.round(ringW * 0.3));
        const ring = this.trackObject(this.scene.add.graphics({ x: enemySprite.x, y: floorY }));
        ring.lineStyle(3, 0xff3333, 1);
        ring.strokeEllipse(0, 0, ringW, ringH);
        ring.setDepth(2.5);
        ring.setAlpha(0.35);

        this.strikerRing = ring;
        this.strikerRingTween = this.trackTween(this.scene.tweens.add({
            targets: ring,
            alpha: { from: 0.35, to: 0.9 },
            duration: 500,
            yoyo: true,
            repeat: -1,
            ease: "Sine.easeInOut"
        }));
    }

    stopStrikerTelegraph() {
        if (this.strikerRingTween) {
            this.strikerRingTween.stop();
            this.tweens.delete(this.strikerRingTween);
            this.strikerRingTween = null;
        }
        if (this.strikerRing) {
            this.objects.delete(this.strikerRing);
            if (this.strikerRing.active) this.strikerRing.destroy();
            this.strikerRing = null;
        }
    }

    showStaggered(enemySprite) {
        this.stopStrikerTelegraph();
        if (!enemySprite?.active) return;
        const top = enemySprite.getTopCenter();
        this.spawnFloatingText(this.scene, top.x, top.y - 12, "STAGGERED", "#ffd34d", "20px");
    }

    showTankRegen(enemySprite, uiScene, amount) {
        if (amount <= 0) return;
        if (enemySprite?.active && this.scene?.sys?.isActive()) {
            enemySprite.setTint(0x5dd6c4);
            this.scene.time.delayedCall(200, () => {
                if (enemySprite?.active) enemySprite.clearTint();
            });
        }
        if (uiScene?.sys?.isActive()) {
            const bar = uiScene.EspBar;
            const x = bar ? bar.x + bar.width / 2 : 732;
            const y = bar ? bar.y - 10 : 162;
            this.spawnFloatingText(uiScene, x, y, `+${amount}`, "#5dd6c4", "16px");
        }
    }

    showResistFeedback(uiScene, type) {
        if (!uiScene?.sys?.isActive()) return;
        const x = 835;
        const y = 225;
        if (type === "resist") {
            this.spawnFloatingText(uiScene, x, y, "RESIST", "#9aa4b0", "18px");
        } else if (type === "weak") {
            this.spawnFloatingText(uiScene, x, y, "WEAK!", "#ffd34d", "18px");
        }
    }

    showLeechHeal(heroSprite, enemySprite, amount) {
        if (amount <= 0 || !this.scene?.sys?.isActive() || !heroSprite?.active || !enemySprite?.active) return;
        const startX = heroSprite.x;
        const startY = heroSprite.y;
        const targetX = enemySprite.x;
        const targetY = enemySprite.y;
        const top = enemySprite.getTopCenter();

        for (let i = 0; i < 6; i++) {
            const orb = this.trackObject(this.scene.add.circle(startX, startY, 3, 0xc44a8a, 1));
            orb.setDepth(15);
            const tween = this.trackTween(this.scene.tweens.add({
                targets: orb,
                x: targetX,
                y: targetY,
                delay: i * 40,
                duration: 400,
                ease: "Sine.easeInOut",
                onComplete: () => {
                    this.tweens.delete(tween);
                    this.objects.delete(orb);
                    if (orb.active) orb.destroy();
                    if (i === 5 && enemySprite.active) {
                        this.spawnFloatingText(this.scene, top.x, top.y - 10, `+${amount}`, "#c44a8a", "18px");
                    }
                }
            }));
        }
    }

    cleanup() {
        this.stopStrikerTelegraph();
        if (this.recoilTween) {
            this.recoilTween.stop();
            this.recoilTween = null;
        }
        for (const tween of this.tweens) {
            tween?.stop();
        }
        this.tweens.clear();
        for (const obj of this.objects) {
            if (obj && obj.active !== false) {
                obj.destroy();
            }
        }
        this.objects.clear();
    }
}
