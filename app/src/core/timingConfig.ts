export const TIMING_CONFIG = {
  ERROR_ANTICIPATION_MS: 600,     // Show ERROR banner before countdown starts
  HITSTOP_FREEZE_MS: 60,          // Freeze frame on submit
  SCREEN_SHAKE_MS: 120,           // 4px shake on impact
  BOSS_NEXT_TRANSITION_MS: 450,   // Pause boss timer between consecutive stages
  BOSS_CASCADING_PAUSE_MS: 800,   // Boss dialogue + 2nd constraint overlay
  SCORE_ROLLUP_MS: 400,           // Ease-out number rollup
  COYOTE_GRACE_MS: 250,           // Grace period after 0.00s ("CLUTCH SAVE")
  INPUT_BUFFER_MS: 150,           // Pre-input buffer for TrafficDefense
  TUNING_STABILIZE_HOLD_MS: 350,  // Required hold inside safe_range
  URGENCY_THRESHOLD_SEC: 5.0,     // Red vignette + ticking SFX
  CRITICAL_THRESHOLD_SEC: 2.0,    // 2x heartbeat acceleration
  MAX_OFFLINE_EARN_SEC: 28800,    // 8-hour offline cap
  ERROR_DURATION_MS: 20000,       // Fallback normal error duration
  BOSS_DURATION_MS: 60000,        // 60s boss rush total timer
  IDLE_ERROR_MIN_SEC: 12,         // Min seconds between random errors
  IDLE_ERROR_MAX_SEC: 22,         // Max seconds between random errors
} as const;

export type TimingConfig = typeof TIMING_CONFIG;
