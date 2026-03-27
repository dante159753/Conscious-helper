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

  it("falls back to defaults when config file is corrupted", () => {
    // Write invalid JSON to the config path
    fs.writeFileSync(TEST_CONFIG, "{ invalid json !!!", "utf-8");

    const config2 = new ConfigStore(TEST_CONFIG);
    // Should silently fall back to defaults
    expect(config2.get("bodyCheckBaseInterval")).toBe(20 * 60 * 1000);
  });
});
