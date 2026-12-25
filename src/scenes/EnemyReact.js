import { delay } from "../utils/delay";
import { projectileMotion } from "../utils/physics";
import { gameState } from "../data/gameState";
import balance from "../data/balance.json";
import visuals from "../data/visuals.json";
import { executeEnemyTurnLogic, getNextMove } from "../data/logics/damageCalculator";
import { tickDotDamageSync } from "../data/logics/status";
import { getEnemyVisual } from "../utils/enemyVisual";
import { getSetting } from "../ui/settings.js";
import audioManager from "../systems/audioManager.js";

export default class EnemyReact {
    constructor(scene) {
        this.scene = scene;
        this.isAttacking = false;
    }

    async Attack(enemy) {
        if (this.isAttacking || !enemy || !enemy.active) return;
        this.isAttacking = true;

        let projectile = null;
        const activeProjectiles = [];
        let lungeEnemy = null;
        let lungeOrigX = null;
        try {
            const vis = enemy.visual || getEnemyVisual(gameState.enemy);
            const hasMoves = Boolean(gameState.enemy?.moves?.length);
            const nextMove = hasMoves ? getNextMove(gameState.enemy) : null;
            const nextTurnK = (gameState.enemy?.turnK ?? 0) + 1;
            const isChargeMove = hasMoves
                ? nextMove === "charge"
                : Boolean(gameState.enemy?.variantConfig?.cycle && (nextTurnK % 3 === 2));
            const isGuardMove = hasMoves && nextMove === "guard";
            const isHeavyHit = hasMoves
                ? nextMove === "heavy"
                : Boolean(gameState.enemy?.variantConfig?.cycle && (nextTurnK % 3 === 0) && gameState.enemy?.charging);
            const uiScene = this.scene.scene.get('uiScene');

            const enemyDotTicks = tickDotDamageSync(gameState.enemy);
            if (enemyDotTicks.length > 0) {
                if (uiScene?.sys?.isActive() && uiScene.enemyFeed) {
                    enemyDotTicks.forEach((tick, idx) => {
                        const label = tick.type === "burn"
                            ? (tick.doubled ? `Burn 2x -${tick.damage}` : `Burn -${tick.damage}`)
                            : `Poison${tick.stacks > 1 ? ` x${tick.stacks}` : ""} -${tick.damage}`;
                        uiScene.enemyFeed.AddDamage(label);
                        this.scene.particles?.playStatusTick?.(enemy, tick.type, label, {
                            flash: idx === 0,
                            yOffset: -16 - idx * 18
                        });
                        if (tick.expired) {
                            this.scene.particles?.playStatusExpired?.(enemy, tick.type, "expired");
                        }
                    });
                }
                gameState.emit('enemy-updated', gameState.enemy);
                await delay(this.scene, 400);
                if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0 || uiScene?.isGameEnding) {
                    return;
                }
            }

            if ((gameState.enemy?.health ?? 0) <= 0) {
                uiScene?.beamUI?.handleEnemyDefeated();
                return;
            }

            if (isChargeMove || isGuardMove) {
                enemy.setTint(0xff6600);
                if (isChargeMove) {
                    if (uiScene?.sys?.isActive() && uiScene.enemyFeed) {
                        uiScene.enemyFeed.AddDamage("CHARGING!");
                    }
                    this.scene.variantFx?.startStrikerTelegraph(enemy);
                }
                await delay(this.scene, 700);
                if (enemy.active) {
                    enemy.clearTint();
                }
                if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                    return;
                }
            } else if (vis.getMoveVisual) {
                const mv = vis.getMoveVisual(nextMove);
                const frameMs = 1000 / (mv.fps || 10);
                enemy.anims.timeScale = 1;
                enemy.play(mv.anim);

                if (mv.delivery === "lunge") {
                    lungeEnemy = enemy;
                    lungeOrigX = enemy.x;
                    const forwardMs = Math.max(80, (mv.impactFrame ?? 3) * frameMs);
                    const targetX = lungeOrigX - (mv.lungePx ?? 36);
                    audioManager.playSfx(this.scene, "enemy_attack");

                    await this._tween({
                        targets: enemy,
                        x: targetX,
                        ease: 'Power2',
                        duration: forwardMs
                    });
                    if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                        return;
                    }

                    if (mv.shake && getSetting("screenShake")) {
                        this.scene.cameras?.main?.shake(120, mv.shake);
                    }
                    await delay(this.scene, frameMs);
                    if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                        return;
                    }

