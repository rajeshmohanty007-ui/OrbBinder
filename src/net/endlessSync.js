import Phaser from "phaser";
import { startRun, recordKill, endRun } from "./api.js";
import { NICKNAME_RE, validateNickname } from "./nickname.js";
import { generateLocalSeed } from "../data/endlessGenerator.js";
import { isEndlessUnlocked } from "../data/progression.js";
import {
    buildEndlessSaveFromState,
    clearEndlessPending,
    createInitialEndlessSave,
    deleteEndlessSave,
    loadEndlessPending,
    loadEndlessSave,
    updateEndlessSaveSync,
    writeEndlessPending,
    writeEndlessSave
} from "../data/endlessStorage.js";

const KILL_INTERVAL_MS = 4500;
const RETRY_BACKOFF_MS = [4500, 6000, 10000, 15000];
const SYNC_WAIT_TIMEOUT_MS = 15000;
const MAX_WAIT_FAILURES = 2;
export { NICKNAME_RE };

class EndlessSyncManager extends Phaser.Events.EventEmitter {
    constructor() {
        super();
        this._gen = 0;
        this._timer = null;
        this._run = null;
        this._resumed = false;
        this._lastSyncError = null;
        this._lastSyncStatus = 0;
    }

    _clearTimer() {
        if (this._timer !== null) {
            clearTimeout(this._timer);
            this._timer = null;
        }
    }

    getStatus() {
        if (!this._run) {
            return {
                mode: null,
                runId: null,
                ranked: false,
                kills: 0,
                confirmedKills: 0,
                inFlight: false
            };
        }
        return {
            mode: this._run.mode,
            runId: this._run.runId,
            ranked: this._run.ranked,
            kills: this._run.kills,
            confirmedKills: this._run.confirmedKills,
            inFlight: this._run.inFlight
        };
    }

    isRanked() {
        return Boolean(this._run?.ranked);
    }

    resumeFromStorage() {
        if (!isEndlessUnlocked()) return;
        if (this._resumed && this._run) return;
        this._resumed = true;

        const save = loadEndlessSave();
        if (save) {
            this.attachActiveSave(save);
            return;
        }

        const pending = loadEndlessPending();
        if (pending && pending.ranked) {
            this._clearTimer();
            this._gen += 1;
            this._run = {
                mode: "pending",
                runId: pending.runId,
                token: pending.token,
                seed: pending.seed,
                ranked: true,
                kills: pending.kills,
                confirmedKills: pending.confirmedKills,
                lastKillSentAt: pending.lastKillSentAt || 0,
                retryCount: 0,
                inFlight: false
            };
            if (this._run.confirmedKills < this._run.kills) {
                this._scheduleNext();
            }
        }
    }

    cancelStart() {
        this._clearTimer();
        this._gen += 1;
    }

    resetAll() {
        this._clearTimer();
        this._gen += 1;
        deleteEndlessSave();
        clearEndlessPending();
        this._run = null;
        this._resumed = false;
        this._lastSyncError = null;
        this._lastSyncStatus = 0;
        this.emit("sync-updated", this.getStatus());
    }

    async startNewRun() {
        if (!isEndlessUnlocked()) return null;
        this._clearTimer();
        this._gen += 1;
        const gen = this._gen;
        this._lastSyncError = null;
        this._lastSyncStatus = 0;
        clearEndlessPending();
        deleteEndlessSave();

        const res = await startRun();
        if (gen !== this._gen) {
            return null;
        }
        const now = Date.now();

        let save;
        if (res.ok && res.data?.runId && res.data?.token && Number.isFinite(Number(res.data?.seed))) {
            save = createInitialEndlessSave({
                runId: res.data.runId,
                token: res.data.token,
                seed: Number(res.data.seed),
                ranked: true,
                lastKillSentAt: now
            });
        } else {
            save = createInitialEndlessSave({
                runId: null,
                token: null,
                seed: generateLocalSeed(),
                ranked: false,
                lastKillSentAt: 0
            });
        }

        writeEndlessSave(save);
        this._run = {
            mode: "active",
            runId: save.runId,
            token: save.token,
            seed: save.seed,
            ranked: save.ranked,
            kills: 0,
            confirmedKills: 0,
            lastKillSentAt: save.lastKillSentAt,
            retryCount: 0,
            inFlight: false
        };
        this.emit("sync-updated", this.getStatus());
        return save;
    }

