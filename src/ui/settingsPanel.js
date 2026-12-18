import { colors, textStyles, spacing } from "./theme.js";
import { getSetting, setSetting } from "./settings.js";
import { makeButton } from "./uiKit.js";

/**
 * Build reusable settings controls inside a container.
 * @param {Phaser.Scene} scene
 * @param {Phaser.GameObjects.Container} container
 * @param {number} w
 * @param {number} h
 */
export function buildSettingsContent(scene, container, w, h) {
    const topY = -h / 2 + spacing.lg;

    const header = scene.add.text(0, topY, "SETTINGS", {
        ...textStyles.TITLE,
        fontSize: "24px",
        color: colors.highlight
    }).setOrigin(0.5);
    container.add(header);

    const rowWidth = Math.min(w - spacing.md * 2, 420);
    const labelX = -rowWidth / 2;
    const toggleW = 104;
    const toggleX = rowWidth / 2 - toggleW / 2;

    // 1. Screen Shake toggle
    const shakeY = topY + spacing.lg + spacing.xs;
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

    // 2. Reduce Flashing toggle
    const flashY = shakeY + spacing.xl + spacing.xs;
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

    // 3. Reset Progress with inline confirm step
    const resetY = flashY + spacing.xl + spacing.xs;
    const confirmGroup = scene.add.container(0, resetY);
    confirmGroup.setVisible(false);

    const statusText = scene.add.text(0, resetY + spacing.lg + spacing.xs, "", {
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
            try {
                localStorage.removeItem("level");
                localStorage.removeItem("ob_records");
            } catch {
                // Ignore storage errors
            }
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
