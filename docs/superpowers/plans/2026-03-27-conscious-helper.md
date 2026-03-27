# Conscious Helper Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Windows tray app that monitors gaming sessions, prompts body-state check-ins, manages time commitments, and enforces breaks through escalating interventions.

**Architecture:** Electron main process runs four modules (ProcessMonitor, ReminderScheduler, ReminderExecutor, DataStore). Renderer windows are created on demand for overlays, dialogs, settings, and dashboard. All config stored in SQLite alongside session/reminder data.

**Tech Stack:** Electron 33 + TypeScript, Vite (via electron-forge), better-sqlite3, Chart.js, vitest

---

## File Structure

```
src/
  main/
    index.ts              - App lifecycle, ties all modules together
    tray.ts               - System tray icon + context menu
    process-monitor.ts    - Scans running processes, matches game list
    reminder-scheduler.ts - State machine: body-awareness + time-commitment lines
    reminder-executor.ts  - Creates overlay windows, plays audio, kills processes
    data-store.ts         - SQLite schema + CRUD for sessions, reminders, config
    config-store.ts       - Read/write user settings with defaults
    lnk-parser.ts         - Extract exe path from .lnk shortcuts
    ipc-handlers.ts       - Register all IPC handlers
  preload/
    preload.ts            - contextBridge exposing IPC to renderers
  renderer/
    overlay/
      index.html          - Overlay window entry
      overlay.ts          - Overlay logic (body check, time commitment, force warn)
      overlay.css          - Full-screen semi-transparent styles
    start-dialog/
      index.html          - Start dialog entry
      start-dialog.ts     - Mode selection + time input
      start-dialog.css
    settings/
      index.html          - Settings entry
      settings.ts         - Game list management, config editing
      settings.css
    dashboard/
      index.html          - Dashboard entry
      dashboard.ts        - Chart.js visualizations
      dashboard.css
  shared/
    types.ts              - Shared type definitions
    constants.ts          - Default config values
assets/
  sounds/                 - Singing bowl, wind chime audio files (mp3)
  icon.png                - Tray icon
tests/
  data-store.test.ts
  config-store.test.ts
  process-monitor.test.ts
  reminder-scheduler.test.ts
```

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `forge.config.ts`
- Create: `vite.main.config.ts`
- Create: `vite.preload.config.ts`
- Create: `vite.renderer.config.ts`
- Create: `src/main/index.ts`
- Create: `src/preload/preload.ts`
- Create: `src/renderer/overlay/index.html`
- Create: `src/shared/types.ts`
- Create: `src/shared/constants.ts`

- [ ] **Step 1: Initialize package.json with dependencies**

```json
{
  "name": "conscious-helper",
  "version": "0.1.0",
  "description": "Gaming awareness helper - stay mindful while gaming",
  "main": ".vite/build/main.js",
  "scripts": {
    "start": "electron-forge start",
    "package": "electron-forge package",
    "make": "electron-forge make",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "devDependencies": {
    "@electron-forge/cli": "^7.6.0",
    "@electron-forge/maker-squirrel": "^7.6.0",
    "@electron-forge/maker-zip": "^7.6.0",
    "@electron-forge/plugin-vite": "^7.6.0",
    "@types/better-sqlite3": "^7.6.12",
    "electron": "^33.0.0",
    "typescript": "^5.7.0",
    "vite": "^6.0.0",
    "vitest": "^3.0.0"
  },
  "dependencies": {
    "better-sqlite3": "^11.7.0",
    "chart.js": "^4.4.0",
    "electron-squirrel-startup": "^1.0.1"
  }
}
```

- [ ] **Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "./dist",
    "rootDir": "./src",
    "resolveJsonModule": true,
    "paths": {
      "@shared/*": ["./src/shared/*"]
    }
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "tests"]
}
```

- [ ] **Step 3: Create forge.config.ts**

```typescript
import type { ForgeConfig } from "@electron-forge/shared-types";
import { MakerSquirrel } from "@electron-forge/maker-squirrel";
import { MakerZIP } from "@electron-forge/maker-zip";
import { VitePlugin } from "@electron-forge/plugin-vite";

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    extraResource: ["assets"],
  },
  makers: [new MakerSquirrel({}), new MakerZIP({})],
  plugins: [
    new VitePlugin({
      build: [
        { entry: "src/main/index.ts", config: "vite.main.config.ts" },
        { entry: "src/preload/preload.ts", config: "vite.preload.config.ts" },
      ],
      renderer: [
        {
          name: "main_window",
          config: "vite.renderer.config.ts",
        },
      ],
    }),
  ],
};

export default config;
```

- [ ] **Step 4: Create Vite configs**

`vite.main.config.ts`:
```typescript
import { defineConfig } from "vite";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "src/shared"),
    },
  },
  build: {
    rollupOptions: {
      external: ["better-sqlite3"],
    },
  },
});
```

`vite.preload.config.ts`:
```typescript
import { defineConfig } from "vite";

export default defineConfig({});
```

`vite.renderer.config.ts`:
```typescript
import { defineConfig } from "vite";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "src/shared"),
    },
  },
});
```

- [ ] **Step 5: Create shared types**

`src/shared/types.ts`:
```typescript
export type SessionMode = "has_plans" | "no_plans";
export type EndReason = "user_quit" | "forced" | "game_exited";
export type BodyState = "good" | "tired" | "very_tired";
export type ReminderType = "body_check" | "time_commitment" | "force_warning";
export type ReminderResponse =
  | "good"
  | "tired"
  | "very_tired"
  | "go_do_things"
  | "wait_5min"
  | "stop_now"
  | "ignored";

export interface GameConfig {
  id: number;
  gameName: string;
  processName: string;
  exePath: string | null;
}

export interface GameSession {
  id: number;
  gameName: string;
  startTime: number;
  endTime: number | null;
  mode: SessionMode;
  committedTime: number | null;
  endReason: EndReason | null;
}

export interface ReminderRecord {
  id: number;
  sessionId: number;
  timestamp: number;
  type: ReminderType;
  userResponse: ReminderResponse | null;
  responseTimeMs: number | null;
}

export interface AppConfig {
  bodyCheckBaseInterval: number;
  bodyCheckTiredInterval: number;
  bodyCheckVeryTiredInterval: number;
  consecutiveVeryTiredThreshold: number;
  consecutiveIgnoreThreshold: number;
  absoluteTimeLimit: number;
  commitmentOverdueInterval: number;
  commitmentForceAfter: number;
  forceCountdown: number;
  soundEffect: string;
  autoStart: boolean;
}

export interface SchedulerState {
  sessionId: number;
  mode: SessionMode;
  committedTime: number | null;
  startTime: number;
  currentBodyInterval: number;
  consecutiveVeryTired: number;
  consecutiveIgnored: number;
  commitmentOverdueCount: number;
}

export interface OverlayParams {
  type: ReminderType;
  sessionStartTime: number;
  committedTime?: number;
  soundEffect: string;
}

export interface StartDialogResult {
  mode: SessionMode;
  committedTime: number | null;
}

// IPC channel names
export const IPC = {
  OVERLAY_RESPONSE: "overlay:response",
  OVERLAY_PARAMS: "overlay:params",
  START_DIALOG_RESULT: "start-dialog:result",
  START_DIALOG_CANCEL: "start-dialog:cancel",
  GET_GAMES: "config:get-games",
  ADD_GAME: "config:add-game",
  REMOVE_GAME: "config:remove-game",
  GET_CONFIG: "config:get",
  SET_CONFIG: "config:set",
  GET_SESSIONS: "data:get-sessions",
  GET_REMINDERS: "data:get-reminders",
  GET_STATS: "data:get-stats",
  GET_RUNNING_PROCESSES: "process:get-running",
  PARSE_LNK: "lnk:parse",
  PARSE_EXE: "exe:parse",
} as const;
```

- [ ] **Step 6: Create shared constants**

`src/shared/constants.ts`:
```typescript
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
export const OVERLAY_SOUND_LOOP_INTERVAL = 30 * 1000; // not used — audio loops natively
```

- [ ] **Step 7: Create minimal main entry**

`src/main/index.ts`:
```typescript
import { app, BrowserWindow } from "electron";

if (require("electron-squirrel-startup")) app.quit();

app.whenReady().then(() => {
  // Placeholder — will be replaced by full integration in Task 8
  console.log("Conscious Helper started");
});

app.on("window-all-closed", () => {
  // Don't quit on window close — we live in the tray
});
```

- [ ] **Step 8: Create preload script**

`src/preload/preload.ts`:
```typescript
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  send: (channel: string, ...args: unknown[]) => ipcRenderer.send(channel, ...args),
  invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
  on: (channel: string, callback: (...args: unknown[]) => void) => {
    const sub = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args);
    ipcRenderer.on(channel, sub);
    return () => ipcRenderer.removeListener(channel, sub);
  },
});
```

- [ ] **Step 9: Create placeholder overlay HTML**

`src/renderer/overlay/index.html`:
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Conscious Helper</title>
</head>
<body>
  <div id="root">Loading...</div>
  <script type="module" src="./overlay.ts"></script>
</body>
</html>
```

Create placeholder `src/renderer/overlay/overlay.ts`:
```typescript
console.log("overlay renderer loaded");
```

