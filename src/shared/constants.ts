import type { AppConfig } from "./types";

export const DEFAULT_CONFIG: AppConfig = {
  bodyCheckBaseInterval: 20 * 60 * 1000,       // 20 minutes
  bodyCheckTiredInterval: 15 * 60 * 1000,       // 15 minutes
  bodyCheckVeryTiredInterval: 10 * 60 * 1000,   // 10 minutes
  consecutiveVeryTiredThreshold: 3,
  consecutiveIgnoreThreshold: 3,
  absoluteTimeLimit: 4 * 60 * 60 * 1000,        // 4 hours
  commitmentOverdueInterval: 5 * 60 * 1000,     // 5 minutes
  commitmentForceAfter: 15 * 60 * 1000,         // 15 minutes
  forceCountdown: 60 * 1000,                     // 60 seconds
  soundEffect: "singing-bowl",
  autoStart: true,
};

export const PROCESS_SCAN_INTERVAL = 10 * 1000; // 10 seconds