    attachActiveSave(save) {
        if (!save) return null;
        clearEndlessPending();

        if (
            this._run &&
            this._run.mode === "active" &&
            save.ranked &&
            this._run.runId === save.runId
        ) {
            this._run.kills = Math.max(this._run.kills, save.kills);
            if (this._run.ranked && this._run.confirmedKills < this._run.kills && !this._run.inFlight && this._timer === null) {
                this._scheduleNext();
            }
            return {
                ranked: this._run.ranked,
                confirmedKills: this._run.confirmedKills
            };
        }

        this._clearTimer();
        this._gen += 1;
        this._run = {
            mode: "active",
            runId: save.runId,
            token: save.token,
            seed: save.seed,
            ranked: save.ranked,
            kills: save.kills,
            confirmedKills: save.confirmedKills,
            lastKillSentAt: save.lastKillSentAt || 0,
            retryCount: 0,
            inFlight: false
        };

        if (this._run.ranked && this._run.confirmedKills < this._run.kills) {
            this._scheduleNext();
        }
        return {
            ranked: this._run.ranked,
            confirmedKills: this._run.confirmedKills
        };
    }

    recordLocalKill({ baseSave, gameState, coins }) {
        if (!this._run && baseSave) {
            this.attachActiveSave(baseSave);
        }
        const kills = (this._run?.kills ?? baseSave?.kills ?? 0) + 1;
        if (this._run) {
            this._run.kills = kills;
        }

        const updatedSave = buildEndlessSaveFromState({
            baseSave: {
                runId: this._run?.runId ?? baseSave?.runId ?? null,
                token: this._run?.token ?? baseSave?.token ?? null,
                seed: this._run?.seed ?? baseSave?.seed ?? 1,
                lastKillSentAt: this._run?.lastKillSentAt ?? baseSave?.lastKillSentAt ?? 0
            },
            gameState,
            kills,
            confirmedKills: this._run?.confirmedKills ?? baseSave?.confirmedKills ?? 0,
            ranked: Boolean(this._run?.ranked),
            lastKillSentAt: this._run?.lastKillSentAt ?? baseSave?.lastKillSentAt ?? 0,
            coins
        });

        writeEndlessSave(updatedSave);
        this.emit("sync-updated", this.getStatus());

        if (this._run?.ranked && this._run.confirmedKills < this._run.kills) {
            this._scheduleNext();
        }

        return updatedSave;
    }

    markRunEnded() {
        deleteEndlessSave();
        if (!this._run) {
            clearEndlessPending();
            return null;
        }

        if (this._run.ranked && this._run.kills > 0) {
            this._run.mode = "pending";
            writeEndlessPending({
                version: 1,
                runId: this._run.runId,
                token: this._run.token,
                seed: this._run.seed,
                ranked: true,
                kills: this._run.kills,
                confirmedKills: this._run.confirmedKills,
                lastKillSentAt: this._run.lastKillSentAt
            });
            if (this._run.confirmedKills < this._run.kills) {
                this._scheduleNext();
            }
            return this.getStatus();
        }

        this._clearTimer();
        this._gen += 1;
        clearEndlessPending();
        const status = this.getStatus();
        this._run.mode = "ended";
        return status;
    }

    skipPendingSubmission() {
        this._clearTimer();
        this._gen += 1;
        clearEndlessPending();
        this._run = null;
        this.emit("sync-updated", this.getStatus());
    }

