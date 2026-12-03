"use client";

import { useEffect } from "react";
import { getMotionMode } from "@/lib/motion";

/** Keeps <html lang> and saved UI motion preference in sync across navigations. */
export function HtmlLangSync({ locale }: { locale: string }) {
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.motion = getMotionMode();
  }, [locale]);
  return null;
}
