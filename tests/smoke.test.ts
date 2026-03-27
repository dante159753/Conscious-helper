import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG } from "../src/shared/constants";

describe("smoke test", () => {
  it("loads default config", () => {
    expect(DEFAULT_CONFIG.bodyCheckBaseInterval).toBe(20 * 60 * 1000);
  });
});
