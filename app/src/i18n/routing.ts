import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "zh", "ja", "id"],
  defaultLocale: "en",
  localeDetection: false,
});