    _persistSyncProgress() {
        if (!this._run) return;
        if (this._run.mode === "active") {
            updateEndlessSaveSync(this._run.runId, {
                confirmedKills: this._run.confirmedKills,
                ranked: this._run.ranked,
                lastKillSentAt: this._run.lastKillSentAt
            });
        } else if (this._run.mode === "pending") {
            if (this._run.ranked && this._run.kills > 0) {
                writeEndlessPending({
                    version: 1,
                    runId: this._run.runId,
                    token: this._run.token,
                    seed: this._run.seed,
                    ranked: true,
                    kills: this._run.kills,
                    confirmedKills: this._run.confirmedKills,
                    lastKillSentAt: this._run.lastKillSentAt
                });
            } else {
                clearEndlessPending();
            }
        }
    }

    _scheduleNext(minDelayMs = 0) {
        if (!this._run || !this._run.ranked) return;
        if (this._run.confirmedKills >= this._run.kills) return;
        if (this._run.inFlight || this._timer !== null) return;

        const now = Date.now();
        const sinceLast = now - (this._run.lastKillSentAt || 0);
        const intervalWait = Math.max(0, KILL_INTERVAL_MS - sinceLast);
        const waitMs = Math.max(minDelayMs, intervalWait);
        const gen = this._gen;

        this._timer = setTimeout(() => {
            this._timer = null;
            this._processNext(gen);
        }, waitMs);
    }

    async _processNext(gen) {
        if (gen !== this._gen || !this._run || !this._run.ranked) return;
        if (this._run.confirmedKills >= this._run.kills || this._run.inFlight) return;

        const now = Date.now();
        const sinceLast = now - (this._run.lastKillSentAt || 0);
        if (sinceLast < KILL_INTERVAL_MS) {
            this._scheduleNext(KILL_INTERVAL_MS - sinceLast);
            return;
        }

        const killNumber = this._run.confirmedKills + 1;
        this._run.inFlight = true;
        this._run.lastKillSentAt = now;
        this._persistSyncProgress();

        const res = await recordKill(this._run.runId, this._run.token, killNumber);
        if (gen !== this._gen || !this._run) return;

        this._run.inFlight = false;
        this._run.lastKillSentAt = Date.now();

        if (res.ok) {
            this._run.confirmedKills = killNumber;
            this._run.retryCount = 0;
            this._lastSyncError = null;
            this._lastSyncStatus = 200;
            this._persistSyncProgress();
            this.emit("sync-updated", this.getStatus());

            if (this._run.confirmedKills < this._run.kills) {
                this._scheduleNext();
            } else {
                this.emit("sync-idle", this.getStatus());
            }
            return;
        }

        if (res.status === 401 || res.status === 404 || res.status === 409) {
            this._run.ranked = false;
            this._clearTimer();
            this._persistSyncProgress();
            this.emit("sync-updated", this.getStatus());
            this.emit("run-unranked", this.getStatus());
            return;
        }

        // Network error, timeout (status 0), 429, or 5xx: retry same killNumber later
        this._lastSyncStatus = res.status ?? 0;
        this._lastSyncError = res.error || "Score sync is unavailable right now. Please try again later.";
        this._run.retryCount = (this._run.retryCount || 0) + 1;
        const backoff = RETRY_BACKOFF_MS[Math.min(this._run.retryCount - 1, RETRY_BACKOFF_MS.length - 1)];
        this._persistSyncProgress();
        this.emit("sync-updated", this.getStatus());
        this.emit("sync-retry-failed", {
            status: this._lastSyncStatus,
            error: this._lastSyncError,
            retryCount: this._run.retryCount
        });
        this._scheduleNext(backoff);
    }

