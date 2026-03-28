import { app, BrowserWindow, ipcMain, Menu } from "electron";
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
  const list = games.map((g) => ({ processName: g.processName, gameName: g.gameName }));
  console.log("[ProcessMonitor] watchList updated:", list.map((e) => e.processName));
  processMonitor.setWatchList(list);
}

function showStartDialog(gameName: string, processName: string): void {
  console.log("[showStartDialog] game detected:", gameName, processName);
  if (startDialogWindow && !startDialogWindow.isDestroyed()) {
    console.log("[showStartDialog] dialog already open, skipping");
    return;
  }

  startDialogWindow = new BrowserWindow({
    width: 500,
    height: 400,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    webPreferences: { preload: getPreloadPath() },
  });

  loadRendererPage(startDialogWindow, "src/renderer/start-dialog/index.html");
  console.log("[showStartDialog] window created, loading page");

  startDialogWindow.on("closed", () => {
    startDialogWindow = null;
  });

  const handleResult = (_event: Electron.IpcMainEvent, result: StartDialogResult) => {
    startDialogWindow?.destroy();
    startSession(gameName, processName, result);
  };

  const handleCancel = () => {
    startDialogWindow?.destroy();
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
      if (!session) return;
      const params: OverlayParams = {
        type: "body_check",
        sessionStartTime: session.startTime,
        committedTime: null,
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
      if (!session) return;
      const params: OverlayParams = {
        type: "time_commitment",
        sessionStartTime: session.startTime,
        committedTime: session.committedTime,
        soundEffect: config.soundEffect,
      };
      executor.showOverlay(params, (response, responseTimeMs) => {
        const mapped = response as "go_do_things" | "wait_5min";
        dataStore.updateReminderResponse(reminderId, mapped, responseTimeMs);
        scheduler?.handleTimeCommitmentResponse(mapped);
        if (mapped === "go_do_things") {
          forceKillAndEnd("user_quit");
        }
      });
    },
    onForceIntervention: (_reason: ForceReason) => {
      if (!currentSessionId) return;
      const reminderId = dataStore.addReminder(currentSessionId, "force_warning");
      const session = dataStore.getSession(currentSessionId);
      if (!session) return;
      const params: OverlayParams = {
        type: "force_warning",
        sessionStartTime: session.startTime,
        committedTime: null,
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
  // Clear from activeGames so the next scan can re-detect it if still running
  // clearActiveGame so next scan can re-detect if game still running after voluntary quit
  if (currentGameProcess) {
    processMonitor.clearActiveGame(currentGameProcess);
    currentGameProcess = null;
  }
  executor.closeOverlay();
  tray.setStatus("监控中");
}

async function forceKillAndEnd(endReason: "forced" | "user_quit" = "forced"): Promise<void> {
  if (currentGameProcess) {
    try {
      await processMonitor.killProcess(currentGameProcess);
      console.log("[forceKillAndEnd] killed:", currentGameProcess);
    } catch (err) {
      console.warn("[forceKillAndEnd] kill failed (process may be protected or already exited):", err);
    }
  }
  if (currentSessionId) {
    dataStore.endSession(currentSessionId, endReason);
    currentSessionId = null;
  }
  scheduler?.stop();
  scheduler = null;
  // Do NOT clearActiveGame — process was killed, let the scan detect its disappearance naturally.
  // Clearing now would cause a false re-detection before the process vanishes from tasklist.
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
    refreshWatchList();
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
  Menu.setApplicationMenu(null);
  app.setLoginItemSettings({ openAtLogin: configStore.get("autoStart") });

  registerIpcHandlers(dataStore, configStore, refreshWatchList);

  executor = new ReminderExecutor();

  processMonitor = new ProcessMonitor({
    onGameStarted: (entry: WatchEntry) => {
      console.log("[onGameStarted]", entry.processName, "isPaused:", isPaused, "sessionActive:", currentSessionId !== null);
      if (isPaused || currentSessionId !== null) return;
      showStartDialog(entry.gameName, entry.processName);
    },
    onGameStopped: (entry: WatchEntry) => {
      console.log("[onGameStopped]", entry.processName);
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
