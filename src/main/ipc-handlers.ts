import { ipcMain } from "electron";
import { IPC } from "@shared/types";
import type { DataStore } from "./data-store";
import type { ConfigStore } from "./config-store";
import { ProcessMonitor } from "./process-monitor";
import { parseLnk, parseExePath } from "./lnk-parser";

export function registerIpcHandlers(
  dataStore: DataStore,
  configStore: ConfigStore,
  onGameListChanged: () => void,
): void {
  // Game config
  ipcMain.handle(IPC.GET_GAMES, () => dataStore.getGames());
  ipcMain.handle(IPC.ADD_GAME, (_e, name: string, process: string, exePath: string | null) => {
    const id = dataStore.addGame(name, process, exePath);
    console.log("[IPC] addGame:", name, process, "→ id", id);
    onGameListChanged();
    return id;
  });
  ipcMain.handle(IPC.REMOVE_GAME, (_e, id: number) => {
    dataStore.removeGame(id);
    console.log("[IPC] removeGame:", id);
    onGameListChanged();
  });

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
