import { execFile } from "child_process";
import path from "path";

export interface ParsedGameInfo {
  gameName: string;
  processName: string;
  exePath: string;
}

export function parseLnk(lnkPath: string): Promise<ParsedGameInfo> {
  return new Promise((resolve, reject) => {
    // Use execFile to avoid shell injection — lnkPath is passed as a separate argument
    // The PowerShell script reads the path from $args[0] rather than string interpolation
    const psScript = `(New-Object -ComObject WScript.Shell).CreateShortcut($args[0]).TargetPath`;
    execFile(
      "powershell",
      ["-NoProfile", "-NonInteractive", "-Command", psScript, "-Args", lnkPath],
      { encoding: "utf-8" },
      (err, stdout) => {
        if (err) return reject(err);
        const exePath = stdout.trim();
        if (!exePath) return reject(new Error("Could not read shortcut target"));
        resolve(parseExePath(exePath));
      }
    );
  });
}

export function parseExePath(exePath: string): ParsedGameInfo {
  const processName = path.basename(exePath);
  const gameName = path.basename(exePath, path.extname(exePath));
  return { gameName, processName, exePath };
}
