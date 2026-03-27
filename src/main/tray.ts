import { Tray, Menu, nativeImage, app } from "electron";
import path from "path";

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
    let icon: ReturnType<typeof nativeImage.createFromPath>;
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