Create placeholder `src/renderer/overlay/overlay.css`:
```css
/* placeholder */
```

- [ ] **Step 10: Install dependencies and verify build**

Run:
```bash
npm install
npx electron-forge start
```
Expected: App starts, prints "Conscious Helper started" to console, no window appears. Close with Ctrl+C.

- [ ] **Step 11: Create vitest config and verify test runner**

Create `vitest.config.ts`:
```typescript
import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "src/shared"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
```

Create `tests/smoke.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG } from "../src/shared/constants";

describe("smoke test", () => {
  it("loads default config", () => {
    expect(DEFAULT_CONFIG.bodyCheckBaseInterval).toBe(20 * 60 * 1000);
  });
});
```

Run: `npm test`
Expected: 1 test passes.

- [ ] **Step 12: Commit**

```bash
git add -A
git commit -m "feat: scaffold Electron + Vite + TypeScript project"
```

---

### Task 2: DataStore (SQLite)

**Files:**
- Create: `src/main/data-store.ts`
- Create: `tests/data-store.test.ts`

- [ ] **Step 1: Write failing tests for DataStore**

`tests/data-store.test.ts`:
```typescript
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
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot import DataStore.

- [ ] **Step 3: Implement DataStore**

`src/main/data-store.ts`:
```typescript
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
    this.db.pragma("journal_mode = WAL");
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
    return this.db.prepare("SELECT id, game_name as gameName, process_name as processName, exe_path as exePath FROM game_config").all() as GameConfig[];
  }

  // --- Sessions ---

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

  getSession(id: number): GameSession {
    return this.db
      .prepare("SELECT id, game_name as gameName, start_time as startTime, end_time as endTime, mode, committed_time as committedTime, end_reason as endReason FROM game_sessions WHERE id = ?")
      .get(id) as GameSession;
  }

  getSessionsInRange(from: number, to: number): GameSession[] {
    return this.db
      .prepare("SELECT id, game_name as gameName, start_time as startTime, end_time as endTime, mode, committed_time as committedTime, end_reason as endReason FROM game_sessions WHERE start_time >= ? AND start_time <= ? ORDER BY start_time DESC")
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
      .prepare("SELECT id, session_id as sessionId, timestamp, type, user_response as userResponse, response_time_ms as responseTimeMs FROM reminders WHERE session_id = ? ORDER BY timestamp")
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
      totalPlayTimeMs += (s.endTime! - s.startTime);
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: All DataStore tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/main/data-store.ts tests/data-store.test.ts
git commit -m "feat: add DataStore with SQLite schema and CRUD"
```

---

### Task 3: ConfigStore

**Files:**
- Create: `src/main/config-store.ts`
- Create: `tests/config-store.test.ts`

- [ ] **Step 1: Write failing tests for ConfigStore**

`tests/config-store.test.ts`:
```typescript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ConfigStore } from "../src/main/config-store";
import fs from "fs";
import path from "path";

const TEST_CONFIG = path.join(__dirname, "test-config.json");

