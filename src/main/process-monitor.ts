import { exec, execFile } from "child_process";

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
  private scanning = false;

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
    if (this.scanning) return;
    this.scanning = true;
    try {
      const processes = await ProcessMonitor.getRunningProcesses();
      this.handleScanResult(processes);
    } catch (err) {
      console.error("ProcessMonitor: scan failed:", err);
    } finally {
      this.scanning = false;
    }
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

  clearActiveGame(processName: string): void {
    this.activeGames.delete(processName.toLowerCase());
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
      execFile("taskkill", ["/F", "/IM", processName], (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }
}
