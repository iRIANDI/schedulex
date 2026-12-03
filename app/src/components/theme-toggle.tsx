"use client";

import { useTheme } from "next-themes";
import { useLocale } from "next-intl";
import { Sun, Moon, Monitor } from "lucide-react";
import { useIsClient } from "@/lib/use-is-client";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const isClient = useIsClient();
  const isId = useLocale() === "id";

  if (!isClient) {
    return <span className="h-8 w-8" aria-hidden="true" />;
  }

  const cycle = () => {
    if (theme === "dark") setTheme("light");
    else if (theme === "light") setTheme("system");
    else setTheme("dark");
  };

  const label =
    theme === "dark"
      ? isId ? "Tema: gelap" : "Theme: dark"
      : theme === "light"
        ? isId ? "Tema: terang" : "Theme: light"
        : isId ? "Tema: ikuti sistem" : "Theme: system";

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      {theme === "dark" ? (
        <Moon className="h-4 w-4" aria-hidden="true" />
      ) : theme === "light" ? (
        <Sun className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Monitor className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}