describe("ConfigStore", () => {
  let config: ConfigStore;

  beforeEach(() => {
    config = new ConfigStore(TEST_CONFIG);
  });

  afterEach(() => {
    if (fs.existsSync(TEST_CONFIG)) fs.unlinkSync(TEST_CONFIG);
  });

  it("returns default values when no config file exists", () => {
    expect(config.get("bodyCheckBaseInterval")).toBe(20 * 60 * 1000);
    expect(config.get("soundEffect")).toBe("singing-bowl");
  });

  it("persists a changed value", () => {
    config.set("bodyCheckBaseInterval", 10 * 60 * 1000);
    expect(config.get("bodyCheckBaseInterval")).toBe(10 * 60 * 1000);

    // Re-read from disk
    const config2 = new ConfigStore(TEST_CONFIG);
    expect(config2.get("bodyCheckBaseInterval")).toBe(10 * 60 * 1000);
  });

  it("returns all config as object", () => {
    const all = config.getAll();
    expect(all.autoStart).toBe(true);
    expect(all.forceCountdown).toBe(60 * 1000);
  });

  it("merges partial updates", () => {
    config.set("soundEffect", "wind-chime");
    const all = config.getAll();
    expect(all.soundEffect).toBe("wind-chime");
    expect(all.bodyCheckBaseInterval).toBe(20 * 60 * 1000); // unchanged
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot import ConfigStore.

- [ ] **Step 3: Implement ConfigStore**

`src/main/config-store.ts`:
```typescript
import fs from "fs";
import type { AppConfig } from "@shared/types";
import { DEFAULT_CONFIG } from "@shared/constants";

export class ConfigStore {
  private configPath: string;
  private data: AppConfig;

  constructor(configPath: string) {
    this.configPath = configPath;
    this.data = { ...DEFAULT_CONFIG };
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = JSON.parse(fs.readFileSync(this.configPath, "utf-8"));
        this.data = { ...DEFAULT_CONFIG, ...raw };
      }
    } catch {
      this.data = { ...DEFAULT_CONFIG };
    }
  }

  private save(): void {
    const dir = require("path").dirname(this.configPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(this.configPath, JSON.stringify(this.data, null, 2), "utf-8");
  }

  get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    return this.data[key];
  }

  set<K extends keyof AppConfig>(key: K, value: AppConfig[K]): void {
    this.data[key] = value;
    this.save();
  }

  getAll(): AppConfig {
    return { ...this.data };
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: All ConfigStore tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/main/config-store.ts tests/config-store.test.ts
git commit -m "feat: add ConfigStore with JSON persistence and defaults"
```

---

### Task 4: ProcessMonitor

**Files:**
- Create: `src/main/process-monitor.ts`
- Create: `tests/process-monitor.test.ts`

- [ ] **Step 1: Write failing tests for ProcessMonitor**

`tests/process-monitor.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ProcessMonitor } from "../src/main/process-monitor";

describe("ProcessMonitor", () => {
  let monitor: ProcessMonitor;
  let onGameStarted: ReturnType<typeof vi.fn>;
  let onGameStopped: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    onGameStarted = vi.fn();
    onGameStopped = vi.fn();
    monitor = new ProcessMonitor({
      onGameStarted,
      onGameStopped,
    });
  });

  describe("matchProcesses", () => {
    it("detects a new game starting", () => {
      const watchList = [
        { processName: "game.exe", gameName: "My Game" },
      ];
      monitor.setWatchList(watchList);

      // Simulate a scan result containing the game
      monitor.handleScanResult(["explorer.exe", "game.exe", "chrome.exe"]);

      expect(onGameStarted).toHaveBeenCalledWith({
        processName: "game.exe",
        gameName: "My Game",
      });
    });

    it("detects a game stopping", () => {
      const watchList = [
        { processName: "game.exe", gameName: "My Game" },
      ];
      monitor.setWatchList(watchList);

      // Game starts
      monitor.handleScanResult(["game.exe"]);
      onGameStarted.mockClear();

      // Game stops
      monitor.handleScanResult(["explorer.exe"]);

      expect(onGameStopped).toHaveBeenCalledWith({
        processName: "game.exe",
        gameName: "My Game",
      });
    });

    it("does not re-fire for an already-running game", () => {
      const watchList = [
        { processName: "game.exe", gameName: "My Game" },
      ];
      monitor.setWatchList(watchList);

      monitor.handleScanResult(["game.exe"]);
      monitor.handleScanResult(["game.exe"]);

      expect(onGameStarted).toHaveBeenCalledTimes(1);
    });

    it("matches process name case-insensitively", () => {
      const watchList = [
        { processName: "Game.exe", gameName: "My Game" },
      ];
      monitor.setWatchList(watchList);

      monitor.handleScanResult(["game.exe"]);

      expect(onGameStarted).toHaveBeenCalledTimes(1);
    });
  });

  describe("getRunningProcesses", () => {
    it("returns a list of process names", async () => {
      const processes = await ProcessMonitor.getRunningProcesses();
      // On any Windows machine, explorer.exe should be running
      expect(processes.length).toBeGreaterThan(0);
      const names = processes.map((p) => p.toLowerCase());
      expect(names).toContain("explorer.exe");
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot import ProcessMonitor.

- [ ] **Step 3: Implement ProcessMonitor**

`src/main/process-monitor.ts`:
```typescript
import { exec } from "child_process";

export interface WatchEntry {
  processName: string;
  gameName: string;
}

interface ProcessMonitorCallbacks {
  onGameStarted: (entry: WatchEntry) => void;
  onGameStopped: (entry: WatchEntry) => void;
}

export class ProcessMonitor {
  private watchList: WatchEntry[] = [];
  private activeGames = new Set<string>(); // lowercase process names currently running
  private callbacks: ProcessMonitorCallbacks;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(callbacks: ProcessMonitorCallbacks) {
    this.callbacks = callbacks;
  }

  setWatchList(list: WatchEntry[]): void {
    this.watchList = list;
  }

  handleScanResult(runningProcesses: string[]): void {
    const runningLower = new Set(runningProcesses.map((p) => p.toLowerCase()));

    for (const entry of this.watchList) {
      const key = entry.processName.toLowerCase();
      const isRunning = runningLower.has(key);
      const wasActive = this.activeGames.has(key);

      if (isRunning && !wasActive) {
        this.activeGames.add(key);
        this.callbacks.onGameStarted(entry);
      } else if (!isRunning && wasActive) {
        this.activeGames.delete(key);
        this.callbacks.onGameStopped(entry);
      }
    }
  }

  async scan(): Promise<void> {
    const processes = await ProcessMonitor.getRunningProcesses();
    this.handleScanResult(processes);
  }

  start(intervalMs: number): void {
    this.stop();
    this.scan(); // initial scan
    this.timer = setInterval(() => this.scan(), intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  isGameActive(processName: string): boolean {
    return this.activeGames.has(processName.toLowerCase());
  }

  static getRunningProcesses(): Promise<string[]> {
    return new Promise((resolve, reject) => {
      exec('tasklist /FO CSV /NH', { encoding: "utf-8" }, (err, stdout) => {
        if (err) return reject(err);
        const names = stdout
          .split("\n")
          .map((line) => {
            const match = line.match(/^"([^"]+)"/);
            return match ? match[1] : null;
          })
          .filter((name): name is string => name !== null);
        resolve([...new Set(names)]);
      });
    });
  }

  killProcess(processName: string): Promise<void> {
    return new Promise((resolve, reject) => {
      exec(`taskkill /F /IM "${processName}"`, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: All ProcessMonitor tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/main/process-monitor.ts tests/process-monitor.test.ts
git commit -m "feat: add ProcessMonitor with process scanning and matching"
```

---

### Task 5: ReminderScheduler

**Files:**
- Create: `src/main/reminder-scheduler.ts`
- Create: `tests/reminder-scheduler.test.ts`

This is the core state machine. It emits events; it does NOT create windows directly.

- [ ] **Step 1: Write failing tests for ReminderScheduler**

`tests/reminder-scheduler.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ReminderScheduler } from "../src/main/reminder-scheduler";
import { DEFAULT_CONFIG } from "../src/shared/constants";
import type { ReminderResponse } from "../src/shared/types";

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

      // First very_tired
      vi.advanceTimersByTime(20 * 60 * 1000);
      scheduler.handleBodyResponse("very_tired");

      // Second very_tired
      vi.advanceTimersByTime(10 * 60 * 1000);
      scheduler.handleBodyResponse("very_tired");

      // Third very_tired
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
      const committedTime = now + 30 * 60 * 1000; // 30 min from now
      scheduler.startSession("has_plans", committedTime);

      vi.advanceTimersByTime(30 * 60 * 1000);
      expect(onTimeCommitment).toHaveBeenCalledTimes(1);
    });

    it("fires again every 5 minutes after overdue", () => {
      const now = Date.now();
      const committedTime = now + 10 * 60 * 1000;
      scheduler.startSession("has_plans", committedTime);

      vi.advanceTimersByTime(10 * 60 * 1000); // at committed time
      expect(onTimeCommitment).toHaveBeenCalledTimes(1);

      scheduler.handleTimeCommitmentResponse("wait_5min");

      vi.advanceTimersByTime(5 * 60 * 1000);
      expect(onTimeCommitment).toHaveBeenCalledTimes(2);
    });

    it("triggers force after 15 minutes overdue", () => {
      const now = Date.now();
      const committedTime = now + 10 * 60 * 1000;
      scheduler.startSession("has_plans", committedTime);

      vi.advanceTimersByTime(10 * 60 * 1000); // at committed time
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
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot import ReminderScheduler.

- [ ] **Step 3: Implement ReminderScheduler**

`src/main/reminder-scheduler.ts`:
```typescript
import type { AppConfig, SessionMode, ReminderResponse } from "@shared/types";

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

  constructor(config: AppConfig, callbacks: SchedulerCallbacks) {
    this.config = config;
    this.callbacks = callbacks;
    this.currentBodyInterval = config.bodyCheckBaseInterval;
  }

  startSession(mode: SessionMode, committedTime: number | null): void {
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
    this.clearAllTimers();
  }

  handleBodyResponse(response: "good" | "tired" | "very_tired" | "ignored"): void {
    if (this.stopped) return;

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
    if (this.stopped) return;

    if (response === "go_do_things") {
      // User is leaving — don't schedule more commitment reminders
      // Body check timers also stop (session will end from caller)
      return;
    }

    // wait_5min — check if we've exceeded the force-after limit
    if (this.commitmentOverdueStartTime === null) {
      this.commitmentOverdueStartTime = Date.now();
    }

    const overdueMs = Date.now() - this.commitmentOverdueStartTime;
    if (overdueMs + this.config.commitmentOverdueInterval >= this.config.commitmentForceAfter) {
      // Next reminder would put us past the force limit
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
    const delay = this.committedTime! - Date.now();
    if (delay <= 0) {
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: All ReminderScheduler tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/main/reminder-scheduler.ts tests/reminder-scheduler.test.ts
git commit -m "feat: add ReminderScheduler state machine with dual-line logic"
```

---

### Task 6: LNK Parser

**Files:**
- Create: `src/main/lnk-parser.ts`

- [ ] **Step 1: Implement LNK parser**

`src/main/lnk-parser.ts`:
```typescript
import { exec } from "child_process";
import path from "path";

export interface ParsedGameInfo {
  gameName: string;
  processName: string;
  exePath: string;
}

export function parseLnk(lnkPath: string): Promise<ParsedGameInfo> {
  return new Promise((resolve, reject) => {
    const psCmd = `powershell -NoProfile -Command "(New-Object -ComObject WScript.Shell).CreateShortcut('${lnkPath.replace(/'/g, "''")}').TargetPath"`;
    exec(psCmd, { encoding: "utf-8" }, (err, stdout) => {
      if (err) return reject(err);
      const exePath = stdout.trim();
      if (!exePath) return reject(new Error("Could not read shortcut target"));
      resolve(parseExePath(exePath));
    });
  });
}

export function parseExePath(exePath: string): ParsedGameInfo {
  const processName = path.basename(exePath);
  const gameName = path.basename(exePath, path.extname(exePath));
  return { gameName, processName, exePath };
}
```

- [ ] **Step 2: Commit**

```bash
git add src/main/lnk-parser.ts
git commit -m "feat: add LNK shortcut and EXE path parser"
```

---

### Task 7: Preload & IPC Handlers

**Files:**
- Modify: `src/preload/preload.ts`
- Create: `src/main/ipc-handlers.ts`

- [ ] **Step 1: Update preload with typed API**

`src/preload/preload.ts`:
```typescript
import { contextBridge, ipcRenderer } from "electron";
import { IPC } from "../shared/types";

contextBridge.exposeInMainWorld("electronAPI", {
  // Overlay
  sendOverlayResponse: (response: string) =>
    ipcRenderer.send(IPC.OVERLAY_RESPONSE, response),
  onOverlayParams: (callback: (params: unknown) => void) => {
    ipcRenderer.on(IPC.OVERLAY_PARAMS, (_e, params) => callback(params));
  },

  // Start dialog
  sendStartDialogResult: (result: unknown) =>
    ipcRenderer.send(IPC.START_DIALOG_RESULT, result),
  sendStartDialogCancel: () =>
    ipcRenderer.send(IPC.START_DIALOG_CANCEL),

  // Config
  getGames: () => ipcRenderer.invoke(IPC.GET_GAMES),
  addGame: (name: string, process: string, exePath: string | null) =>
    ipcRenderer.invoke(IPC.ADD_GAME, name, process, exePath),
  removeGame: (id: number) => ipcRenderer.invoke(IPC.REMOVE_GAME, id),
  getConfig: () => ipcRenderer.invoke(IPC.GET_CONFIG),
  setConfig: (key: string, value: unknown) =>
    ipcRenderer.invoke(IPC.SET_CONFIG, key, value),

  // Data
  getSessions: (from: number, to: number) =>
    ipcRenderer.invoke(IPC.GET_SESSIONS, from, to),
  getReminders: (sessionId: number) =>
    ipcRenderer.invoke(IPC.GET_REMINDERS, sessionId),
  getStats: (from: number, to: number) =>
    ipcRenderer.invoke(IPC.GET_STATS, from, to),

  // Process
  getRunningProcesses: () => ipcRenderer.invoke(IPC.GET_RUNNING_PROCESSES),
  parseLnk: (path: string) => ipcRenderer.invoke(IPC.PARSE_LNK, path),
  parseExe: (path: string) => ipcRenderer.invoke(IPC.PARSE_EXE, path),
});
```

- [ ] **Step 2: Create IPC handlers**

`src/main/ipc-handlers.ts`:
```typescript
import { ipcMain } from "electron";
import { IPC } from "@shared/types";
import type { DataStore } from "./data-store";
import type { ConfigStore } from "./config-store";
import { ProcessMonitor } from "./process-monitor";
import { parseLnk, parseExePath } from "./lnk-parser";

export function registerIpcHandlers(dataStore: DataStore, configStore: ConfigStore): void {
  // Game config
  ipcMain.handle(IPC.GET_GAMES, () => dataStore.getGames());
  ipcMain.handle(IPC.ADD_GAME, (_e, name: string, process: string, exePath: string | null) =>
    dataStore.addGame(name, process, exePath)
  );
  ipcMain.handle(IPC.REMOVE_GAME, (_e, id: number) => dataStore.removeGame(id));

  // App config
  ipcMain.handle(IPC.GET_CONFIG, () => configStore.getAll());
  ipcMain.handle(IPC.SET_CONFIG, (_e, key: string, value: unknown) =>
    configStore.set(key as any, value as any)
  );

  // Data
  ipcMain.handle(IPC.GET_SESSIONS, (_e, from: number, to: number) =>
    dataStore.getSessionsInRange(from, to)
  );
  ipcMain.handle(IPC.GET_REMINDERS, (_e, sessionId: number) =>
    dataStore.getRemindersForSession(sessionId)
  );
  ipcMain.handle(IPC.GET_STATS, (_e, from: number, to: number) =>
    dataStore.getStats(from, to)
  );

  // Process
  ipcMain.handle(IPC.GET_RUNNING_PROCESSES, () =>
    ProcessMonitor.getRunningProcesses()
  );
  ipcMain.handle(IPC.PARSE_LNK, (_e, path: string) => parseLnk(path));
  ipcMain.handle(IPC.PARSE_EXE, (_e, path: string) => parseExePath(path));
}
```

- [ ] **Step 3: Commit**

```bash
git add src/preload/preload.ts src/main/ipc-handlers.ts
git commit -m "feat: add IPC handlers and typed preload bridge"
```

---

### Task 8: Overlay Window (Renderer + Executor)

**Files:**
- Create: `src/renderer/overlay/overlay.ts`
- Create: `src/renderer/overlay/overlay.css`
- Modify: `src/renderer/overlay/index.html`
- Create: `src/main/reminder-executor.ts`

- [ ] **Step 1: Create overlay HTML**

`src/renderer/overlay/index.html`:
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Conscious Helper</title>
  <link rel="stylesheet" href="./overlay.css" />
</head>
<body>
  <div id="overlay">
    <div id="card">
      <!-- Body check card -->
      <div id="body-check" class="card-content" style="display:none">
        <p class="duration" id="duration-text"></p>
        <p class="prompt">现在身体感觉怎么样？</p>
        <div class="buttons">
          <button class="btn btn-good" data-response="good">很好，继续</button>
          <button class="btn btn-tired" data-response="tired">有点累</button>
          <button class="btn btn-very-tired" data-response="very_tired">很累，该休息了</button>
        </div>
      </div>

      <!-- Time commitment card -->
      <div id="time-commit" class="card-content" style="display:none">
        <p class="duration" id="commit-text"></p>
        <p class="prompt" id="commit-time-text"></p>
        <div class="buttons">
          <button class="btn btn-good" data-response="go_do_things">我去做事了</button>
          <button class="btn btn-tired" data-response="wait_5min">再等5分钟</button>
        </div>
      </div>

      <!-- Force warning card -->
      <div id="force-warn" class="card-content" style="display:none">
        <p class="warning">⚠ 即将在 <span id="countdown">60</span> 秒后关闭游戏</p>
        <div class="buttons">
          <button class="btn btn-good" data-response="stop_now">我现在就停</button>
        </div>
      </div>
    </div>
  </div>

  <audio id="sound" loop></audio>
  <script type="module" src="./overlay.ts"></script>
</body>
</html>
```

- [ ] **Step 2: Create overlay CSS**

`src/renderer/overlay/overlay.css`:
```css
* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100vh;
  font-family: "Microsoft YaHei", "Segoe UI", sans-serif;
  color: #fff;
  overflow: hidden;
}

#card {
  background: rgba(30, 30, 40, 0.95);
  border-radius: 20px;
  padding: 48px 64px;
  max-width: 520px;
  text-align: center;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
}

.duration {
  font-size: 18px;
  color: #aaa;
  margin-bottom: 16px;
}

.prompt {
  font-size: 24px;
  margin-bottom: 32px;
  line-height: 1.4;
}

.warning {
  font-size: 28px;
  margin-bottom: 32px;
  color: #ff6b6b;
}

.buttons {
  display: flex;
  gap: 16px;
  justify-content: center;
  flex-wrap: wrap;
}

.btn {
  padding: 14px 28px;
  border: none;
  border-radius: 12px;
  font-size: 16px;
  cursor: pointer;
  transition: transform 0.15s, opacity 0.15s;
  font-family: inherit;
}

.btn:hover { transform: scale(1.05); }
.btn:active { transform: scale(0.97); }

.btn-good {
  background: #4ecdc4;
  color: #1a1a2e;
}

.btn-tired {
  background: #f9c74f;
  color: #1a1a2e;
}

.btn-very-tired {
  background: #ff6b6b;
  color: #fff;
}
```

- [ ] **Step 3: Create overlay renderer logic**

`src/renderer/overlay/overlay.ts`:
```typescript
import type { OverlayParams } from "../../shared/types";

declare global {
  interface Window {
    electronAPI: {
      sendOverlayResponse: (response: string) => void;
      onOverlayParams: (callback: (params: OverlayParams) => void) => void;
    };
  }
}

const bodyCheckEl = document.getElementById("body-check")!;
const timeCommitEl = document.getElementById("time-commit")!;
const forceWarnEl = document.getElementById("force-warn")!;
const durationText = document.getElementById("duration-text")!;
const commitText = document.getElementById("commit-text")!;
const commitTimeText = document.getElementById("commit-time-text")!;
const countdownEl = document.getElementById("countdown")!;
const audioEl = document.getElementById("sound") as HTMLAudioElement;

function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) return `已连续游戏 ${hours}小时${mins > 0 ? mins + "分钟" : ""}`;
  return `已连续游戏 ${mins}分钟`;
}

function formatTime(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

window.electronAPI.onOverlayParams((params: OverlayParams) => {
  const elapsed = Date.now() - params.sessionStartTime;

  // Play sound
  audioEl.src = `../../assets/sounds/${params.soundEffect}.mp3`;
  audioEl.play().catch(() => {});

  if (params.type === "body_check") {
    bodyCheckEl.style.display = "block";
    durationText.textContent = formatDuration(elapsed);
  } else if (params.type === "time_commitment") {
    timeCommitEl.style.display = "block";
    commitText.textContent = formatDuration(elapsed);
    commitTimeText.textContent = `你计划 ${formatTime(params.committedTime!)} 做其他事情\n现在已经 ${formatTime(Date.now())} 了`;
  } else if (params.type === "force_warning") {
    forceWarnEl.style.display = "block";
    let seconds = 60;
    countdownEl.textContent = String(seconds);
    const interval = setInterval(() => {
      seconds--;
      countdownEl.textContent = String(seconds);
      if (seconds <= 0) {
        clearInterval(interval);
        window.electronAPI.sendOverlayResponse("timeout");
      }
    }, 1000);
  }
});

// Button click handlers
document.querySelectorAll("[data-response]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const response = (btn as HTMLElement).dataset.response!;
    audioEl.pause();
    window.electronAPI.sendOverlayResponse(response);
  });
});
```

- [ ] **Step 4: Create ReminderExecutor**

`src/main/reminder-executor.ts`:
```typescript
import { BrowserWindow, screen, ipcMain } from "electron";
import path from "path";
import type { OverlayParams, ReminderType } from "@shared/types";
import { IPC } from "@shared/types";

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

export class ReminderExecutor {
  private overlayWindow: BrowserWindow | null = null;
  private responseCallback: ((response: string) => void) | null = null;
  private reminderOpenedAt = 0;

  constructor() {
    ipcMain.on(IPC.OVERLAY_RESPONSE, (_event, response: string) => {
      this.closeOverlay();
      if (this.responseCallback) {
        this.responseCallback(response);
        this.responseCallback = null;
      }
    });
  }

  showOverlay(params: OverlayParams, onResponse: (response: string, responseTimeMs: number) => void): void {
    this.reminderOpenedAt = Date.now();

    this.responseCallback = (response: string) => {
      const responseTime = Date.now() - this.reminderOpenedAt;
      onResponse(response, responseTime);
    };

    const display = screen.getPrimaryDisplay();
    const { width, height } = display.bounds;

    this.overlayWindow = new BrowserWindow({
      width,
      height,
      x: 0,
      y: 0,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      focusable: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
      },
    });

    if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
      this.overlayWindow.loadURL(`${MAIN_WINDOW_VITE_DEV_SERVER_URL}/src/renderer/overlay/index.html`);
    } else {
      this.overlayWindow.loadFile(
        path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/src/renderer/overlay/index.html`)
      );
    }

    this.overlayWindow.webContents.on("did-finish-load", () => {
      this.overlayWindow?.webContents.send(IPC.OVERLAY_PARAMS, params);
    });

    this.overlayWindow.on("closed", () => {
      this.overlayWindow = null;
    });
  }

  closeOverlay(): void {
    if (this.overlayWindow && !this.overlayWindow.isDestroyed()) {
      this.overlayWindow.close();
      this.overlayWindow = null;
    }
  }

  isOverlayOpen(): boolean {
    return this.overlayWindow !== null && !this.overlayWindow.isDestroyed();
  }
}
```

- [ ] **Step 5: Commit**

```bash
git add src/renderer/overlay/ src/main/reminder-executor.ts
git commit -m "feat: add overlay window with body check, time commitment, and force warning cards"
```

---

### Task 9: Start Dialog Window

**Files:**
- Create: `src/renderer/start-dialog/index.html`
- Create: `src/renderer/start-dialog/start-dialog.ts`
- Create: `src/renderer/start-dialog/start-dialog.css`

- [ ] **Step 1: Create start dialog HTML**

`src/renderer/start-dialog/index.html`:
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>游戏开始</title>
  <link rel="stylesheet" href="./start-dialog.css" />
</head>
<body>
  <div id="dialog">
    <h1 id="game-title">检测到游戏启动</h1>
    <p class="question">后面有其他事要做吗？</p>

    <div id="mode-select" class="buttons">
      <button class="btn btn-yes" id="btn-has-plans">有，我需要在一定时间后做其他事</button>
      <button class="btn btn-no" id="btn-no-plans">没有，今天自由安排</button>
    </div>

    <div id="time-input" style="display:none">
      <p class="question">你打算玩到几点？</p>
      <div class="time-row">
        <input type="time" id="commit-time" />
        <span class="or">或者玩</span>
        <input type="number" id="commit-duration" min="10" max="480" placeholder="分钟" />
        <span>分钟</span>
      </div>
      <div class="buttons" style="margin-top: 24px">
        <button class="btn btn-yes" id="btn-confirm">开始</button>
        <button class="btn btn-back" id="btn-back">返回</button>
      </div>
    </div>
  </div>
  <script type="module" src="./start-dialog.ts"></script>
</body>
</html>
```

- [ ] **Step 2: Create start dialog CSS**

`src/renderer/start-dialog/start-dialog.css`:
```css
* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  background: #1a1a2e;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100vh;
  font-family: "Microsoft YaHei", "Segoe UI", sans-serif;
  color: #fff;
}

#dialog {
  text-align: center;
  padding: 48px;
}

h1 {
  font-size: 22px;
  color: #aaa;
  margin-bottom: 24px;
  font-weight: normal;
}

.question {
  font-size: 24px;
  margin-bottom: 32px;
}

.buttons {
  display: flex;
  gap: 16px;
  justify-content: center;
  flex-wrap: wrap;
}

.btn {
  padding: 16px 32px;
  border: none;
  border-radius: 12px;
  font-size: 16px;
  cursor: pointer;
  transition: transform 0.15s;
  font-family: inherit;
}

.btn:hover { transform: scale(1.05); }

.btn-yes {
  background: #4ecdc4;
  color: #1a1a2e;
}

.btn-no {
  background: #6c757d;
  color: #fff;
}

.btn-back {
  background: #444;
  color: #fff;
}

.time-row {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: center;
  margin-bottom: 16px;
}

input[type="time"], input[type="number"] {
  padding: 10px 16px;
  border-radius: 8px;
  border: 1px solid #555;
  background: #2a2a3e;
  color: #fff;
  font-size: 18px;
  font-family: inherit;
}

input[type="number"] { width: 100px; }

.or {
  color: #aaa;
}
```

- [ ] **Step 3: Create start dialog renderer logic**

`src/renderer/start-dialog/start-dialog.ts`:
```typescript
declare global {
  interface Window {
    electronAPI: {
      sendStartDialogResult: (result: unknown) => void;
      sendStartDialogCancel: () => void;
    };
  }
}

const modeSelect = document.getElementById("mode-select")!;
const timeInput = document.getElementById("time-input")!;
const btnHasPlans = document.getElementById("btn-has-plans")!;
const btnNoPlans = document.getElementById("btn-no-plans")!;
const btnConfirm = document.getElementById("btn-confirm")!;
const btnBack = document.getElementById("btn-back")!;
const commitTimeEl = document.getElementById("commit-time") as HTMLInputElement;
const commitDurationEl = document.getElementById("commit-duration") as HTMLInputElement;

btnNoPlans.addEventListener("click", () => {
  window.electronAPI.sendStartDialogResult({
    mode: "no_plans",
    committedTime: null,
  });
});

btnHasPlans.addEventListener("click", () => {
  modeSelect.style.display = "none";
  timeInput.style.display = "block";
});

btnBack.addEventListener("click", () => {
  timeInput.style.display = "none";
  modeSelect.style.display = "flex";
});

btnConfirm.addEventListener("click", () => {
  let committedTime: number | null = null;

  if (commitTimeEl.value) {
    const [h, m] = commitTimeEl.value.split(":").map(Number);
    const target = new Date();
    target.setHours(h, m, 0, 0);
    if (target.getTime() <= Date.now()) {
      target.setDate(target.getDate() + 1); // next day if time already passed
    }
    committedTime = target.getTime();
  } else if (commitDurationEl.value) {
    const mins = parseInt(commitDurationEl.value, 10);
    if (mins > 0) {
      committedTime = Date.now() + mins * 60 * 1000;
    }
  }

  if (committedTime === null) {
    commitTimeEl.style.borderColor = "#ff6b6b";
    return;
  }

  window.electronAPI.sendStartDialogResult({
    mode: "has_plans",
    committedTime,
  });
});

// Prevent closing window
window.addEventListener("beforeunload", (e) => {
  e.preventDefault();
});
```

- [ ] **Step 4: Commit**

```bash
git add src/renderer/start-dialog/
git commit -m "feat: add start dialog with mode selection and time commitment input"
```

---

### Task 10: System Tray

**Files:**
- Create: `src/main/tray.ts`
- Create: `assets/icon.png` (placeholder)

- [ ] **Step 1: Create a simple tray icon placeholder**

Create a 32x32 PNG at `assets/icon.png`. For now, generate a minimal one:

```bash
# Create assets directory and a placeholder icon
mkdir -p assets/sounds
# We'll use Electron's nativeImage to create a simple icon at runtime as fallback
```

- [ ] **Step 2: Implement system tray**

`src/main/tray.ts`:
```typescript
import { Tray, Menu, nativeImage, app, BrowserWindow } from "electron";
import path from "path";

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

interface TrayCallbacks {
  onOpenSettings: () => void;
  onOpenDashboard: () => void;
  onTogglePause: () => void;
  onQuit: () => void;
}

export class AppTray {
  private tray: Tray;
  private callbacks: TrayCallbacks;
  private isPaused = false;
  private statusText = "监控中";

  constructor(callbacks: TrayCallbacks) {
    this.callbacks = callbacks;

    const iconPath = path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), "assets", "icon.png");
    let icon: nativeImage;
    try {
      icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    } catch {
      icon = nativeImage.createEmpty();
    }

    this.tray = new Tray(icon);
    this.tray.setToolTip("Conscious Helper");
    this.updateMenu();
  }

  setStatus(text: string): void {
    this.statusText = text;
    this.updateMenu();
  }

  setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.updateMenu();
  }

  private updateMenu(): void {
    const menu = Menu.buildFromTemplate([
      { label: this.statusText, enabled: false },
      { type: "separator" },
      { label: "设置", click: () => this.callbacks.onOpenSettings() },
      { label: "统计", click: () => this.callbacks.onOpenDashboard() },
      { type: "separator" },
      {
        label: this.isPaused ? "恢复监控" : "暂停监控",
        click: () => this.callbacks.onTogglePause(),
      },
      { type: "separator" },
      { label: "退出", click: () => this.callbacks.onQuit() },
    ]);
    this.tray.setContextMenu(menu);
  }

  destroy(): void {
    this.tray.destroy();
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/main/tray.ts assets/
git commit -m "feat: add system tray with context menu"
```

---

### Task 11: Settings Window

**Files:**
- Create: `src/renderer/settings/index.html`
- Create: `src/renderer/settings/settings.ts`
- Create: `src/renderer/settings/settings.css`

- [ ] **Step 1: Create settings HTML**

`src/renderer/settings/index.html`:
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>设置 - Conscious Helper</title>
  <link rel="stylesheet" href="./settings.css" />
</head>
<body>
  <div id="app">
    <h1>设置</h1>

    <section id="game-list-section">
      <h2>游戏列表</h2>
      <div id="drop-zone">
        拖拽游戏快捷方式或 .exe 文件到这里添加
      </div>
      <div id="game-list"></div>
      <div class="add-row">
        <button id="btn-from-running">从运行中的进程选择</button>
        <button id="btn-manual-add">手动添加</button>
      </div>

      <!-- Running process picker (hidden by default) -->
      <div id="process-picker" style="display:none">
        <h3>选择游戏进程</h3>
        <div id="process-list"></div>
        <button id="btn-close-picker" class="btn-secondary">关闭</button>
      </div>

      <!-- Manual add form (hidden by default) -->
      <div id="manual-form" style="display:none">
        <input type="text" id="manual-name" placeholder="游戏名称" />
        <input type="text" id="manual-process" placeholder="进程名 (如 game.exe)" />
        <button id="btn-manual-confirm">添加</button>
        <button id="btn-manual-cancel" class="btn-secondary">取消</button>
      </div>
    </section>

    <section id="config-section">
      <h2>提醒参数</h2>
      <div class="config-grid">
        <label>身体觉察基础间隔 (分钟)</label>
        <input type="number" data-key="bodyCheckBaseInterval" data-unit="60000" />

        <label>"有点累"时间隔 (分钟)</label>
        <input type="number" data-key="bodyCheckTiredInterval" data-unit="60000" />

        <label>"很累"时间隔 (分钟)</label>
        <input type="number" data-key="bodyCheckVeryTiredInterval" data-unit="60000" />

        <label>连续"很累"强制退出阈值 (次)</label>
        <input type="number" data-key="consecutiveVeryTiredThreshold" data-unit="1" />

        <label>连续忽略强制退出阈值 (次)</label>
        <input type="number" data-key="consecutiveIgnoreThreshold" data-unit="1" />

        <label>绝对游戏时长上限 (小时)</label>
        <input type="number" data-key="absoluteTimeLimit" data-unit="3600000" />

        <label>承诺超时提醒间隔 (分钟)</label>
        <input type="number" data-key="commitmentOverdueInterval" data-unit="60000" />

        <label>承诺超时强制关闭 (分钟)</label>
        <input type="number" data-key="commitmentForceAfter" data-unit="60000" />

        <label>强制关闭前倒计时 (秒)</label>
        <input type="number" data-key="forceCountdown" data-unit="1000" />

        <label>觉察音效</label>
        <select data-key="soundEffect">
          <option value="singing-bowl">颂钵</option>
          <option value="wind-chime">风铃</option>
        </select>
      </div>
    </section>
  </div>
  <script type="module" src="./settings.ts"></script>
</body>
</html>
```

- [ ] **Step 2: Create settings CSS**

`src/renderer/settings/settings.css`:
```css
* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  background: #1a1a2e;
  color: #fff;
  font-family: "Microsoft YaHei", "Segoe UI", sans-serif;
  padding: 32px;
}

h1 { font-size: 24px; margin-bottom: 24px; }
h2 { font-size: 18px; margin-bottom: 16px; color: #4ecdc4; }

section { margin-bottom: 32px; }

#drop-zone {
  border: 2px dashed #555;
  border-radius: 12px;
  padding: 32px;
  text-align: center;
  color: #888;
  margin-bottom: 16px;
  transition: border-color 0.2s, background 0.2s;
}

#drop-zone.dragover {
  border-color: #4ecdc4;
  background: rgba(78, 205, 196, 0.1);
}

#game-list {
  margin-bottom: 16px;
}

.game-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 16px;
  background: #2a2a3e;
  border-radius: 8px;
  margin-bottom: 8px;
}

.game-item .name { font-weight: bold; }
.game-item .process { color: #888; font-size: 14px; }

.game-item button {
  background: #ff6b6b;
  border: none;
  color: #fff;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
}

.add-row {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
}

.add-row button, #btn-manual-confirm, #btn-close-picker {
  padding: 10px 20px;
  border: none;
  border-radius: 8px;
  background: #4ecdc4;
  color: #1a1a2e;
  cursor: pointer;
  font-family: inherit;
  font-size: 14px;
}

.btn-secondary {
  background: #444 !important;
  color: #fff !important;
}

#manual-form, #process-picker {
  background: #2a2a3e;
  padding: 16px;
  border-radius: 12px;
  margin-bottom: 16px;
}

#manual-form input {
  display: block;
  width: 100%;
  padding: 10px;
  margin-bottom: 8px;
  border-radius: 8px;
  border: 1px solid #555;
  background: #1a1a2e;
  color: #fff;
  font-family: inherit;
}

.config-grid {
  display: grid;
  grid-template-columns: 1fr 120px;
  gap: 12px;
  align-items: center;
}

.config-grid label { font-size: 14px; }

.config-grid input, .config-grid select {
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid #555;
  background: #2a2a3e;
  color: #fff;
  font-size: 14px;
  font-family: inherit;
}

.process-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-bottom: 1px solid #333;
}

.process-item button {
  padding: 4px 12px;
  border: none;
  border-radius: 6px;
  background: #4ecdc4;
  color: #1a1a2e;
  cursor: pointer;
}
```

- [ ] **Step 3: Create settings renderer logic**

`src/renderer/settings/settings.ts`:
```typescript
declare global {
  interface Window {
    electronAPI: {
      getGames: () => Promise<Array<{ id: number; gameName: string; processName: string; exePath: string | null }>>;
      addGame: (name: string, process: string, exePath: string | null) => Promise<number>;
      removeGame: (id: number) => Promise<void>;
      getConfig: () => Promise<Record<string, unknown>>;
      setConfig: (key: string, value: unknown) => Promise<void>;
      getRunningProcesses: () => Promise<string[]>;
      parseLnk: (path: string) => Promise<{ gameName: string; processName: string; exePath: string }>;
      parseExe: (path: string) => Promise<{ gameName: string; processName: string; exePath: string }>;
    };
  }
}

const gameListEl = document.getElementById("game-list")!;
const dropZone = document.getElementById("drop-zone")!;
const processPicker = document.getElementById("process-picker")!;
const processListEl = document.getElementById("process-list")!;
const manualForm = document.getElementById("manual-form")!;

// --- Game list rendering ---

async function renderGameList(): Promise<void> {
  const games = await window.electronAPI.getGames();
  gameListEl.innerHTML = games
    .map(
      (g) => `
    <div class="game-item">
      <div>
        <span class="name">${g.gameName}</span>
        <span class="process">(${g.processName})</span>
      </div>
      <button data-remove-id="${g.id}">删除</button>
    </div>`
    )
    .join("");

  gameListEl.querySelectorAll("[data-remove-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await window.electronAPI.removeGame(Number((btn as HTMLElement).dataset.removeId));
      renderGameList();
    });
  });
}

// --- Drag & drop ---

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  const files = e.dataTransfer?.files;
  if (!files) return;

  for (const file of Array.from(files)) {
    const filePath = (file as any).path as string;
    try {
      let info;
      if (filePath.toLowerCase().endsWith(".lnk")) {
        info = await window.electronAPI.parseLnk(filePath);
      } else if (filePath.toLowerCase().endsWith(".exe")) {
        info = await window.electronAPI.parseExe(filePath);
      } else {
        continue;
      }
      await window.electronAPI.addGame(info.gameName, info.processName, info.exePath);
    } catch (err) {
      console.error("Failed to parse dropped file:", err);
    }
  }
  renderGameList();
});

// --- Running process picker ---

document.getElementById("btn-from-running")!.addEventListener("click", async () => {
  processPicker.style.display = "block";
  const processes = await window.electronAPI.getRunningProcesses();
  const unique = [...new Set(processes)].sort();
  processListEl.innerHTML = unique
    .map((p) => `<div class="process-item"><span>${p}</span><button data-process="${p}">添加</button></div>`)
    .join("");

  processListEl.querySelectorAll("[data-process]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const processName = (btn as HTMLElement).dataset.process!;
      const gameName = processName.replace(/\.exe$/i, "");
      await window.electronAPI.addGame(gameName, processName, null);
      renderGameList();
    });
  });
});

document.getElementById("btn-close-picker")!.addEventListener("click", () => {
  processPicker.style.display = "none";
});

// --- Manual add ---

document.getElementById("btn-manual-add")!.addEventListener("click", () => {
  manualForm.style.display = "block";
});

document.getElementById("btn-manual-confirm")!.addEventListener("click", async () => {
  const name = (document.getElementById("manual-name") as HTMLInputElement).value.trim();
  const process = (document.getElementById("manual-process") as HTMLInputElement).value.trim();
  if (!name || !process) return;
  await window.electronAPI.addGame(name, process, null);
  manualForm.style.display = "none";
  renderGameList();
});

document.getElementById("btn-manual-cancel")!.addEventListener("click", () => {
  manualForm.style.display = "none";
});

// --- Config ---

async function loadConfig(): Promise<void> {
  const config = await window.electronAPI.getConfig();
  document.querySelectorAll("[data-key]").forEach((el) => {
    const key = (el as HTMLElement).dataset.key!;
    const unit = Number((el as HTMLElement).dataset.unit || "1");
    const value = config[key];
    if (el instanceof HTMLInputElement) {
      el.value = String(Number(value) / unit);
    } else if (el instanceof HTMLSelectElement) {
      el.value = String(value);
    }
  });
}

document.querySelectorAll("[data-key]").forEach((el) => {
  el.addEventListener("change", () => {
    const key = (el as HTMLElement).dataset.key!;
    const unit = Number((el as HTMLElement).dataset.unit || "1");
    let value: unknown;
    if (el instanceof HTMLInputElement && el.type === "number") {
      value = Number(el.value) * unit;
    } else if (el instanceof HTMLSelectElement) {
      value = el.value;
    }
    window.electronAPI.setConfig(key, value);
  });
});

// --- Init ---
renderGameList();
loadConfig();
```

- [ ] **Step 4: Commit**

```bash
git add src/renderer/settings/
git commit -m "feat: add settings window with game list management and config editing"
```

---

### Task 12: Statistics Dashboard

**Files:**
- Create: `src/renderer/dashboard/index.html`
- Create: `src/renderer/dashboard/dashboard.ts`
- Create: `src/renderer/dashboard/dashboard.css`

- [ ] **Step 1: Create dashboard HTML**

`src/renderer/dashboard/index.html`:
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>统计 - Conscious Helper</title>
  <link rel="stylesheet" href="./dashboard.css" />
</head>
<body>
  <div id="app">
    <h1>游戏统计</h1>

    <div class="date-nav">
      <button id="btn-prev">&lt;</button>
      <select id="range-select">
        <option value="day">日</option>
        <option value="week" selected>周</option>
        <option value="month">月</option>
      </select>
      <span id="range-label"></span>
      <button id="btn-next">&gt;</button>
    </div>

    <div class="stats-cards">
      <div class="stat-card">
        <div class="stat-value" id="total-sessions">0</div>
        <div class="stat-label">总次数</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" id="avg-duration">0</div>
        <div class="stat-label">平均时长</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" id="voluntary-rate">0%</div>
        <div class="stat-label">主动停止率</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" id="commitment-rate">0%</div>
        <div class="stat-label">承诺遵守率</div>
      </div>
    </div>

    <div class="charts">
      <div class="chart-container">
        <h3>每日游戏时长</h3>
        <canvas id="chart-daily"></canvas>
      </div>
      <div class="chart-container">
        <h3>身体状态分布</h3>
        <canvas id="chart-body"></canvas>
      </div>
    </div>

    <div id="session-list">
      <h3>游戏记录</h3>
      <div id="sessions"></div>
    </div>
  </div>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>
  <script type="module" src="./dashboard.ts"></script>
</body>
</html>
```

- [ ] **Step 2: Create dashboard CSS**

`src/renderer/dashboard/dashboard.css`:
```css
* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  background: #1a1a2e;
  color: #fff;
  font-family: "Microsoft YaHei", "Segoe UI", sans-serif;
  padding: 32px;
}

h1 { font-size: 24px; margin-bottom: 24px; }
h3 { font-size: 16px; margin-bottom: 12px; color: #4ecdc4; }

.date-nav {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
}

.date-nav button {
  padding: 8px 16px;
  background: #2a2a3e;
  border: none;
  color: #fff;
  border-radius: 8px;
  cursor: pointer;
  font-size: 16px;
}

.date-nav select {
  padding: 8px 12px;
  background: #2a2a3e;
  border: 1px solid #555;
  color: #fff;
  border-radius: 8px;
  font-family: inherit;
}

#range-label { font-size: 16px; }

.stats-cards {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 32px;
}

.stat-card {
  background: #2a2a3e;
  border-radius: 12px;
  padding: 20px;
  text-align: center;
}

.stat-value { font-size: 28px; font-weight: bold; color: #4ecdc4; }
.stat-label { font-size: 14px; color: #888; margin-top: 4px; }

.charts {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 24px;
  margin-bottom: 32px;
}

.chart-container {
  background: #2a2a3e;
  border-radius: 12px;
  padding: 20px;
}

#session-list {
  background: #2a2a3e;
  border-radius: 12px;
  padding: 20px;
}

.session-item {
  display: flex;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid #333;
  font-size: 14px;
}

.session-item .game { font-weight: bold; }
.session-item .time { color: #888; }
.session-item .end-forced { color: #ff6b6b; }
.session-item .end-voluntary { color: #4ecdc4; }
```

- [ ] **Step 3: Create dashboard renderer logic**

`src/renderer/dashboard/dashboard.ts`:
```typescript
import type { GameSession } from "../../shared/types";

declare global {
  interface Window {
    electronAPI: {
      getSessions: (from: number, to: number) => Promise<GameSession[]>;
      getReminders: (sessionId: number) => Promise<Array<{ userResponse: string }>>;
      getStats: (from: number, to: number) => Promise<{
        totalSessions: number;
        forcedStops: number;
        voluntaryStops: number;
        totalPlayTimeMs: number;
        avgSessionMs: number;
        commitmentKeptCount: number;
        commitmentTotalCount: number;
        bodyStateDistribution: { good: number; tired: number; very_tired: number };
      }>;
    };
  }
}

declare const Chart: any;

let currentRange: "day" | "week" | "month" = "week";
let currentOffset = 0;
let dailyChart: any = null;
let bodyChart: any = null;

function getRange(): { from: number; to: number; label: string } {
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  if (currentRange === "day") {
    const day = new Date(now);
    day.setDate(day.getDate() + currentOffset);
    return {
      from: day.getTime(),
      to: day.getTime() + 86400000,
      label: `${day.getMonth() + 1}/${day.getDate()}`,
    };
  } else if (currentRange === "week") {
    const start = new Date(now);
    start.setDate(start.getDate() - start.getDay() + 1 + currentOffset * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return {
      from: start.getTime(),
      to: end.getTime(),
      label: `${start.getMonth() + 1}/${start.getDate()} - ${end.getMonth() + 1}/${end.getDate()}`,
    };
  } else {
    const start = new Date(now.getFullYear(), now.getMonth() + currentOffset, 1);
    const end = new Date(now.getFullYear(), now.getMonth() + currentOffset + 1, 1);
    return {
      from: start.getTime(),
      to: end.getTime(),
      label: `${start.getFullYear()}年${start.getMonth() + 1}月`,
    };
  }
}

function formatMs(ms: number): string {
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins}分`;
  return `${Math.floor(mins / 60)}时${mins % 60}分`;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

async function refresh(): Promise<void> {
  const { from, to, label } = getRange();
  document.getElementById("range-label")!.textContent = label;

  const stats = await window.electronAPI.getStats(from, to);
  const sessions = await window.electronAPI.getSessions(from, to);

  // Stats cards
  document.getElementById("total-sessions")!.textContent = String(stats.totalSessions);
  document.getElementById("avg-duration")!.textContent = formatMs(stats.avgSessionMs);

  const totalEnded = stats.voluntaryStops + stats.forcedStops;
  const volRate = totalEnded > 0 ? Math.round((stats.voluntaryStops / totalEnded) * 100) : 0;
  document.getElementById("voluntary-rate")!.textContent = `${volRate}%`;

  const commitRate = stats.commitmentTotalCount > 0
    ? Math.round((stats.commitmentKeptCount / stats.commitmentTotalCount) * 100)
    : 0;
  document.getElementById("commitment-rate")!.textContent = `${commitRate}%`;

  // Daily bar chart
  const dayBuckets: Record<string, number> = {};
  for (const s of sessions) {
    const d = new Date(s.startTime);
    const key = `${d.getMonth() + 1}/${d.getDate()}`;
    const duration = (s.endTime || Date.now()) - s.startTime;
    dayBuckets[key] = (dayBuckets[key] || 0) + duration;
  }

  const labels = Object.keys(dayBuckets);
  const data = Object.values(dayBuckets).map((ms) => Math.round(ms / 60000));

  if (dailyChart) dailyChart.destroy();
  dailyChart = new Chart(document.getElementById("chart-daily"), {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "游戏时长 (分钟)",
        data,
        backgroundColor: "#4ecdc4",
        borderRadius: 6,
      }],
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { color: "#888" }, grid: { color: "#333" } },
        x: { ticks: { color: "#888" }, grid: { display: false } },
      },
    },
  });

  // Body state pie chart
  const { good, tired, very_tired } = stats.bodyStateDistribution;
  if (bodyChart) bodyChart.destroy();
  bodyChart = new Chart(document.getElementById("chart-body"), {
    type: "doughnut",
    data: {
      labels: ["很好", "有点累", "很累"],
      datasets: [{
        data: [good, tired, very_tired],
        backgroundColor: ["#4ecdc4", "#f9c74f", "#ff6b6b"],
      }],
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: "bottom", labels: { color: "#fff" } },
      },
    },
  });

  // Session list
  const sessionsEl = document.getElementById("sessions")!;
  sessionsEl.innerHTML = sessions
    .map((s) => {
      const duration = formatMs((s.endTime || Date.now()) - s.startTime);
      const endClass = s.endReason === "forced" ? "end-forced" : "end-voluntary";
      const endText = s.endReason === "forced" ? "强制停止" : s.endReason === "user_quit" ? "主动停止" : s.endReason === "game_exited" ? "游戏退出" : "进行中";
      return `<div class="session-item">
        <span class="game">${s.gameName}</span>
        <span class="time">${formatTime(s.startTime)} · ${duration}</span>
        <span class="${endClass}">${endText}</span>
      </div>`;
    })
    .join("");
}

// Navigation
document.getElementById("btn-prev")!.addEventListener("click", () => { currentOffset--; refresh(); });
document.getElementById("btn-next")!.addEventListener("click", () => { currentOffset++; refresh(); });
document.getElementById("range-select")!.addEventListener("change", (e) => {
  currentRange = (e.target as HTMLSelectElement).value as any;
  currentOffset = 0;
  refresh();
});

refresh();
```

- [ ] **Step 4: Commit**

```bash
git add src/renderer/dashboard/
git commit -m "feat: add statistics dashboard with charts and session history"
```

---

### Task 13: Main Process Integration

**Files:**
- Modify: `src/main/index.ts`

This task wires everything together.

- [ ] **Step 1: Implement full main process**

`src/main/index.ts`:
```typescript
import { app, BrowserWindow, ipcMain } from "electron";
import path from "path";
import { DataStore } from "./data-store";
import { ConfigStore } from "./config-store";
import { ProcessMonitor, WatchEntry } from "./process-monitor";
import { ReminderScheduler, ForceReason } from "./reminder-scheduler";
import { ReminderExecutor } from "./reminder-executor";
import { AppTray } from "./tray";
import { registerIpcHandlers } from "./ipc-handlers";
import { PROCESS_SCAN_INTERVAL } from "@shared/constants";
import { IPC } from "@shared/types";
import type { StartDialogResult, OverlayParams } from "@shared/types";

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

if (require("electron-squirrel-startup")) app.quit();

const userDataPath = app.getPath("userData");
const dataStore = new DataStore(path.join(userDataPath, "conscious-helper.db"));
const configStore = new ConfigStore(path.join(userDataPath, "config.json"));

let processMonitor: ProcessMonitor;
let scheduler: ReminderScheduler | null = null;
let executor: ReminderExecutor;
let tray: AppTray;
let isPaused = false;
let currentSessionId: number | null = null;
let currentGameProcess: string | null = null;
let startDialogWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let dashboardWindow: BrowserWindow | null = null;

function getPreloadPath(): string {
  return path.join(__dirname, "preload.js");
}

function loadRendererPage(win: BrowserWindow, pagePath: string): void {
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.loadURL(`${MAIN_WINDOW_VITE_DEV_SERVER_URL}/${pagePath}`);
  } else {
    win.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/${pagePath}`));
  }
}

function refreshWatchList(): void {
  const games = dataStore.getGames();
  processMonitor.setWatchList(
    games.map((g) => ({ processName: g.processName, gameName: g.gameName }))
  );
}

function showStartDialog(gameName: string, processName: string): void {
  if (startDialogWindow) return;

  startDialogWindow = new BrowserWindow({
    width: 500,
    height: 400,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    webPreferences: { preload: getPreloadPath() },
  });

  loadRendererPage(startDialogWindow, "src/renderer/start-dialog/index.html");

  startDialogWindow.on("closed", () => {
    startDialogWindow = null;
  });

  // Handle response
  const handleResult = (_event: Electron.IpcMainEvent, result: StartDialogResult) => {
    startDialogWindow?.close();
    startSession(gameName, processName, result);
  };

  const handleCancel = () => {
    startDialogWindow?.close();
    // User cancelled — still start session in no_plans mode as fallback
    startSession(gameName, processName, { mode: "no_plans", committedTime: null });
  };

  ipcMain.once(IPC.START_DIALOG_RESULT, handleResult);
  ipcMain.once(IPC.START_DIALOG_CANCEL, handleCancel);
}

function startSession(gameName: string, processName: string, dialogResult: StartDialogResult): void {
  const config = configStore.getAll();
  currentSessionId = dataStore.startSession(gameName, dialogResult.mode, dialogResult.committedTime);
  currentGameProcess = processName;

  tray.setStatus(`游戏中: ${gameName}`);

  scheduler = new ReminderScheduler(config, {
    onBodyCheck: () => {
      if (!currentSessionId) return;
      const reminderId = dataStore.addReminder(currentSessionId, "body_check");
      const session = dataStore.getSession(currentSessionId);
      const params: OverlayParams = {
        type: "body_check",
        sessionStartTime: session.startTime,
        soundEffect: config.soundEffect,
      };
      executor.showOverlay(params, (response, responseTimeMs) => {
        const mapped = response as "good" | "tired" | "very_tired" | "ignored";
        dataStore.updateReminderResponse(reminderId, mapped, responseTimeMs);
        scheduler?.handleBodyResponse(mapped);
      });
    },
    onTimeCommitment: () => {
      if (!currentSessionId) return;
      const reminderId = dataStore.addReminder(currentSessionId, "time_commitment");
      const session = dataStore.getSession(currentSessionId);
      const params: OverlayParams = {
        type: "time_commitment",
        sessionStartTime: session.startTime,
        committedTime: session.committedTime!,
        soundEffect: config.soundEffect,
      };
      executor.showOverlay(params, (response, responseTimeMs) => {
        const mapped = response as "go_do_things" | "wait_5min";
        dataStore.updateReminderResponse(reminderId, mapped, responseTimeMs);
        scheduler?.handleTimeCommitmentResponse(mapped);
        if (mapped === "go_do_things") {
          endSession("user_quit");
        }
      });
    },
    onForceIntervention: (reason: ForceReason) => {
      if (!currentSessionId) return;
      const reminderId = dataStore.addReminder(currentSessionId, "force_warning");
      const session = dataStore.getSession(currentSessionId);
      const params: OverlayParams = {
        type: "force_warning",
        sessionStartTime: session.startTime,
        soundEffect: config.soundEffect,
      };
      executor.showOverlay(params, (response, responseTimeMs) => {
        dataStore.updateReminderResponse(reminderId, response as any, responseTimeMs);
        if (response === "stop_now") {
          endSession("user_quit");
        } else if (response === "timeout") {
          forceKillAndEnd();
        }
      });
    },
  });

  scheduler.startSession(dialogResult.mode, dialogResult.committedTime);
}

function endSession(reason: "user_quit" | "game_exited"): void {
  if (currentSessionId) {
    dataStore.endSession(currentSessionId, reason);
    currentSessionId = null;
  }
  scheduler?.stop();
  scheduler = null;
  currentGameProcess = null;
  executor.closeOverlay();
  tray.setStatus("监控中");
}

async function forceKillAndEnd(): Promise<void> {
  if (currentGameProcess) {
    try {
      await processMonitor.killProcess(currentGameProcess);
    } catch { /* game may have already exited */ }
  }
  if (currentSessionId) {
    dataStore.endSession(currentSessionId, "forced");
    currentSessionId = null;
  }
  scheduler?.stop();
  scheduler = null;
  currentGameProcess = null;
  executor.closeOverlay();
  tray.setStatus("监控中");
}

function openSettings(): void {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 600,
    height: 700,
    webPreferences: { preload: getPreloadPath() },
  });
  loadRendererPage(settingsWindow, "src/renderer/settings/index.html");
  settingsWindow.on("closed", () => {
    settingsWindow = null;
    refreshWatchList(); // reload game list after settings close
  });
}

function openDashboard(): void {
  if (dashboardWindow) {
    dashboardWindow.focus();
    return;
  }
  dashboardWindow = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: { preload: getPreloadPath() },
  });
  loadRendererPage(dashboardWindow, "src/renderer/dashboard/index.html");
  dashboardWindow.on("closed", () => { dashboardWindow = null; });
}

