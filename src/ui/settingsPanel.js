import Phaser from "phaser";
import { colors, textStyles, spacing, makeText } from "./theme.js";
import { getSetting, setSetting } from "./settings.js";
import { makeButton } from "./uiKit.js";
import { clearProgressionStorage } from "../data/progression.js";
import { endlessSync } from "../net/endlessSync.js";
import audioManager from "../systems/audioManager.js";

/**
 * Build reusable settings controls inside a container.
 * @param {Phaser.Scene} scene
 * @param {Phaser.GameObjects.Container} container
 * @param {number} w
 * @param {number} h
 * @param {object} [opts]
 */
export function buildSettingsContent(scene, container, w, h, opts = {}) {
    const { showHeader = true } = opts;
    const topY = -h / 2 + (showHeader ? spacing.md : spacing.sm);

    if (showHeader) {
        const header = scene.add.text(0, topY, "SETTINGS", {
            ...textStyles.TITLE,
            fontSize: "24px",
            color: colors.highlight
        }).setOrigin(0.5);
        container.add(header);
    }

    const rowWidth = Math.min(w - spacing.md * 2, 420);
    const labelX = -rowWidth / 2;
    const rightEdge = rowWidth / 2;
    const rowStep = 50;
    const firstRowY = showHeader ? topY + 42 : topY + 22;

    const addVolumeRow = (label, settingKey, y, { isSfx = false } = {}) => {
        const rowLabel = scene.add.text(labelX, y, label, textStyles.LABEL).setOrigin(0, 0.5);
        const raw = Number(getSetting(settingKey));
        let pct = Math.round(Phaser.Math.Clamp(Number.isFinite(raw) ? raw : 0.7, 0, 1) * 10) * 10;

        const btnSize = 44;
        const valW = 54;
        const plusX = rightEdge - btnSize / 2;
        const valX = plusX - btnSize / 2 - valW / 2;
        const minusX = valX - valW / 2 - btnSize / 2;

        const valText = makeText(scene, valX, y, `${pct}%`, "number", {
            fontSize: "16px",
            color: colors.highlight
        }).setOrigin(0.5);

        const updateControls = () => {
            valText.setText(`${pct}%`);
            minusBtn.setEnabled(pct > 0);
            plusBtn.setEnabled(pct < 100);
        };

        const applyChange = (nextPct) => {
            pct = Phaser.Math.Clamp(nextPct, 0, 100);
            setSetting(settingKey, pct / 100);
            audioManager.refreshVolumes();
            if (isSfx) {
                audioManager.playSfx(scene, "ui_click");
            }
            updateControls();
        };

        const minusBtn = makeButton(scene, minusX, y, "-", {
            w: btnSize,
            h: btnSize,
            variant: "secondary",
            fontSize: "20px",
            clickSfx: isSfx ? null : "ui_click",
            onClick: () => applyChange(pct - 10)
        });

        const plusBtn = makeButton(scene, plusX, y, "+", {
            w: btnSize,
            h: btnSize,
            variant: "secondary",
            fontSize: "20px",
            clickSfx: isSfx ? null : "ui_click",
            onClick: () => applyChange(pct + 10)
        });

        updateControls();
        container.add([rowLabel, minusBtn, valText, plusBtn]);
    };

    // 1. Music & SFX Volume controls
    const musicY = firstRowY;
    addVolumeRow("Music", "musicVolume", musicY);

    const sfxY = musicY + rowStep;
    addVolumeRow("SFX", "sfxVolume", sfxY, { isSfx: true });

    const toggleW = 104;
    const toggleX = rightEdge - toggleW / 2;

    // 3. Screen Shake toggle
    const shakeY = sfxY + rowStep;
    const shakeLabel = scene.add.text(labelX, shakeY, "Screen Shake", textStyles.LABEL).setOrigin(0, 0.5);
    let shakeVal = Boolean(getSetting("screenShake"));
    const shakeBtn = makeButton(scene, toggleX, shakeY, shakeVal ? "ON" : "OFF", {
        w: toggleW,
        h: 44,
        variant: shakeVal ? "primary" : "secondary",
        onClick: () => {
            shakeVal = !shakeVal;
            setSetting("screenShake", shakeVal);
            shakeBtn.setLabel(shakeVal ? "ON" : "OFF");
            if (shakeBtn.bg?.setTint) {
                shakeBtn.bg.setTint(shakeVal ? 0xffffff : 0xc8d4ea);
            }
        }
    });
    container.add([shakeLabel, shakeBtn]);

    // 4. Reduce Flashing toggle
    const flashY = shakeY + rowStep;
    const flashLabel = scene.add.text(labelX, flashY, "Reduce Flashing", textStyles.LABEL).setOrigin(0, 0.5);
    let flashVal = Boolean(getSetting("reduceFlashing"));
    const flashBtn = makeButton(scene, toggleX, flashY, flashVal ? "ON" : "OFF", {
        w: toggleW,
        h: 44,
        variant: flashVal ? "primary" : "secondary",
        onClick: () => {
            flashVal = !flashVal;
            setSetting("reduceFlashing", flashVal);
            flashBtn.setLabel(flashVal ? "ON" : "OFF");
            if (flashBtn.bg?.setTint) {
                flashBtn.bg.setTint(flashVal ? 0xffffff : 0xc8d4ea);
            }
        }
    });
    container.add([flashLabel, flashBtn]);

    // 5. Reset Progress with inline confirm step
    const resetY = flashY + rowStep;
    const confirmGroup = scene.add.container(0, resetY);
    confirmGroup.setVisible(false);

    const statusText = scene.add.text(0, resetY + 34, "", {
        ...textStyles.SMALL,
        color: colors.success
    }).setOrigin(0.5);

    const resetBtn = makeButton(scene, 0, resetY, "Reset Progress", {
        w: 200,
        h: 44,
        variant: "danger",
        onClick: () => {
            resetBtn.setVisible(false);
            confirmGroup.setVisible(true);
            statusText.setText("");
        }
    });

    const compact = w < 420;
    const confirmLabel = scene.add.text(compact ? 0 : -110, compact ? -18 : 0, "Clear all data?", {
        ...textStyles.SMALL,
        color: colors.danger
    }).setOrigin(compact ? 0.5 : 0, 0.5);

    const confirmYes = makeButton(scene, compact ? -54 : 36, compact ? 14 : 0, "Confirm", {
        w: 100,
        h: 44,
        variant: "danger",
        onClick: () => {
            clearProgressionStorage();
            try {
                localStorage.removeItem("ob_records");
            } catch {
                // Ignore storage errors
            }
            endlessSync.resetAll();
            scene.events?.emit("progress-reset");
            opts.onProgressReset?.();
            confirmGroup.setVisible(false);
            resetBtn.setVisible(true);
            statusText.setText("Progress cleared.");
        }
    });

    const confirmCancel = makeButton(scene, compact ? 54 : 144, compact ? 14 : 0, "Cancel", {
        w: 96,
        h: 44,
        variant: "secondary",
        onClick: () => {
            confirmGroup.setVisible(false);
            resetBtn.setVisible(true);
        }
    });

    confirmGroup.add([confirmLabel, confirmYes, confirmCancel]);
    container.add([resetBtn, confirmGroup, statusText]);
}
