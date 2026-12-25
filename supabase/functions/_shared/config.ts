export const CURRENT_SEASON = 0;
export const MAX_BODY_BYTES = 8192;

// Minimum interval between consecutive kills (or run start -> first kill).
// Verified against combat timings in src/scenes/gameScene.js & src/components/beamUI.js:
// - camShot camera intro: 2000 ms (gameScene.js)
// - beamFire windup: 700 ms (gameScene.js) + beamAnimation sustain: 1300 ms (beamUI.js) = 2000 ms
// - wave traversal at 300 px/s across 960 px chunk: ~3200 ms
// Total minimum is ~7.2 s in standard combat (4.0 s even without traversal).
export const MIN_KILL_INTERVAL_SECONDS = 4;

export const START_RUN_RATE_LIMIT = 20;
export const RECORD_KILL_RATE_LIMIT = 1500;
export const END_RUN_RATE_LIMIT = 60;
export const LEADERBOARD_RATE_LIMIT = 120;
export const FEEDBACK_RATE_LIMIT = 5;
export const RATE_LIMIT_WINDOW_SECONDS = 3600;
export const LEADERBOARD_LIMIT = 20;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const NICKNAME_RE = /^[A-Za-z0-9 _-]{3,16}$/;