app.whenReady().then(() => {
  // Auto-start setting
  app.setLoginItemSettings({ openAtLogin: configStore.get("autoStart") });

  registerIpcHandlers(dataStore, configStore);

  executor = new ReminderExecutor();

  processMonitor = new ProcessMonitor({
    onGameStarted: (entry: WatchEntry) => {
      if (isPaused || currentSessionId !== null) return;
      showStartDialog(entry.gameName, entry.processName);
    },
    onGameStopped: (entry: WatchEntry) => {
      if (currentGameProcess?.toLowerCase() === entry.processName.toLowerCase()) {
        endSession("game_exited");
      }
    },
  });

  refreshWatchList();
  processMonitor.start(PROCESS_SCAN_INTERVAL);

  tray = new AppTray({
    onOpenSettings: openSettings,
    onOpenDashboard: openDashboard,
    onTogglePause: () => {
      isPaused = !isPaused;
      tray.setPaused(isPaused);
      tray.setStatus(isPaused ? "已暂停" : "监控中");
    },
    onQuit: () => {
      processMonitor.stop();
      scheduler?.stop();
      dataStore.close();
      app.quit();
    },
  });
});

app.on("window-all-closed", () => {
  // Don't quit — we live in the tray
});
```

- [ ] **Step 2: Run the app manually to verify startup**

Run: `npm start`
Expected: App starts with tray icon visible. Right-click tray shows menu with "监控中", "设置", "统计", "暂停监控", "退出". Opening settings shows the settings window.

- [ ] **Step 3: Commit**

```bash
git add src/main/index.ts
git commit -m "feat: integrate all modules in main process"
```

---

### Task 14: Audio Assets & Final Polish

**Files:**
- Create: `assets/sounds/singing-bowl.mp3`
- Create: `assets/sounds/wind-chime.mp3`
- Create: `assets/icon.png`

- [ ] **Step 1: Add placeholder audio files**

We need real audio files. For now, generate simple silent mp3 placeholders and note them for replacement:

```bash
# Create minimal valid mp3 files as placeholders
# These should be replaced with real singing bowl and wind chime recordings
# Free sources: freesound.org (search "singing bowl" and "wind chime", CC0 license)
```

Create a `README-assets.md` in `assets/`:
```markdown
# Assets

## Sound files needed
- `sounds/singing-bowl.mp3` — A gentle singing bowl tone, ~5-10 seconds, suitable for looping
- `sounds/wind-chime.mp3` — A gentle wind chime sound, ~5-10 seconds, suitable for looping
- `icon.png` — 256x256 app icon

Recommended free source: https://freesound.org (use CC0 licensed sounds)
```

- [ ] **Step 2: Run all tests**

Run: `npm test`
Expected: All tests pass (DataStore, ConfigStore, ProcessMonitor, ReminderScheduler, smoke test).

- [ ] **Step 3: Commit**

```bash
git add assets/ README-assets.md
git commit -m "docs: add asset placeholder instructions for sounds and icon"
```

- [ ] **Step 4: Delete smoke test**

Remove `tests/smoke.test.ts` as it's no longer needed.

Run: `npm test`
Expected: All real tests pass.

- [ ] **Step 5: Commit**

```bash
git rm tests/smoke.test.ts
git commit -m "chore: remove smoke test"
```
