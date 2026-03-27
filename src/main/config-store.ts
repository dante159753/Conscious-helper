import fs from "fs";
import path from "path";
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
    } catch (err) {
      console.error("ConfigStore: failed to load config, using defaults:", err);
      this.data = { ...DEFAULT_CONFIG };
    }
  }

  private save(): void {
    const dir = path.dirname(this.configPath);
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
