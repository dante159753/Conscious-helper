import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { DataStore } from "../src/main/data-store";
import fs from "fs";
import path from "path";

const TEST_DB = path.join(__dirname, "test.db");

describe("DataStore", () => {
  let store: DataStore;

  beforeEach(() => {
    store = new DataStore(TEST_DB);
  });

  afterEach(() => {
    store.close();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = TEST_DB + suffix;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  describe("game_config", () => {
    it("adds and retrieves a game", () => {
      store.addGame("Elden Ring", "eldenring.exe", "C:\\Games\\eldenring.exe");
      const games = store.getGames();
      expect(games).toHaveLength(1);
      expect(games[0].gameName).toBe("Elden Ring");
      expect(games[0].processName).toBe("eldenring.exe");
    });

    it("removes a game by id", () => {
      store.addGame("Game A", "a.exe", null);
      store.addGame("Game B", "b.exe", null);
      const games = store.getGames();
      store.removeGame(games[0].id);
      expect(store.getGames()).toHaveLength(1);
      expect(store.getGames()[0].gameName).toBe("Game B");
    });
  });

  describe("game_sessions", () => {
    it("starts and ends a session", () => {
      const id = store.startSession("Elden Ring", "has_plans", Date.now() + 3600000);
      expect(id).toBeGreaterThan(0);

      store.endSession(id, "user_quit");
      const session = store.getSession(id);
      expect(session.endReason).toBe("user_quit");
      expect(session.endTime).not.toBeNull();
    });

    it("retrieves sessions by date range", () => {
      const now = Date.now();
      store.startSession("Game A", "no_plans", null);
      store.startSession("Game B", "has_plans", now + 7200000);
      const sessions = store.getSessionsInRange(now - 1000, now + 1000);
      expect(sessions).toHaveLength(2);
    });
  });

  describe("reminders", () => {
    it("records a reminder and retrieves by session", () => {
      const sessionId = store.startSession("Game", "no_plans", null);
      const reminderId = store.addReminder(sessionId, "body_check");
      store.updateReminderResponse(reminderId, "good", 1500);

      const reminders = store.getRemindersForSession(sessionId);
      expect(reminders).toHaveLength(1);
      expect(reminders[0].userResponse).toBe("good");
      expect(reminders[0].responseTimeMs).toBe(1500);
    });
  });

  describe("statistics", () => {
    it("computes basic stats for a date range", () => {
      const now = Date.now();
      const s1 = store.startSession("Game", "no_plans", null);
      store.endSession(s1, "user_quit");
      const s2 = store.startSession("Game", "has_plans", now + 3600000);
      store.endSession(s2, "forced");

      const stats = store.getStats(now - 10000, now + 10000);
      expect(stats.totalSessions).toBe(2);
      expect(stats.forcedStops).toBe(1);
      expect(stats.voluntaryStops).toBe(1);
    });
  });
});
