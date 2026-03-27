import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ReminderScheduler } from "../src/main/reminder-scheduler";
import { DEFAULT_CONFIG } from "../src/shared/constants";

describe("ReminderScheduler", () => {
  let scheduler: ReminderScheduler;
  let onBodyCheck: ReturnType<typeof vi.fn>;
  let onTimeCommitment: ReturnType<typeof vi.fn>;
  let onForceIntervention: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    onBodyCheck = vi.fn();
    onTimeCommitment = vi.fn();
    onForceIntervention = vi.fn();
    scheduler = new ReminderScheduler(DEFAULT_CONFIG, {
      onBodyCheck,
      onTimeCommitment,
      onForceIntervention,
    });
  });

  afterEach(() => {
    scheduler.stop();
    vi.useRealTimers();
  });

  describe("body awareness line", () => {
    it("fires body check after base interval", () => {
      scheduler.startSession("no_plans", null);
      vi.advanceTimersByTime(20 * 60 * 1000);
      expect(onBodyCheck).toHaveBeenCalledTimes(1);
    });

    it("shortens interval when user reports tired", () => {
      scheduler.startSession("no_plans", null);
      vi.advanceTimersByTime(20 * 60 * 1000);
      expect(onBodyCheck).toHaveBeenCalledTimes(1);
      scheduler.handleBodyResponse("tired");
      vi.advanceTimersByTime(15 * 60 * 1000);
      expect(onBodyCheck).toHaveBeenCalledTimes(2);
    });

    it("shortens interval more when user reports very_tired", () => {
      scheduler.startSession("no_plans", null);
      vi.advanceTimersByTime(20 * 60 * 1000);
      scheduler.handleBodyResponse("very_tired");
      vi.advanceTimersByTime(10 * 60 * 1000);
      expect(onBodyCheck).toHaveBeenCalledTimes(2);
    });

    it("resets to base interval when user reports good", () => {
      scheduler.startSession("no_plans", null);
      vi.advanceTimersByTime(20 * 60 * 1000);
      scheduler.handleBodyResponse("tired"); // now 15min
      vi.advanceTimersByTime(15 * 60 * 1000);
      scheduler.handleBodyResponse("good"); // back to 20min
      vi.advanceTimersByTime(15 * 60 * 1000); // not enough
      expect(onBodyCheck).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(5 * 60 * 1000); // now 20min total
      expect(onBodyCheck).toHaveBeenCalledTimes(3);
    });

    it("triggers force intervention after 3 consecutive very_tired", () => {
      scheduler.startSession("no_plans", null);
      vi.advanceTimersByTime(20 * 60 * 1000);
      scheduler.handleBodyResponse("very_tired");
      vi.advanceTimersByTime(10 * 60 * 1000);
      scheduler.handleBodyResponse("very_tired");
      vi.advanceTimersByTime(10 * 60 * 1000);
      scheduler.handleBodyResponse("very_tired");
      expect(onForceIntervention).toHaveBeenCalledTimes(1);
      expect(onForceIntervention).toHaveBeenCalledWith("consecutive_very_tired");
    });

    it("triggers force intervention after 3 consecutive ignores", () => {
      scheduler.startSession("no_plans", null);
      vi.advanceTimersByTime(20 * 60 * 1000);
      scheduler.handleBodyResponse("ignored");
      vi.advanceTimersByTime(20 * 60 * 1000);
      scheduler.handleBodyResponse("ignored");
      vi.advanceTimersByTime(20 * 60 * 1000);
      scheduler.handleBodyResponse("ignored");
      expect(onForceIntervention).toHaveBeenCalledTimes(1);
      expect(onForceIntervention).toHaveBeenCalledWith("consecutive_ignored");
    });

    it("resets very_tired count when user reports good or tired", () => {
      scheduler.startSession("no_plans", null);
      vi.advanceTimersByTime(20 * 60 * 1000);
      scheduler.handleBodyResponse("very_tired"); // count=1
      vi.advanceTimersByTime(10 * 60 * 1000);
      scheduler.handleBodyResponse("good"); // count reset to 0
      vi.advanceTimersByTime(20 * 60 * 1000);
      scheduler.handleBodyResponse("very_tired"); // count=1
      vi.advanceTimersByTime(10 * 60 * 1000);
      scheduler.handleBodyResponse("very_tired"); // count=2
      expect(onForceIntervention).not.toHaveBeenCalled();
    });
  });

  describe("time commitment line", () => {
    it("fires time commitment reminder at committed time", () => {
      const now = Date.now();
      const committedTime = now + 30 * 60 * 1000;
      scheduler.startSession("has_plans", committedTime);
      vi.advanceTimersByTime(30 * 60 * 1000);
      expect(onTimeCommitment).toHaveBeenCalledTimes(1);
    });

    it("fires again every 5 minutes after overdue", () => {
      const now = Date.now();
      const committedTime = now + 10 * 60 * 1000;
      scheduler.startSession("has_plans", committedTime);
      vi.advanceTimersByTime(10 * 60 * 1000);
      expect(onTimeCommitment).toHaveBeenCalledTimes(1);
      scheduler.handleTimeCommitmentResponse("wait_5min");
      vi.advanceTimersByTime(5 * 60 * 1000);
      expect(onTimeCommitment).toHaveBeenCalledTimes(2);
    });

    it("triggers force after 15 minutes overdue", () => {
      const now = Date.now();
      const committedTime = now + 10 * 60 * 1000;
      scheduler.startSession("has_plans", committedTime);
      vi.advanceTimersByTime(10 * 60 * 1000);
      scheduler.handleTimeCommitmentResponse("wait_5min");
      vi.advanceTimersByTime(5 * 60 * 1000); // +5min overdue
      scheduler.handleTimeCommitmentResponse("wait_5min");
      vi.advanceTimersByTime(5 * 60 * 1000); // +10min overdue
      scheduler.handleTimeCommitmentResponse("wait_5min");
      vi.advanceTimersByTime(5 * 60 * 1000); // +15min overdue → force
      expect(onForceIntervention).toHaveBeenCalledWith("commitment_overdue");
    });

    it("stops when user chooses go_do_things", () => {
      const now = Date.now();
      const committedTime = now + 10 * 60 * 1000;
      scheduler.startSession("has_plans", committedTime);
      vi.advanceTimersByTime(10 * 60 * 1000);
      scheduler.handleTimeCommitmentResponse("go_do_things");
      vi.advanceTimersByTime(5 * 60 * 1000);
      expect(onTimeCommitment).toHaveBeenCalledTimes(1); // no more
    });
  });

  describe("absolute time limit", () => {
    it("triggers force intervention at absolute limit", () => {
      scheduler.startSession("no_plans", null);
      vi.advanceTimersByTime(4 * 60 * 60 * 1000); // 4 hours
      expect(onForceIntervention).toHaveBeenCalledWith("absolute_limit");
    });
  });

  describe("session lifecycle", () => {
    it("stops all timers when session ends", () => {
      scheduler.startSession("no_plans", null);
      scheduler.stop();
      vi.advanceTimersByTime(20 * 60 * 1000);
      expect(onBodyCheck).not.toHaveBeenCalled();
    });

    it("go_do_things clears a pending wait_5min re-schedule timer", () => {
      const now = Date.now();
      const committedTime = now + 10 * 60 * 1000;
      scheduler.startSession("has_plans", committedTime);

      vi.advanceTimersByTime(10 * 60 * 1000); // commitment fires
      scheduler.handleTimeCommitmentResponse("wait_5min"); // schedules +5min
      scheduler.handleTimeCommitmentResponse("go_do_things"); // should cancel that timer

      vi.advanceTimersByTime(5 * 60 * 1000);
      expect(onTimeCommitment).toHaveBeenCalledTimes(1); // no extra fires
    });

    it("calling handleBodyResponse before startSession is a no-op", () => {
      scheduler.handleBodyResponse("good");
      vi.advanceTimersByTime(20 * 60 * 1000);
      expect(onBodyCheck).not.toHaveBeenCalled();
    });

    it("calling stop then handleBodyResponse does not create timers", () => {
      scheduler.startSession("no_plans", null);
      scheduler.stop();
      scheduler.handleBodyResponse("good");
      vi.advanceTimersByTime(20 * 60 * 1000);
      expect(onBodyCheck).not.toHaveBeenCalled();
    });
  });
});
