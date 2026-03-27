import type { AppConfig, SessionMode } from "@shared/types";

export type ForceReason =
  | "consecutive_very_tired"
  | "consecutive_ignored"
  | "absolute_limit"
  | "commitment_overdue";

interface SchedulerCallbacks {
  onBodyCheck: () => void;
  onTimeCommitment: () => void;
  onForceIntervention: (reason: ForceReason) => void;
}

export class ReminderScheduler {
  private config: AppConfig;
  private callbacks: SchedulerCallbacks;

  private bodyTimer: ReturnType<typeof setTimeout> | null = null;
  private commitTimer: ReturnType<typeof setTimeout> | null = null;
  private absoluteTimer: ReturnType<typeof setTimeout> | null = null;

  private currentBodyInterval: number;
  private consecutiveVeryTired = 0;
  private consecutiveIgnored = 0;

  private mode: SessionMode = "no_plans";
  private committedTime: number | null = null;
  private commitmentOverdueStartTime: number | null = null;
  private stopped = false;
  private sessionActive = false;

  constructor(config: AppConfig, callbacks: SchedulerCallbacks) {
    this.config = config;
    this.callbacks = callbacks;
    this.currentBodyInterval = config.bodyCheckBaseInterval;
  }

  startSession(mode: SessionMode, committedTime: number | null): void {
    this.sessionActive = true;
    this.stopped = false;
    this.mode = mode;
    this.committedTime = committedTime;
    this.consecutiveVeryTired = 0;
    this.consecutiveIgnored = 0;
    this.commitmentOverdueStartTime = null;
    this.currentBodyInterval = this.config.bodyCheckBaseInterval;

    this.scheduleBodyCheck();
    this.scheduleAbsoluteLimit();

    if (mode === "has_plans" && committedTime !== null) {
      this.scheduleTimeCommitment();
    }
  }

  stop(): void {
    this.stopped = true;
    this.sessionActive = false;
    this.clearAllTimers();
  }

  handleBodyResponse(response: "good" | "tired" | "very_tired" | "ignored"): void {
    if (this.stopped || !this.sessionActive) return;

    if (response === "ignored") {
      this.consecutiveIgnored++;
      if (this.consecutiveIgnored >= this.config.consecutiveIgnoreThreshold) {
        this.callbacks.onForceIntervention("consecutive_ignored");
        return;
      }
      // Keep same interval on ignore
    } else {
      this.consecutiveIgnored = 0;

      if (response === "very_tired") {
        this.consecutiveVeryTired++;
        this.currentBodyInterval = this.config.bodyCheckVeryTiredInterval;
        if (this.consecutiveVeryTired >= this.config.consecutiveVeryTiredThreshold) {
          this.callbacks.onForceIntervention("consecutive_very_tired");
          return;
        }
      } else if (response === "tired") {
        this.consecutiveVeryTired = 0;
        this.currentBodyInterval = this.config.bodyCheckTiredInterval;
      } else {
        this.consecutiveVeryTired = 0;
        this.currentBodyInterval = this.config.bodyCheckBaseInterval;
      }
    }

    this.scheduleBodyCheck();
  }

  handleTimeCommitmentResponse(response: "go_do_things" | "wait_5min"): void {
    if (this.stopped || !this.sessionActive) return;

    if (response === "go_do_things") {
      if (this.commitTimer) { clearTimeout(this.commitTimer); this.commitTimer = null; }
      return;
    }

    // wait_5min — track overdue start and check force threshold
    if (this.commitmentOverdueStartTime === null) {
      this.commitmentOverdueStartTime = Date.now();
    }

    const overdueMs = Date.now() - this.commitmentOverdueStartTime;
    if (overdueMs + this.config.commitmentOverdueInterval >= this.config.commitmentForceAfter) {
      const remaining = this.config.commitmentForceAfter - overdueMs;
      if (remaining <= 0) {
        this.callbacks.onForceIntervention("commitment_overdue");
      } else {
        this.commitTimer = setTimeout(() => {
          if (!this.stopped) this.callbacks.onForceIntervention("commitment_overdue");
        }, remaining);
      }
    } else {
      this.scheduleCommitmentOverdue();
    }
  }

  private scheduleBodyCheck(): void {
    if (this.bodyTimer) clearTimeout(this.bodyTimer);
    this.bodyTimer = setTimeout(() => {
      if (!this.stopped) this.callbacks.onBodyCheck();
    }, this.currentBodyInterval);
  }

  private scheduleTimeCommitment(): void {
    if (this.commitTimer) { clearTimeout(this.commitTimer); this.commitTimer = null; }
    const delay = this.committedTime! - Date.now();
    if (delay <= 0) {
      this.commitmentOverdueStartTime = Date.now();
      this.callbacks.onTimeCommitment();
      return;
    }
    this.commitTimer = setTimeout(() => {
      if (!this.stopped) {
        this.commitmentOverdueStartTime = Date.now();
        this.callbacks.onTimeCommitment();
      }
    }, delay);
  }

  private scheduleCommitmentOverdue(): void {
    if (this.commitTimer) clearTimeout(this.commitTimer);
    this.commitTimer = setTimeout(() => {
      if (!this.stopped) this.callbacks.onTimeCommitment();
    }, this.config.commitmentOverdueInterval);
  }

  private scheduleAbsoluteLimit(): void {
    if (this.absoluteTimer) { clearTimeout(this.absoluteTimer); this.absoluteTimer = null; }
    this.absoluteTimer = setTimeout(() => {
      if (!this.stopped) this.callbacks.onForceIntervention("absolute_limit");
    }, this.config.absoluteTimeLimit);
  }

  private clearAllTimers(): void {
    if (this.bodyTimer) { clearTimeout(this.bodyTimer); this.bodyTimer = null; }
    if (this.commitTimer) { clearTimeout(this.commitTimer); this.commitTimer = null; }
    if (this.absoluteTimer) { clearTimeout(this.absoluteTimer); this.absoluteTimer = null; }
  }
}
