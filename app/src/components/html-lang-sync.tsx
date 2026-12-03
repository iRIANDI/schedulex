"use client";

import { useEffect } from "react";

/** Keeps <html lang> in sync with the active locale (root layout renders before the locale is known). */
export function HtmlLangSync({ locale }: { locale: string }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}
