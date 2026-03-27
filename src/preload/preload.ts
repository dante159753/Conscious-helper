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