                    await this._tween({
                        targets: enemy,
                        x: lungeOrigX,
                        ease: 'Power2',
                        duration: forwardMs
                    });
                    if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                        return;
                    }
                } else {
                    const rawFrames = Array.isArray(mv.launchFrames) && mv.launchFrames.length > 0
                        ? mv.launchFrames
                        : [0];
                    const hitCount = nextMove === "barrage"
                        ? (balance.enemyMoves?.barrage?.hits?.length ?? rawFrames.length)
                        : rawFrames.length;
                    const launchList = [];
                    for (let i = 0; i < hitCount; i++) {
                        launchList.push(rawFrames[i] ?? rawFrames[rawFrames.length - 1]);
                    }
                    launchList.sort((a, b) => a - b);

                    const flightPromises = [];
                    let elapsedMs = 0;
                    for (const frameIdx of launchList) {
                        const waitMs = Math.max(0, frameIdx * frameMs - elapsedMs);
                        if (waitMs > 0) {
                            await delay(this.scene, waitMs);
                        }
                        elapsedMs = Math.max(elapsedMs, frameIdx * frameMs);
                        if (!enemy.active || !this.scene?.sys?.isActive()) {
                            return;
                        }
                        flightPromises.push(
                            this._fireVariantProjectile(enemy, vis, mv, activeProjectiles)
                        );
                    }

                    await Promise.all(flightPromises);
                    if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                        return;
                    }
                }
            } else {
                const hitCount = nextMove === "barrage"
                    ? (balance.enemyMoves?.barrage?.hits?.length ?? 2)
                    : 1;
                const flightDuration = hitCount > 1 ? 900 : 1500;

                for (let h = 0; h < hitCount; h++) {
                    enemy.anims.timeScale = 1;
                    enemy.play(vis.attackAnim);
                    await delay(this.scene, h === 0 ? 500 : 200);

                    if (!enemy.active || !this.scene?.sys?.isActive()) {
                        return;
                    }

                    const launchOffset = vis.isScaledBoss ? 32 * vis.scale : 32;
                    const start = { x: enemy.x - launchOffset, y: enemy.y - launchOffset };
                    const end = { x: this.scene.hero.x, y: this.scene.hero.y };

                    projectile = this.scene.add.sprite(start.x, start.y, vis.ballTexture);
                    projectile.play(vis.ballAnim);
                    projectile.setDepth(3);
                    audioManager.playSfx(this.scene, "enemy_attack");
                    if (isHeavyHit) {
                        projectile.setScale(vis.heavyBallScale ?? visuals.heavyBallScale);
                        projectile.setTint(Number(visuals.heavyBallTint));
                    } else {
                        projectile.setScale(vis.ballScale);
                    }

                    await new Promise((resolve) => {
                        this.scene.tweens.add({
                            targets: { progress: 0 },
                            progress: 1,
                            ease: 'Power2',
                            duration: flightDuration,
                            onUpdate: (tween, target) => {
                                if (projectile && projectile.active) {
                                    const pos = projectileMotion(start, end, target.progress);
                                    projectile.setPosition(pos.x, pos.y);
                                }
                            },
                            onComplete: () => {
                                if (projectile && projectile.active) {
                                    projectile.destroy();
                                }
                                resolve();
                            }
                        });
                    });

                    if (projectile && projectile.active) {
                        projectile.destroy();
                    }
                    projectile = null;

                    if (!enemy.active || !this.scene?.sys?.isActive() || gameState.player.health <= 0) {
                        return;
                    }

                    if (getSetting("screenShake")) {
                        if (isHeavyHit) {
                            this.scene.cameras?.main?.shake(120, 0.006);
                        } else if (vis.variant === "tank") {
                            this.scene.cameras?.main?.shake(120, 0.004);
                        }
                    }
                }
            }

            const shieldBefore = gameState.enemy?.shield ?? 0;
            const playerShieldBefore = gameState.player?.shield ?? 0;
            const result = executeEnemyTurnLogic({
                player: gameState.player,
                enemy: gameState.enemy,
                turnInFight: gameState.turnInFight,
                skipEnemyDot: true,
                rules: gameState.rules
            });
            const shieldGain = (gameState.enemy?.shield ?? 0) - shieldBefore;
            const playerShieldAfter = gameState.player?.shield ?? 0;
            if (playerShieldBefore > 0 && playerShieldAfter < playerShieldBefore) {
                audioManager.playSfx(this.scene, playerShieldAfter <= 0 ? "shield_break" : "shield_hit");
            }

            if (!gameState.enemy?.charging) {
                this.scene.variantFx?.stopStrikerTelegraph();
            }

            if (balance.DEBUG_BALANCE) {
                console.table([{
                    variant: result.variant,
                    move: result.move ?? "legacy",
                    phase: result.phase,
                    heavyWeak: result.heavyWeak,
                    chargeTurn: result.chargeTurn,
                    stance: result.stance,
                    leechHeal: result.leechHeal,
                    regen: result.regen,
                    chargeShieldGain: result.chargeShieldGain,
                    attack: result.attack,
                    enrage: result.enrage,
                    attackDown: result.attackDown,
                    dmg: result.dmg,
                    shDmg: result.shDmg,
                    hpDmg: result.hpDmg,
                    appliedStatus: result.appliedPlayerStatus?.type ?? "none"
                }]);
            }

            if (result.move === "guard" && uiScene?.sys?.isActive() && uiScene.enemyFeed) {
                if (result.scaldedBlocked) {
                    uiScene.enemyFeed.AddDamage("SCALDED! NO GUARD");
                } else {
                    uiScene.enemyFeed.AddHealing(`GUARD +${result.guardShieldGain ?? 0} SP`);
                }
            } else if ((result.chargeShieldGain ?? 0) > 0 && uiScene?.sys?.isActive() && uiScene.enemyFeed) {
                uiScene.enemyFeed.AddHealing(`+${result.chargeShieldGain} SP`);
            }

            if (result.miredTriggered && enemy?.active) {
                this.scene.particles?.playStatusTick?.(enemy, "mired", "MIRED -50%", { flash: true, yOffset: -20 });
                this.scene.particles?.playStatusExpired?.(enemy, "mired", "expired");
            }
            if (result.scaldedBlocked && enemy?.active) {
                this.scene.particles?.playStatusTick?.(enemy, "scalded", "SCALDED! BLOCKED", { flash: true, yOffset: -36 });
            }
            if (result.leechReducedByPoison && enemy?.active) {
                this.scene.particles?.playStatusTick?.(enemy, "poison", "PSN -50% HEAL", { flash: false, yOffset: -42 });
            }

            if (uiScene?.sys?.isActive() && uiScene.heroFeed) {
                if (result.wardTriggered) {
                    uiScene.heroFeed.AddHealing("WARD!");
                    this.scene.particles?.playStatusTick?.(this.scene.hero, "ward", "WARD!", { flash: true, yOffset: -18 });
                }
                if (result.move === "pierce") {
                    uiScene.heroFeed.AddDamage("PIERCE!");
                }
                const applied = result.appliedPlayerStatus;
                if (applied) {
                    if (applied.type === "shield_drain") {
                        const drained = applied.appliedValue ?? applied.value;
                        if (drained > 0) uiScene.heroFeed.AddDamage(`SP -${drained}`);
                    } else {
                        const badgeText = applied.type === "poison" && (applied.stacks ?? 1) > 1
                            ? `POISON x${applied.stacks}!`
                            : `${applied.type.toUpperCase()}!`;
                        uiScene.heroFeed.AddDamage(badgeText);
                        this.scene.particles?.playStatusApplied?.(this.scene.hero, applied.type, {
                            labelOverride: badgeText,
                            yOffset: -24
                        });
                    }
                }
                if (Array.isArray(result.playerDotTicks)) {
                    result.playerDotTicks.forEach((tick, idx) => {
                        const label = tick.type === "burn"
                            ? `Burn -${tick.damage}`
                            : `Poison${tick.stacks > 1 ? ` x${tick.stacks}` : ""} -${tick.damage}`;
                        uiScene.heroFeed.AddDamage(label);
                        this.scene.particles?.playStatusTick?.(this.scene.hero, tick.type, label, {
                            flash: idx === 0,
                            yOffset: -14 - idx * 18
                        });
                    });
                }
                if (Array.isArray(result.playerRegenTicks)) {
                    result.playerRegenTicks.forEach((tick, idx) => {
                        const amt = tick.amount ?? tick.healed ?? 0;
                        const label = tick.reducedByPoison ? `Regen +${amt} (PSN)` : `Regen +${amt}`;
                        uiScene.heroFeed.AddHealing(label);
                        this.scene.particles?.playStatusTick?.(this.scene.hero, "regen", label, {
                            flash: true,
                            yOffset: -14 - (idx + (result.playerDotTicks?.length ?? 0)) * 18
                        });
                    });
                }
            }

            // Expiry fade visuals for hero and enemy statuses that ended this turn
            if (Array.isArray(result.expiredHeroStatuses)) {
                const seenHero = new Set();
                for (const type of result.expiredHeroStatuses) {
                    if (seenHero.has(type)) continue;
                    seenHero.add(type);
                    this.scene.particles?.playStatusExpired?.(this.scene.hero, type, "expired");
                }
            }
            if (Array.isArray(result.expiredEnemyStatuses)) {
                const seenEnemy = new Set();
                for (const type of result.expiredEnemyStatuses) {
                    if (seenEnemy.has(type)) continue;
                    seenEnemy.add(type);
                    this.scene.particles?.playStatusExpired?.(enemy, type, "expired");
                }
            }

            gameState.notifyPlayerUpdated();
            if (result.triggeredLastStance) {
                gameState.emit('last-stance-triggered', gameState.player);
            }
            gameState.emit('enemy-updated', gameState.enemy);

            if (result.regen > 0 && shieldGain > 0) {
                this.scene.variantFx?.showTankRegen(enemy, uiScene, shieldGain);
            }
            if (result.leechHeal > 0) {
                this.scene.variantFx?.showLeechHeal(this.scene.hero, enemy, result.leechHeal);
            }

            if (uiScene?.sys?.isActive()) {
                if (uiScene.statusSystem) {
                    if (uiScene.playerStatusBox?.scene) {
                        uiScene.statusSystem.updateStatus(gameState.player, uiScene.playerStatusBox);
                    }
                    if (uiScene.enemyStatusBox?.scene) {
                        uiScene.statusSystem.updateStatus(gameState.enemy, uiScene.enemyStatusBox, true);
                    }
                }
                uiScene.refreshCombatHUD?.();
            }

            const damage = { health: result.hpDmg, shield: result.shDmg };
            this.scene.events.emit('enemy-attack', damage);

            if (enemy.active && this.scene?.sys?.isActive() && gameState.player.health > 0) {
                enemy.play(vis.idleAnim);
                enemy.anims.timeScale = vis.idleTimeScale;
                this.scene.events.emit('enemy-attack-over');
            }
        } finally {
            if (projectile && projectile.active) {
                projectile.destroy();
            }
            for (const proj of activeProjectiles) {
                if (proj && proj.active) {
                    proj.destroy();
                }
            }
            if (lungeEnemy && lungeOrigX !== null) {
                lungeEnemy.x = lungeOrigX;
            }
            this.isAttacking = false;
        }
    }

    _tween(config) {
        return new Promise((resolve) => {
            if (!this.scene?.tweens) {
                resolve();
                return;
            }
            this.scene.tweens.add({
                ...config,
                onComplete: () => resolve(),
                onStop: () => resolve()
            });
        });
    }

    _fireVariantProjectile(enemy, vis, mv, activeProjectiles) {
        const fxScale = mv.fxScale ?? 1;
        let start;
        let end;
        if (vis.isBossSprite) {
            const fw = (vis.frameWidth ?? 128) * vis.scale;
            const fh = (vis.frameHeight ?? 128) * vis.scale;
            const topLeftX = enemy.x - fw * 0.5;
            const topLeftY = enemy.y - fh * 0.5;
            if (mv.delivery === "ground") {
                const groundLine = this.scene.groundFeetY
                    ?? (enemy.getBottomCenter ? enemy.getBottomCenter().y : enemy.y + fh * 0.5);
                const projY = groundLine - 16 * fxScale;
                start = { x: enemy.x - fw * 0.25, y: projY };
                end = { x: this.scene.hero.x, y: projY };
            } else if (mv.delivery === "straight") {
                const [lx, ly] = mv.launchPoint ?? [24, 54];
                start = { x: topLeftX + lx * vis.scale, y: topLeftY + ly * vis.scale };
                end = { x: this.scene.hero.x, y: this.scene.hero.y };
            } else {
                const [lx, ly] = mv.launchPoint ?? [28, 52];
                start = { x: topLeftX + lx * vis.scale, y: topLeftY + ly * vis.scale };
                end = { x: this.scene.hero.x, y: this.scene.hero.y };
            }
        } else if (vis.isScaledBoss) {
            if (mv.delivery === "ground") {
                const groundY = (enemy.getBottomCenter
                    ? enemy.getBottomCenter().y
                    : enemy.y + 32 * vis.scale) - 12 * fxScale;
                start = { x: enemy.x - 32 * vis.scale * 0.5, y: groundY };
                end = { x: this.scene.hero.x, y: groundY };
            } else if (mv.delivery === "straight") {
                const heroY = this.scene.hero.y;
                start = { x: enemy.x - 32 * vis.scale * 0.5, y: heroY };
                end = { x: this.scene.hero.x, y: heroY };
            } else {
                start = { x: enemy.x - 32 * vis.scale, y: enemy.y - 32 * vis.scale };
                end = { x: this.scene.hero.x, y: this.scene.hero.y };
            }
        } else if (mv.delivery === "ground") {
            const groundY = (enemy.getBottomCenter
                ? enemy.getBottomCenter().y
                : enemy.y + 32 * vis.scale) - 12;
            start = { x: enemy.x - 32 * vis.scale * 0.5, y: groundY };
            end = { x: this.scene.hero.x, y: groundY };
        } else if (mv.delivery === "straight") {
            const heroY = this.scene.hero.y;
            start = { x: enemy.x - 32 * vis.scale * 0.5, y: heroY };
            end = { x: this.scene.hero.x, y: heroY };
        } else {
            start = { x: enemy.x - 32, y: enemy.y - 32 };
            end = { x: this.scene.hero.x, y: this.scene.hero.y };
        }

        const proj = this.scene.add.sprite(start.x, start.y, mv.fxTexture);
        proj.play(mv.fxAnim);
        if (fxScale !== 1) {
            proj.setScale(fxScale);
        }
        proj.setDepth(3);
        activeProjectiles.push(proj);
        audioManager.playSfx(this.scene, "enemy_attack");

        const isArc = mv.delivery === "arc";
        return new Promise((resolve) => {
            this.scene.tweens.add({
                targets: { progress: 0 },
                progress: 1,
                ease: isArc ? 'Power2' : 'Linear',
                duration: mv.flightMs ?? 900,
                onUpdate: (tween, target) => {
                    if (proj && proj.active) {
                        if (isArc) {
                            const pos = projectileMotion(start, end, target.progress);
                            proj.setPosition(pos.x, pos.y);
                        } else {
                            const x = start.x + (end.x - start.x) * target.progress;
                            const y = start.y + (end.y - start.y) * target.progress;
                            proj.setPosition(x, y);
                        }
                    }
                },
                onComplete: () => {
                    if (proj && proj.active) {
                        proj.destroy();
                    }
                    if (mv.shake && getSetting("screenShake")
                        && this.scene?.sys?.isActive()
                        && enemy.active
                        && gameState.player.health > 0) {
                        this.scene.cameras?.main?.shake(120, mv.shake);
                    }
                    resolve();
                },
                onStop: () => {
                    if (proj && proj.active) {
                        proj.destroy();
                    }
                    resolve();
                }
            });
        });
    }
}
