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
