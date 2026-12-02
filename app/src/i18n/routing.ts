import { defineRouting } from "next-intl/routing";

/**
 * Tier-1 Native Locales: Indonesian (id) & English (en).
 * All Tier-2 languages (zh-CN, ja, ko, ms, es, fr, de, ar, etc.) are served via Google Translate bridge.
 */
export const routing = defineRouting({
  locales: ["id", "en"],
  defaultLocale: "id",
  localeDetection: false,
});
