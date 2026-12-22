import { afterEach, expect, test, vi } from "vitest";
import { starsFromEnv } from "./stars";

afterEach(() => {
  vi.unstubAllEnvs();
});
test("Stars are opt-in and the new subscription price can be changed independently", () => {
  vi.stubEnv("FINLAD_STARS_ENABLED", "0");
  expect(starsFromEnv("test")).toBeUndefined();
  vi.stubEnv("FINLAD_STARS_ENABLED", "1");
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "x".repeat(36));
  vi.stubEnv("FINLAD_TERMS_URL", "https://example.org/terms");
  vi.stubEnv("FINLAD_SUPPORT", "support");
  vi.stubEnv("FINLAD_STARS_PRICE", "");
  vi.stubEnv("FINLAD_FREE_PLANS", "");
  expect(starsFromEnv("test")).toMatchObject({ price: 99, free: 3 });
  vi.stubEnv("FINLAD_STARS_PRICE", "149");
  expect(starsFromEnv("test")).toMatchObject({ price: 149, free: 3 });
  vi.stubEnv("FINLAD_STARS_PRICE", "0");
  expect(() => starsFromEnv("test")).toThrow();
});
