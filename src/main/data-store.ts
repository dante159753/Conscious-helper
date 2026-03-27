import Database from "better-sqlite3";
import type {
  GameConfig,
  GameSession,
  ReminderRecord,
  SessionMode,
  EndReason,
  ReminderType,
  ReminderResponse,
} from "@shared/types";

export interface SessionStats {
  totalSessions: number;
  forcedStops: number;
  voluntaryStops: number;
  gameExits: number;
  totalPlayTimeMs: number;
  avgSessionMs: number;
  commitmentKeptCount: number;
  commitmentTotalCount: number;
  bodyStateDistribution: { good: number; tired: number; very_tired: number };
}

export class DataStore {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    const journalMode = this.db.pragma("journal_mode = WAL", { simple: true });
    if (journalMode !== "wal") {
      console.warn(`DataStore: expected WAL journal mode, got "${journalMode}"`);
    }
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS game_config (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game_name TEXT NOT NULL,
        process_name TEXT NOT NULL,
        exe_path TEXT
      );

      CREATE TABLE IF NOT EXISTS game_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game_name TEXT NOT NULL,
        start_time INTEGER NOT NULL,
        end_time INTEGER,
        mode TEXT NOT NULL CHECK(mode IN ('has_plans', 'no_plans')),
        committed_time INTEGER,
        end_reason TEXT CHECK(end_reason IN ('user_quit', 'forced', 'game_exited'))
      );

      CREATE TABLE IF NOT EXISTS reminders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('body_check', 'time_commitment', 'force_warning')),
        user_response TEXT CHECK(user_response IN ('good', 'tired', 'very_tired', 'go_do_things', 'wait_5min', 'stop_now', 'ignored')),
        response_time_ms INTEGER,
        FOREIGN KEY (session_id) REFERENCES game_sessions(id)
      );

      CREATE INDEX IF NOT EXISTS idx_reminders_session_id ON reminders(session_id);
    `);
  }

  // --- Game Config ---

  addGame(gameName: string, processName: string, exePath: string | null): number {
    const result = this.db
      .prepare("INSERT INTO game_config (game_name, process_name, exe_path) VALUES (?, ?, ?)")
      .run(gameName, processName, exePath);
    return Number(result.lastInsertRowid);
  }

  removeGame(id: number): void {
    this.db.prepare("DELETE FROM game_config WHERE id = ?").run(id);
  }

  getGames(): GameConfig[] {
    return this.db
      .prepare("SELECT id, game_name as gameName, process_name as processName, exe_path as exePath FROM game_config")
      .all() as GameConfig[];
  }

  // --- Sessions ---

  /**
   * Starts a new game session.
   * @param committedTime - Absolute epoch timestamp (ms) of when the user plans to stop.
   *   Must be an absolute future timestamp, NOT a duration.
   *   Pass null if the user has no specific stop time planned.
   */
  startSession(gameName: string, mode: SessionMode, committedTime: number | null): number {
    const result = this.db
      .prepare("INSERT INTO game_sessions (game_name, start_time, mode, committed_time) VALUES (?, ?, ?, ?)")
      .run(gameName, Date.now(), mode, committedTime);
    return Number(result.lastInsertRowid);
  }

  endSession(id: number, endReason: EndReason): void {
    this.db
      .prepare("UPDATE game_sessions SET end_time = ?, end_reason = ? WHERE id = ?")
      .run(Date.now(), endReason, id);
  }

  getSession(id: number): GameSession | undefined {
    return this.db
      .prepare(
        "SELECT id, game_name as gameName, start_time as startTime, end_time as endTime, mode, committed_time as committedTime, end_reason as endReason FROM game_sessions WHERE id = ?"
      )
      .get(id) as GameSession | undefined;
  }

  getSessionsInRange(from: number, to: number): GameSession[] {
    return this.db
      .prepare(
        "SELECT id, game_name as gameName, start_time as startTime, end_time as endTime, mode, committed_time as committedTime, end_reason as endReason FROM game_sessions WHERE start_time >= ? AND start_time <= ? ORDER BY start_time DESC"
      )
      .all(from, to) as GameSession[];
  }

  // --- Reminders ---

  addReminder(sessionId: number, type: ReminderType): number {
    const result = this.db
      .prepare("INSERT INTO reminders (session_id, timestamp, type) VALUES (?, ?, ?)")
      .run(sessionId, Date.now(), type);
    return Number(result.lastInsertRowid);
  }

  updateReminderResponse(id: number, response: ReminderResponse, responseTimeMs: number): void {
    this.db
      .prepare("UPDATE reminders SET user_response = ?, response_time_ms = ? WHERE id = ?")
      .run(response, responseTimeMs, id);
  }

  getRemindersForSession(sessionId: number): ReminderRecord[] {
    return this.db
      .prepare(
        "SELECT id, session_id as sessionId, timestamp, type, user_response as userResponse, response_time_ms as responseTimeMs FROM reminders WHERE session_id = ? ORDER BY timestamp"
      )
      .all(sessionId) as ReminderRecord[];
  }

  // --- Statistics ---

  getStats(from: number, to: number): SessionStats {
    const sessions = this.getSessionsInRange(from, to);
    const completed = sessions.filter((s) => s.endTime !== null);

    let totalPlayTimeMs = 0;
    let forcedStops = 0;
    let voluntaryStops = 0;
    let gameExits = 0;
    let commitmentKeptCount = 0;
    let commitmentTotalCount = 0;

    for (const s of completed) {
      totalPlayTimeMs += s.endTime! - s.startTime;
      if (s.endReason === "forced") forcedStops++;
      else if (s.endReason === "user_quit") voluntaryStops++;
      else if (s.endReason === "game_exited") gameExits++;

      if (s.mode === "has_plans" && s.committedTime !== null) {
        commitmentTotalCount++;
        if (s.endTime! <= s.committedTime) commitmentKeptCount++;
      }
    }

    const allReminders = sessions.flatMap((s) => this.getRemindersForSession(s.id));
    const bodyChecks = allReminders.filter((r) => r.type === "body_check" && r.userResponse);
    const bodyStateDistribution = { good: 0, tired: 0, very_tired: 0 };
    for (const r of bodyChecks) {
      if (r.userResponse === "good") bodyStateDistribution.good++;
      else if (r.userResponse === "tired") bodyStateDistribution.tired++;
      else if (r.userResponse === "very_tired") bodyStateDistribution.very_tired++;
    }

    return {
      totalSessions: sessions.length,
      forcedStops,
      voluntaryStops,
      gameExits,
      totalPlayTimeMs,
      avgSessionMs: completed.length > 0 ? totalPlayTimeMs / completed.length : 0,
      commitmentKeptCount,
      commitmentTotalCount,
      bodyStateDistribution,
    };
  }

  close(): void {
    this.db.close();
  }
}
