import { z } from 'zod';
import { TIMING_CONFIG } from './timingConfig';

/**
 * Blocks NaN, Infinity, -Infinity, and negative values from corrupting economy state.
 */
export function safeNum(val: unknown, fallback = 0): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0) {
    return fallback;
  }
  return num;
}

/**
 * Clamps offline elapsed seconds to [0, MAX_OFFLINE_EARN_SEC] to guard against device clock skew.
 */
export function calcSafeOfflineSec(lastSavedMs: number, nowMs: number = Date.now()): number {
  if (!Number.isFinite(lastSavedMs) || !Number.isFinite(nowMs) || lastSavedMs <= 0) {
    return 0;
  }
  const deltaSec = Math.floor((nowMs - lastSavedMs) / 1000);
  if (deltaSec <= 0) return 0;
  return Math.min(deltaSec, TIMING_CONFIG.MAX_OFFLINE_EARN_SEC);
}

export interface AccurateTimerHandle {
  start: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  getRemainingMs: () => number;
  isInCoyoteGrace: () => boolean;
}

/**
 * Drift-free timer using performance.now() + requestAnimationFrame,
 * supporting pause/resume and COYOTE_GRACE_MS before hard expire.
 */
export function createAccurateTimer(
  durationMs: number,
  onTick: (remainingMs: number, inCoyoteGrace: boolean) => void,
  onExpire: () => void,
  graceMs: number = TIMING_CONFIG.COYOTE_GRACE_MS
): AccurateTimerHandle {
  let rafId: number | null = null;
  let running = false;
  let expired = false;
  let elapsedMs = 0;
  let lastFrameTs = 0;

  const cancelFrame = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const loop = (now: number) => {
    if (!running || expired) return;
    const dt = Math.max(0, now - lastFrameTs);
    lastFrameTs = now;
    elapsedMs += dt;

    const remainingMs = Math.max(0, durationMs - elapsedMs);
    const hardLimitMs = durationMs + graceMs;
    const inCoyoteGrace = elapsedMs >= durationMs && elapsedMs < hardLimitMs;

    onTick(remainingMs, inCoyoteGrace);

    if (elapsedMs >= hardLimitMs) {
      expired = true;
      running = false;
      cancelFrame();
      onExpire();
      return;
    }

    rafId = requestAnimationFrame(loop);
  };

  return {
    start() {
      cancelFrame();
      elapsedMs = 0;
      expired = false;
      running = true;
      lastFrameTs = performance.now();
      rafId = requestAnimationFrame(loop);
    },
    pause() {
      if (!running) return;
      const now = performance.now();
      elapsedMs += Math.max(0, now - lastFrameTs);
      running = false;
      cancelFrame();
    },
    resume() {
      if (running || expired) return;
      running = true;
      lastFrameTs = performance.now();
      rafId = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      expired = true;
      cancelFrame();
    },
    getRemainingMs() {
      return Math.max(0, durationMs - elapsedMs);
    },
    isInCoyoteGrace() {
      return elapsedMs >= durationMs && elapsedMs < durationMs + graceMs;
    },
  };
}

/**
 * Safely loads and Zod-validates JSON from localStorage.
 * Falls back cleanly to defaultState on parse error or schema mismatch.
 */
export function safeLoadSave<T>(
  key: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  defaultState: T
): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return defaultState;
    }
    const raw = window.localStorage.getItem(key);
    if (!raw) return defaultState;
    const parsed: unknown = JSON.parse(raw);
    const result = schema.safeParse(parsed);
    if (result.success) {
      return result.data;
    }
    console.warn(`[safeLoadSave] Validation failed for "${key}", using fallback.`, result.error.flatten());
    return defaultState;
  } catch (err) {
    console.warn(`[safeLoadSave] Corrupted save for "${key}", using fallback.`, err);
    return defaultState;
  }
}

export function safeWriteSave<T>(key: string, data: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.warn(`[safeWriteSave] Failed to persist "${key}".`, err);
  }
}
