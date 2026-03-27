import { BrowserWindow, screen, ipcMain } from "electron";
import path from "path";
import type { OverlayParams } from "@shared/types";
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
