import Phaser from "phaser";
import Particles from "../vfx/Particles";
import EnemyReact from "./EnemyReact";
import CameraSystem from "../systems/cameraSystem";
import ParallaxBackground from "../systems/ParallaxBackground";
import { delay } from "../utils/delay";
import { registerBeamAnimations } from "../Animations/BeamAnimation";
import { getBeamConfig } from "../data/beamMapping";
import db from "../data/db.json";
import { gameState } from "../data/gameState";
import { getLevel, getLevelRules, normalizeLevelRules, validateLevelElements } from "../data/levelLoader";
import { isEndlessUnlocked } from "../data/progression.js";
import { ENEMY_ELEMENTS, getEnemyVisual } from "../utils/enemyVisual";
import enemyAnims from "../data/enemyAnims.json";
import bossAnims from "../data/bossAnims.json";
import VariantFx from "../vfx/variantFx";
import { generateEndlessEnemy, generateLocalSeed, getCycleNumber } from "../data/endlessGenerator";
import { endlessSync } from "../net/endlessSync";
import { getSetting } from "../ui/settings.js";
import audioManager from "../systems/audioManager.js";

export default class GameScene extends Phaser.Scene {
    constructor() {
        super('GameScene');
    }
    init(data) {
        this.replayTutorial = Boolean(data?.replayTutorial);
        if (data && data.endless) {
            if (!isEndlessUnlocked()) {
                this.endlessBlocked = true;
                this.isEndless = false;
                return;
            }
            this.endlessBlocked = false;
            this.isEndless = true;
            this.endlessSave = data.save || null;
            this.endlessSeed = this.endlessSave?.seed ?? generateLocalSeed();
            this.endlessStartKills = this.endlessSave?.kills ?? 0;
            this.endlessKills = this.endlessStartKills;
            this.enemyList = [
                generateEndlessEnemy(this.endlessSeed, this.endlessKills),
                generateEndlessEnemy(this.endlessSeed, this.endlessKills + 1)
            ];
            this.levelNumber = null;
        } else {
            this.endlessBlocked = false;
            this.isEndless = false;
            this.endlessSave = null;
            this.endlessSeed = null;
            this.endlessStartKills = 0;
            this.endlessKills = 0;
            if (Array.isArray(data)) {
                this.enemyList = data;
                this.levelNumber = 1;
            } else if (data && data.levelData) {
                this.enemyList = Array.isArray(data.levelData) ? data.levelData : data.levelData?.enemies;
                this.levelNumber = data.level ?? 1;
            } else {
                this.enemyList = null;
                this.levelNumber = 1;
            }
            this.levelRules = getLevelRules(this.levelNumber);
        }
        this.enemyIndex = 0;
        this.activePlayMs = 0;
    }
    async beamFire(beam) {
        const currentBeam = beam || this.scene.get('uiScene')?.beamUI?.beam;
        const coreName = currentBeam?.core;
        const particleName = currentBeam?.particle;
        const { textures, anims } = getBeamConfig(coreName);

        if (this.hero?.active) {
            this.hero.setFlipX(false);
            this.hero.play('beam-make', true);
            this.heroState = 'beam-make';
        }

        this.beamContainer = this.add.container();
        this.beamContainer.setDepth(12);

        const beamS = this.add.sprite(this.hero.x + 12, this.hero.y - 12, textures.start);
        beamS.setOrigin(0, 0);
        beamS.setScale(0.5);
        beamS.play(anims.startInit);
        this.beamContainer.add(beamS);

        await delay(this, 700);
        if (!this.beamContainer || !this.beamContainer.scene || !beamS.active || !this.sys?.isActive()) return;

        audioManager.playSfx(this, 'beam_fire');
        const coreElement = coreName ? db.core?.[coreName]?.element : null;
        if (coreElement) {
            this.time.delayedCall(150, () => {
                if (!this.sys?.isActive()) return;
                audioManager.playSfx(this, `hit_${coreElement}`);
            });
        }

        if (this.hero?.active) {
            this.hero.setFlipX(false);
            this.hero.play('beam-fire', true);
            this.heroState = 'beam-fire';
        }

        beamS.play(anims.startRep);
        for (let i = 0; i < 20; i++) {
            const el = this.add.sprite(beamS.x + 32 * (i + 1), beamS.y, textures.mid);
            el.setOrigin(0, 0);
            el.setScale(0.5);
            el.play(anims.mid);
            this.beamContainer.add(el);
        }
        const beamE = this.add.sprite(beamS.x + 32 * 21, beamS.y, textures.end);
        beamE.setOrigin(0, 0);
        beamE.setScale(0.5);
        beamE.play(anims.end);
        this.beamContainer.add(beamE);
    }
    clearBeam() {
        if (this.beamContainer) {
            this.beamContainer.destroy(true);
            this.beamContainer = null;
        }
        if (this.hero?.active && (this.heroState === 'beam-make' || this.heroState === 'beam-fire')) {
            this.hero.play('idle', true);
            this.heroState = 'idle';
        }
    }
    animations() {
        if (!this.anims.exists('idle')) {
            this.anims.create({
                key: 'idle',
                frames: this.anims.generateFrameNumbers('hero', { start: 0, end: 5 }),
                frameRate: 6,
                repeat: -1
            });
        }
        if (!this.anims.exists('sprint-right')) {
            this.anims.create({
                key: 'sprint-right',
                frames: this.anims.generateFrameNumbers('hero', { start: 6, end: 11 }),
                frameRate: 6,
                repeat: -1
            });
        }
        if (!this.anims.exists('beam-make')) {
            this.anims.create({
                key: 'beam-make',
                frames: this.anims.generateFrameNumbers('hero', { start: 12, end: 17 }),
                frameRate: 8,
                repeat: -1
            });
        }
        if (!this.anims.exists('beam-fire')) {
            this.anims.create({
                key: 'beam-fire',
                frames: this.anims.generateFrameNumbers('hero', { start: 18, end: 23 }),
                frameRate: 10,
                repeat: -1
            });
        }
        ENEMY_ELEMENTS.forEach((el) => {
            const creeperKey = `creeper_${el}`;
            const ballKey = `poisonBall_${el}`;
            if (!this.anims.exists(`creeper-${el}-idle`)) {
                this.anims.create({
                    key: `creeper-${el}-idle`,
                    frames: this.anims.generateFrameNumbers(creeperKey, { start: 0, end: 2 }),
                    frameRate: 4,
                    repeat: -1
                });
            }
            if (!this.anims.exists(`creeper-${el}-attack`)) {
                this.anims.create({
                    key: `creeper-${el}-attack`,
                    frames: this.anims.generateFrameNumbers(creeperKey, { start: 3, end: 11 }),
                    frameRate: 8,
                    repeat: 0
                });
            }
            if (!this.anims.exists(`poisonBall-${el}`)) {
                this.anims.create({
                    key: `poisonBall-${el}`,
                    frames: this.anims.generateFrameNumbers(ballKey, { start: 0, end: 4 }),
                    frameRate: 10,
                    repeat: -1
                });
            }
        });

        Object.entries(enemyAnims.variants).forEach(([variant, vCfg]) => {
            enemyAnims.elements.forEach((el) => {
                const sheetKey = `${variant}_${el}`;
                const fxSheetKey = `${variant}Fx_${el}`;

                const idleKey = `${variant}-${el}-idle`;
                if (!this.anims.exists(idleKey)) {
                    this.anims.create({
                        key: idleKey,
                        frames: this.anims.generateFrameNumbers(sheetKey, {
                            start: vCfg.idle.start,
                            end: vCfg.idle.end
                        }),
                        frameRate: vCfg.idle.fps,
                        repeat: -1
                    });
                }

                Object.entries(vCfg.moves).forEach(([moveName, moveCfg]) => {
                    const moveKey = `${variant}-${el}-${moveName}`;
                    if (!this.anims.exists(moveKey)) {
                        this.anims.create({
                            key: moveKey,
                            frames: this.anims.generateFrameNumbers(sheetKey, {
                                start: moveCfg.start,
                                end: moveCfg.end
                            }),
                            frameRate: moveCfg.fps,
                            repeat: 0
                        });
                    }

                    if (moveCfg.fx) {
                        const fxKey = `${variant}Fx-${el}-${moveCfg.fx.name}`;
                        if (!this.anims.exists(fxKey)) {
                            this.anims.create({
                                key: fxKey,
                                frames: this.anims.generateFrameNumbers(fxSheetKey, {
                                    start: moveCfg.fx.start,
                                    end: moveCfg.fx.end
                                }),
                                frameRate: 12,
                                repeat: -1
                            });
                        }
                    }
                });
            });
        });
        Object.entries(bossAnims).forEach(([bossKey, bCfg]) => {
            const el = bCfg.element;
            const sheetKey = `${bossKey}_${el}`;
            const fxSheetKey = `${bossKey}Fx_${el}`;

            const idleKey = `${bossKey}-${el}-idle`;
            if (!this.anims.exists(idleKey)) {
                this.anims.create({
                    key: idleKey,
                    frames: this.anims.generateFrameNumbers(sheetKey, {
                        start: bCfg.idle.start,
                        end: bCfg.idle.end
                    }),
                    frameRate: bCfg.idle.fps,
                    repeat: -1
                });
            }

            const entryKey = `${bossKey}-${el}-entry`;
            if (!this.anims.exists(entryKey)) {
                this.anims.create({
                    key: entryKey,
                    frames: this.anims.generateFrameNumbers(sheetKey, {
                        start: bCfg.entry.start,
                        end: bCfg.entry.end
                    }),
                    frameRate: bCfg.entry.fps,
                    repeat: 0
                });
            }

            Object.entries(bCfg.moves).forEach(([moveName, moveCfg]) => {
                const moveKey = `${bossKey}-${el}-${moveName}`;
                if (!this.anims.exists(moveKey)) {
                    this.anims.create({
                        key: moveKey,
                        frames: this.anims.generateFrameNumbers(sheetKey, {
                            start: moveCfg.start,
                            end: moveCfg.end
                        }),
                        frameRate: moveCfg.fps,
                        repeat: 0
                    });
                }

                if (moveCfg.fx) {
                    const fxKey = `${bossKey}Fx-${el}-${moveCfg.fx.name}`;
                    if (!this.anims.exists(fxKey)) {
                        this.anims.create({
                            key: fxKey,
                            frames: this.anims.generateFrameNumbers(fxSheetKey, {
                                start: moveCfg.fx.start,
                                end: moveCfg.fx.end
                            }),
                            frameRate: moveCfg.fx.fps ?? 12,
                            repeat: -1
                        });
                    }
                }
            });
        });
        if (!this.anims.exists('fire_particle')) {
            this.anims.create({
                key: 'fire_particle',
                frames: this.anims.generateFrameNumbers('particles2', { start: 0, end: 3 }),
                frameRate: 12,
                repeat: -1
            });
        }
        if (!this.anims.exists('poison')) {
            this.anims.create({
                key: 'poison',
                frames: this.anims.generateFrameNumbers('particles2', { start: 8, end: 11 }),
                frameRate: 12,
                repeat: -1
            });
        }
        registerBeamAnimations(this);
    }
    create() {
        if (this.endlessBlocked) {
            this.scene.start('StartScene');
            return;
        }
        // Initalisation
        this.particles = new Particles(this);
        this.variantFx = new VariantFx(this);
        this.index = 0;
        const worldWidth = 2880;
        const worldHeight = 540;

        //Sky, Clouds & Layered Parallax Environment
        this.parallax = new ParallaxBackground(this);

        //Hero Rendering
        this.animations();
        this.hero = this.physics.add.sprite(96, 216, 'hero', 0);
        this.hero.setDepth(10);
        this.hero.setScale(2);
        this.hero.play('idle');
        this.hero.setOrigin(0.5);
        this.hero.setCollideWorldBounds(true);
        this.heroState = 'idle';
        this.hero.setSize(22, 36);
        this.hero.setOffset(13, 12);


        //Ground Rendering
        this.groundGroup = this.physics.add.staticGroup();
        const cols = 40;
        const rows = 3;
        const groundY = 360;
        const groundTopOffset = 12;
        this.groundFeetY = groundY + groundTopOffset;
        for (let i = 0; i < cols; i++) {
            const tile = this.groundGroup.create(i * 64, groundY, 'ground', 0);
            tile.setOrigin(0, 0);
            tile.setDepth(2);
            tile.refreshBody();
            tile.setSize(64, 52);
            tile.setOffset(0, groundTopOffset);
        }
        for (let i = 0; i < rows; i++) {
            for (let j = 0; j < cols; j++) {
                const tile = this.groundGroup.create(j * 64, 424 + i * 64, 'ground', 2);
                tile.setOrigin(0, 0);
                tile.setDepth(2);
                tile.refreshBody();
            }
        }
        this.groundGroup.setDepth(2);
        this.physics.add.collider(this.hero, this.groundGroup);

        //Camera & Objects Setup
        this.plantObjects = [];
        this.cameraSystem = new CameraSystem(this);
        this.objectsConstruct(this.index);
        this.particles.AmbientParticles();

        //Enemy & State Setup
        if (this.isEndless) {
            if (this.endlessSave) {
                endlessSync.attachActiveSave(this.endlessSave);
            }
            gameState.reset();
            gameState.setRules(normalizeLevelRules(null));
            if (this.endlessSave) {
                gameState.turnInLevel = this.endlessSave.turnInLevel ?? 0;
                gameState.legacy = {
                    fire: 0,
                    water: 0,
                    wind: 0,
                    earth: 0,
                    ...(this.endlessSave.legacy || {})
                };
                gameState.dormantElement = this.endlessSave.dormantElement ?? null;
                gameState.nextDormantElement = this.endlessSave.nextDormantElement ?? null;
                gameState.player.maxHP = this.endlessSave.player.maxHP;
                gameState.player.health = this.endlessSave.player.health;
                gameState.player.maxShield = this.endlessSave.player.maxShield;
                gameState.player.shield = this.endlessSave.player.shield;
                gameState.player.stanceUsed = Boolean(this.endlessSave.player.stanceUsed);
                gameState.player.stanceCounter = this.endlessSave.player.stanceCounter ?? 0;
            }
            this.enemyIndex = 0;
            this.ensureEndlessEnemiesReady();
            const nextEnemy = this.enemyList[this.enemyIndex + 1];
            gameState.setEnemy(this.enemyList[this.enemyIndex], nextEnemy?.element ?? null);

            this.scene.launch('uiScene', {
                endless: true,
                kills: this.endlessKills,
                cycle: getCycleNumber(this.endlessKills),
                coins: this.endlessSave?.coins,
                ranked: endlessSync.isRanked()
            });
            this.scene.bringToTop('uiScene');
        } else {
            if (!this.enemyList || !this.enemyList.length) {
                this.enemyList = getLevel(this.levelNumber ?? 1);
            }
            this.levelRules = getLevelRules(this.levelNumber ?? 1);
            validateLevelElements(this.enemyList, this.levelNumber);
            this.enemyIndex = 0;
            gameState.reset();
            gameState.setRules(this.levelRules);
            const nextEnemy = this.enemyList[this.enemyIndex + 1];
            gameState.setEnemy(this.enemyList[this.enemyIndex], nextEnemy?.element ?? null);

            this.scene.launch('uiScene', {
                level: this.levelNumber,
                rules: this.levelRules,
                replayTutorial: this.replayTutorial
            });
            this.scene.bringToTop('uiScene');
        }
        this.spawnEnemySprite(1920);

        //Camera Setup
        this.physics.world.setBounds(0, 0, worldWidth, worldHeight);
        this.cameraSystem.setup(this.hero, worldWidth, worldHeight);

        this.pauseState = false;

        //UI Scene Events
        const uiScene = this.scene.get('uiScene');
        if (this.onSceneOverHandler) {
            uiScene.events.off('scene-over', this.onSceneOverHandler);
        }
        this.onSceneOverHandler = () => {
            if (!this.sys?.isActive() || gameState.player.health <= 0 || uiScene.isGameEnding) return;
            this.index++;
            const hasNextWave = this.reconstruction(this.index);
            if (hasNextWave) {
                this.cameraSystem.resetCamera();
            }
        };
        uiScene.events.on('scene-over', this.onSceneOverHandler);
        this.onBeamPartSelectedHandler = () => {
            if (!this.sys?.isActive() || !this.hero?.active || gameState.player.health <= 0 || uiScene.isGameEnding) return;
            this.hero.setFlipX(false);
            this.hero.play('beam-make', true);
            this.heroState = 'beam-make';
        };
        uiScene.events.on('core_selected', this.onBeamPartSelectedHandler);
        uiScene.events.on('particle_selected', this.onBeamPartSelectedHandler);

        this.enemyReact = new EnemyReact(this);
        if (this.onEnemyTurnHandler) {
            uiScene.events.off('Enemy-turn', this.onEnemyTurnHandler);
        }
        this.onEnemyTurnHandler = async () => {
            if (this.hero?.active && (this.heroState === 'beam-make' || this.heroState === 'beam-fire')) {
                this.hero.play('idle', true);
                this.heroState = 'idle';
            }
            if (!this.sys?.isActive() || !this.enemySprite?.active || gameState.player.health <= 0 || uiScene.isGameEnding) {
                uiScene.beamUI?.disable();
                return;
            }
            uiScene.beamUI.disable();
            await delay(this, 500);
            if (!this.sys?.isActive() || !this.enemySprite?.active || gameState.player.health <= 0 || uiScene.isGameEnding) {
                return;
            }
            this.enemyReact.Attack(this.enemySprite);
        };
        uiScene.events.on('Enemy-turn', this.onEnemyTurnHandler);
        this.onEnemyAttackOverHandler = () => {
            if (!this.sys?.isActive() || !this.enemySprite?.active || gameState.player.health <= 0 || uiScene.isGameEnding) return;
            uiScene.onPlayerTurnStart();
            uiScene.beamUI.enable();
            uiScene.beamUI.shop.hideShop();
            uiScene.tutorial?.onTurnStart?.();
        };
        this.events.off('enemy-attack-over');
        this.events.on('enemy-attack-over', this.onEnemyAttackOverHandler);

        // Continuous Status Effects VFX tracking (hero and enemy)
        this.syncAllStatusVFX = () => {
            this.particles?.syncEntityStatuses?.("enemy", this.enemySprite, gameState.enemy?.status || []);
            this.particles?.syncEntityStatuses?.("hero", this.hero, gameState.player?.status || []);
        };
        this.checkEnemyStatusVFX = this.syncAllStatusVFX;

        this.syncMusic = () => {
            const status = this.sys?.settings?.status;
            if (!this.sys || status === Phaser.Scenes.SHUTDOWN || status === Phaser.Scenes.DESTROYED) return;
            const track = gameState.enemy?.tier === 'boss' ? 'boss_theme' : 'battle_theme';
            audioManager.playMusic(this, track);
        };

        if (this.onEnemyUpdatedHandler) {
            gameState.off('enemy-updated', this.onEnemyUpdatedHandler);
        }
        this.onEnemyUpdatedHandler = () => {
            this.syncAllStatusVFX();
            this.syncMusic();
        };
        gameState.on('enemy-updated', this.onEnemyUpdatedHandler);

        if (this.onPlayerUpdatedHandler) {
            gameState.off('player-updated', this.onPlayerUpdatedHandler);
        }
        this.onPlayerUpdatedHandler = () => {
            this.syncAllStatusVFX();
        };
        gameState.on('player-updated', this.onPlayerUpdatedHandler);
        this.syncMusic();

        if (this.onLegacyTierUpHandler) {
            gameState.off('legacy-tier-up', this.onLegacyTierUpHandler);
        }
        this.onLegacyTierUpHandler = ({ element, tier }) => {
            if (!this.sys?.isActive() || !this.hero?.active) return;
            this.particles?.playLegacyActivation(this.hero, element, tier);
        };
        gameState.on('legacy-tier-up', this.onLegacyTierUpHandler);

        this.events.once('shutdown', () => {
            this.bossEntryToken = (this.bossEntryToken || 0) + 1;
            if (this.onEnemyUpdatedHandler) {
                gameState.off('enemy-updated', this.onEnemyUpdatedHandler);
            }
            if (this.onPlayerUpdatedHandler) {
                gameState.off('player-updated', this.onPlayerUpdatedHandler);
            }
            if (this.onLegacyTierUpHandler) {
                gameState.off('legacy-tier-up', this.onLegacyTierUpHandler);
            }
            const activeUiScene = this.scene.get('uiScene');
            if (activeUiScene?.events) {
                if (this.onSceneOverHandler) activeUiScene.events.off('scene-over', this.onSceneOverHandler);
                if (this.onEnemyTurnHandler) activeUiScene.events.off('Enemy-turn', this.onEnemyTurnHandler);
                if (this.onBeamPartSelectedHandler) {
                    activeUiScene.events.off('core_selected', this.onBeamPartSelectedHandler);
                    activeUiScene.events.off('particle_selected', this.onBeamPartSelectedHandler);
                }
            }
            if (this.onEnemyAttackOverHandler) {
                this.events.off('enemy-attack-over', this.onEnemyAttackOverHandler);
            }
            this.variantFx?.cleanup();
            this.particles?.destroyAll?.();
            this.parallax?.destroy();
            if (Array.isArray(this.plantObjects)) {
                this.plantObjects.forEach(p => p?.destroy?.());
                this.plantObjects = [];
            }
        });
    }
    ensureEndlessEnemiesReady() {
        if (!this.isEndless) return;
        while (this.enemyList.length <= this.enemyIndex + 1) {
            const nextFightIndex = this.endlessStartKills + this.enemyList.length;
            this.enemyList.push(generateEndlessEnemy(this.endlessSeed, nextFightIndex));
        }
    }
    getFeetScreenY() {
        const cam = this.cameras?.main;
        const worldFeetY = this.groundFeetY ?? 372;
        if (!cam) return worldFeetY;
        return (worldFeetY - cam.worldView.y) * cam.zoom;
    }
    spawnEnemySprite(x) {
        const vis = getEnemyVisual(gameState.enemy);
        const isBoss = gameState.enemy?.tier === 'boss';
        const feetY = this.groundFeetY ?? 372;
        const y = vis.isBossSprite
            ? feetY - 64 * vis.scale
            : (vis.isScaledBoss
                ? feetY - 32 * vis.scale + (vis.yOffset ?? 0)
                : 248 - 32 * vis.scale + (vis.yOffset ?? 0));
        this.enemySprite = this.physics.add.sprite(x, y, vis.texture);
        this.enemySprite.setScale(vis.scale);
        this.enemySprite.setDepth(3);
        this.enemySprite.body.updateFromGameObject();
        this.enemySprite.play(vis.idleAnim);
        this.enemySprite.anims.timeScale = vis.idleTimeScale;
        this.enemySprite.visual = vis;
        this.bossEntryPlayed = false;
        if (isBoss) {
            this.enemySprite.setVisible(false).setAlpha(0);
            if (this.enemySprite.body) {
                this.enemySprite.body.enable = false;
            }
        }
        this.physics.add.collider(this.enemySprite, this.groundGroup);
    }
    async playBossEntrySequence() {
        const enemy = this.enemySprite;
        if (!enemy?.active || !this.sys?.isActive()) return;
        const vis = enemy.visual || getEnemyVisual(gameState.enemy);
        const uiScene = this.scene.get('uiScene');

        this.bossEntryToken = (this.bossEntryToken || 0) + 1;
        const token = this.bossEntryToken;
        const isAborted = () => Boolean(
            !this.sys?.isActive()
            || !this.enemySprite?.active
            || gameState.player.health <= 0
            || token !== this.bossEntryToken
            || uiScene?.isGameEnding
        );

        this.pauseState = true;
        this.cameraSystem.camShotRunning = true;
        this.cameraSystem.stopFollow();

        this.cameras.main.pan(enemy.x, enemy.y, 600, 'Sine.easeInOut');
        this.cameras.main.zoomTo(1.4, 600, 'Sine.easeInOut');
        await delay(this, 600);
        if (isAborted()) return;

        const bannerText = vis.bannerName || "BOSS";
        if (uiScene?.sys?.isActive()) {
            uiScene.showBossBanner?.(bannerText);
        }

        if (vis.isBossSprite) {
            if (enemy.body) {
                enemy.body.enable = true;
                enemy.body.reset(enemy.x, enemy.y);
            }
            enemy.setVisible(true).setAlpha(1);

            await new Promise((resolve) => {
                let done = false;
                let shaken = false;
                let fallbackTimer = null;
                const finish = () => {
                    if (done) return;
                    done = true;
                    if (enemy?.active) {
                        enemy.off(Phaser.Animations.Events.ANIMATION_UPDATE, onAnimUpdate);
                        enemy.off(Phaser.Animations.Events.ANIMATION_COMPLETE, onAnimComplete);
                    }
                    fallbackTimer?.remove?.(false);
                    this.events.off('shutdown', onShutdown);
                    resolve();
                };
                const onAnimUpdate = (_anim, frame, _go, frameKey) => {
                    if (isAborted() || shaken) return;
                    const targetKey = (vis.entryStartFrame ?? 8) + (vis.entryShakeFrame ?? 4);
                    if (frame?.index === 5 || frameKey === targetKey) {
                        shaken = true;
                        if (getSetting('screenShake')) {
                            this.cameras?.main?.shake(180, 0.006);
                        }
                    }
                };
                const onAnimComplete = (anim) => {
                    if (!anim || anim.key === vis.entryAnim) finish();
                };
                const onShutdown = () => finish();

                fallbackTimer = this.time.delayedCall(1800, finish);
                this.events.once('shutdown', onShutdown);
                enemy.on(Phaser.Animations.Events.ANIMATION_UPDATE, onAnimUpdate);
                enemy.on(Phaser.Animations.Events.ANIMATION_COMPLETE, onAnimComplete);
                enemy.play(vis.entryAnim);
            });
            if (isAborted()) return;
            enemy.play(vis.idleAnim, true);
        } else {
            const restY = enemy.y;
            enemy.setVisible(true).setAlpha(0).setY(restY + 28);

            await new Promise((resolve) => {
                let done = false;
                let tween = null;
                const finish = () => {
                    if (done) return;
                    done = true;
                    if (tween) tween.stop();
                    this.events.off('shutdown', onShutdown);
                    if (enemy?.active) {
                        enemy.setAlpha(1).setY(restY);
                        if (enemy.body) {
                            enemy.body.enable = true;
                            enemy.body.reset(enemy.x, restY);
                        }
                    }
                    resolve();
                };
                const onShutdown = () => finish();
                this.events.once('shutdown', onShutdown);
                tween = this.tweens.add({
                    targets: enemy,
                    y: restY,
                    alpha: 1,
                    duration: 750,
                    ease: 'Sine.easeOut',
                    onComplete: finish,
                    onStop: finish
                });
            });
            if (isAborted()) return;
        }

        this.cameraSystem.fitInCamera(this.hero, enemy);
        await delay(this, 550);
        if (isAborted()) return;

        enemy.play(vis.idleAnim, true);
        enemy.anims.timeScale = vis.idleTimeScale;
        if (uiScene?.sys?.isActive() && !uiScene.isGameEnding) {
            uiScene.startCombat();
        }
    }
    get camShotRunning() {
        return this.cameraSystem ? this.cameraSystem.camShotRunning : false;
    }
    set camShotRunning(val) {
        if (this.cameraSystem) this.cameraSystem.camShotRunning = val;
    }
    camShot(player, enemy) {
        this.cameraSystem.camShot(player, enemy);
    }
    fitInCamera(player, enemy) {
        this.cameraSystem.fitInCamera(player, enemy);
    }
    resetCamera() {
        this.cameraSystem.resetCamera();
    }
    reconstruction(index) {

        this.enemyIndex++;
        if (this.isEndless) {
            this.ensureEndlessEnemiesReady();
        } else if (this.enemyIndex >= this.enemyList.length) {
            const ui = this.scene.get('uiScene');
            const coinsLeft = ui?.coinCount ?? 0;
            this.scene.stop('uiScene');
            this.scene.start('EndScene', {
                status: 'win',
                level: this.levelNumber,
                turns: gameState.turnInLevel,
                timeMs: Math.round(this.activePlayMs),
                hp: gameState.player.health,
                maxHP: gameState.player.maxHP,
                coins: coinsLeft,
                legacy: { ...gameState.legacy }
            });
            return false;
        }
        const nextEnemy = this.enemyList[this.enemyIndex + 1];
        gameState.setEnemy(this.enemyList[this.enemyIndex], nextEnemy?.element ?? null);

        this.physics.world.setBounds(960 * index, 0, 2880, 540);
        this.cameraSystem.setBounds(960 * index, 0, 2880, 540);

        this.groundGroup.clear(true, true);

        const cols = 40;
        const rows = 3;
        const grTileW = 64;

        for (let i = 0; i < rows; i++) {
            for (let j = 0; j < cols; j++) {
                const tile = this.groundGroup.create(960 * index + j * grTileW, 360 + i * grTileW, 'ground', i == 0 ? 0 : 2);
                tile.setOrigin(0, 0);
                tile.setDepth(2);
                tile.refreshBody();
                if (i == 0) {
                    tile.setSize(64, 52);
                    tile.setOffset(0, 12);
                } else {
                    tile.setSize(64, 64);
                    tile.setOffset(0, 0);
                }
            }
        }
        this.hero.setDepth(10);

        this.variantFx?.cleanup();
        this.particles?.clearSide?.("enemy", true);
        this.spawnEnemySprite(960 * (2 + index));
        this.syncAllStatusVFX?.();

        this.objectsConstruct(index);
        return true;

    }
    objectsConstruct(index) {
        this.physics.world.setBounds(960 * index, 0, 2880, 540);
        this.cameraSystem?.setBounds(960 * index, 0, 2880, 540);
        this.parallax?.syncWave(index);

        const cullBeforeX = 960 * index - 160;
        if (Array.isArray(this.plantObjects) && this.plantObjects.length > 0) {
            const kept = [];
            for (const obj of this.plantObjects) {
                if (!obj || !obj.scene) continue;
                if (obj.x < cullBeforeX) {
                    obj.destroy();
                } else {
                    kept.push(obj);
                }
            }
            this.plantObjects = kept;
        }

        let n = 0;

        for (let i = 1; n < 2000; i++) {
            n += Math.floor(Math.random() * 500 + 10);

            const plant = this.add.image(960 * index + n, 316, 'plant_top');
            plant.setOrigin(0, 0);
            plant.setScale(2);
            plant.setDepth(1);

            const plantBot = this.add.image(960 * index + n, 332, 'plant_bot');
            plantBot.setOrigin(0, 0);
            plantBot.setScale(2);
            plantBot.setDepth(1);

            this.plantObjects?.push(plant, plantBot);
        }


    }
    update(time, delta) {
        if (Number.isFinite(delta) && delta > 0) {
            this.activePlayMs += delta;
        }
        this.parallax?.update(delta);
        this.particles?.update();
        this.checkEnemyStatusVFX();
        if (this.enemySprite.active) {
            const distance = Phaser.Math.Distance.Between(this.hero.x, this.hero.y, this.enemySprite.x, this.enemySprite.y);
            if (distance < 576 && !this.cameraSystem.camShotRunning) {
                this.hero.setVelocityX(0);
                this.hero.play('idle');
                this.heroState = 'idle';
                if (gameState.enemy?.tier === 'boss') {
                    if (!this.bossEntryPlayed) {
                        this.bossEntryPlayed = true;
                        this.playBossEntrySequence();
                    }
                } else {
                    this.cameraSystem.camShot(this.hero, this.enemySprite);
                    this.time.delayedCall(2000, () => {
                        if (!this.sys?.isActive() || !this.enemySprite?.active || gameState.player.health <= 0) return;
                        const uiScene = this.scene.get('uiScene');
                        if (uiScene?.sys?.isActive() && !uiScene.isGameEnding) {
                            uiScene.startCombat();
                        }
                    });
                }
            }
        }

        if (this.pauseState) return;
        if (this.enemySprite?.active && gameState.player.health > 0) {
            if (this.heroState !== 'runR') {
                this.hero.setFlipX(false);
                this.hero.play('sprint-right', true);
                this.heroState = 'runR';
            }
            this.hero.setVelocityX(300);
        } else {
            this.hero.setVelocityX(0);
            if (this.heroState !== 'idle') {
                this.hero.setFlipX(false);
                this.hero.play('idle', true);
                this.heroState = 'idle';
            }
        }
        this.registry.set('hero-position', {
            x: this.hero.x,
            y: this.hero.y,
        })
    }
}