    async waitForKillsConfirmed({ timeoutMs = SYNC_WAIT_TIMEOUT_MS } = {}) {
        if (!this._run) return { ok: false, unranked: true };
        if (!this._run.ranked) return { ok: false, unranked: true };
        if (this._run.confirmedKills >= this._run.kills) return { ok: true, unranked: false };

        const runId = this._run.runId;
        this._run.retryCount = 0;
        this._lastSyncError = null;
        this._lastSyncStatus = 0;
        this._scheduleNext(0);

        return new Promise((resolve) => {
            let lastConfirmed = this._run?.confirmedKills ?? 0;
            let failuresDuringWait = 0;
            let stallTimer = null;

            const finish = (result) => {
                if (stallTimer !== null) {
                    clearTimeout(stallTimer);
                    stallTimer = null;
                }
                this.off("sync-idle", onIdle);
                this.off("sync-updated", onUpdated);
                this.off("run-unranked", onUnranked);
                this.off("sync-retry-failed", onRetryFailed);
                resolve(result);
            };

            const resetStallTimer = () => {
                if (stallTimer !== null) {
                    clearTimeout(stallTimer);
                }
                stallTimer = setTimeout(() => {
                    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
                    finish({
                        ok: false,
                        unranked: false,
                        timedOut: true,
                        status: this._lastSyncStatus || 0,
                        error: this._lastSyncError || (isOffline
                            ? "Can't connect. Check your internet and try again."
                            : "That took too long. Please try again.")
                    });
                }, timeoutMs);
            };

            const onIdle = () => {
                finish({ ok: true, unranked: false });
            };
            const onUnranked = () => {
                finish({ ok: false, unranked: true });
            };
            const onUpdated = (status) => {
                if (!status.ranked || status.runId !== runId) {
                    finish({ ok: false, unranked: true });
                } else if (status.confirmedKills >= status.kills) {
                    finish({ ok: true, unranked: false });
                } else if (status.confirmedKills > lastConfirmed) {
                    lastConfirmed = status.confirmedKills;
                    failuresDuringWait = 0;
                    resetStallTimer();
                }
            };
            const onRetryFailed = ({ status, error }) => {
                failuresDuringWait += 1;
                const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
                if (isOffline || failuresDuringWait >= MAX_WAIT_FAILURES) {
                    finish({
                        ok: false,
                        unranked: false,
                        status: status ?? 0,
                        error: error || "Can't connect. Check your internet and try again."
                    });
                }
            };

            resetStallTimer();
            this.on("sync-idle", onIdle);
            this.on("sync-updated", onUpdated);
            this.on("run-unranked", onUnranked);
            this.on("sync-retry-failed", onRetryFailed);
        });
    }

    async submitRunScore(nickname) {
        const nickResult = validateNickname(nickname);
        if (!nickResult.ok) {
            return {
                ok: false,
                status: 400,
                data: null,
                error: nickResult.error
            };
        }
        if (!this._run || !this._run.ranked || !this._run.runId || !this._run.token) {
            return {
                ok: false,
                status: 0,
                data: null,
                unranked: true,
                error: "Run is unranked"
            };
        }

        const runId = this._run.runId;
        const token = this._run.token;
        const waitRes = await this.waitForKillsConfirmed();
        if (!waitRes.ok) {
            if (waitRes.unranked || !this._run || this._run.runId !== runId || !this._run.ranked) {
                return {
                    ok: false,
                    status: 0,
                    data: null,
                    unranked: true,
                    error: "Run became unranked"
                };
            }
            return {
                ok: false,
                status: waitRes.status ?? 0,
                data: null,
                unranked: false,
                error: waitRes.error || "Score sync is unavailable right now. Please try again later."
            };
        }

        if (!this._run || this._run.runId !== runId || !this._run.ranked) {
            return {
                ok: false,
                status: 0,
                data: null,
                unranked: true,
                error: "Run became unranked"
            };
        }

        const res = await endRun(runId, token, nickResult.nickname);
        if (res.ok) {
            clearEndlessPending();
            if (this._run && this._run.runId === runId) {
                this._run.mode = "submitted";
            }
            this.emit("sync-updated", this.getStatus());
        } else if (res.status === 401 || res.status === 404) {
            clearEndlessPending();
        }
        return res;
    }
}

export const endlessSync = new EndlessSyncManager();
