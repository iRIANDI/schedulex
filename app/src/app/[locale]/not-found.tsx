"use client";

import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const isId = useLocale() === "id";

  return (
    <div className="flex min-h-[calc(100vh-64px)] items-center justify-center px-4">
      <div className="max-w-sm space-y-4 text-center">
        <h1 className="font-mono text-6xl font-bold text-foreground">404</h1>
        <p className="text-muted-foreground">
          {isId
            ? "Halaman ini tidak ditemukan. Mungkin alamatnya berubah atau salah ketik."
            : "This page could not be found. The address may have changed or has a typo."}
        </p>
        <Link
          href="/"
          className="inline-block rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-sm font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {isId ? "Kembali ke Jadwal" : "Back to schedule"}
        </Link>
      </div>
    </div>
  );
}
