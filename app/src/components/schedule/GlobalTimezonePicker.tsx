"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Globe, LocateFixed, Search, X } from "lucide-react";
import {
  detectDeviceTimezoneOption,
  findWorldTimezoneForProfile,
  getAllWorldTimezones,
  type WorldTimezoneOption,
} from "@/lib/world-timezones";

interface GlobalTimezonePickerProps {
  value: {
    cityName: string;
    timezone: string;
    tzOffsetHours: number;
  };
  locale: string;
  onChange: (opt: WorldTimezoneOption) => void;
  compact?: boolean;
}

type RegionTab = "all" | "Indonesia" | "Asia" | "Europe" | "America" | "Pacific" | "Africa";

const REGION_TABS: Array<{ id: RegionTab; labelId: string; labelEn: string }> = [
  { id: "all", labelId: "Semua Dunia", labelEn: "All World" },
  { id: "Indonesia", labelId: "Indonesia", labelEn: "Indonesia" },
  { id: "Asia", labelId: "Asia", labelEn: "Asia" },
  { id: "Europe", labelId: "Eropa", labelEn: "Europe" },
  { id: "America", labelId: "Amerika", labelEn: "Americas" },
  { id: "Pacific", labelId: "Australia & Pasifik", labelEn: "Australia & Pacific" },
  { id: "Africa", labelId: "Afrika", labelEn: "Africa" },
];

const MAX_RENDERED_ITEMS = 120;

export function GlobalTimezonePicker({
  value,
  locale,
  onChange,
  compact = false,
}: GlobalTimezonePickerProps) {
  const isId = locale === "id";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [regionTab, setRegionTab] = useState<RegionTab>("all");
  const [activeIndex, setActiveIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const allOptions = useMemo(() => getAllWorldTimezones(), []);
  const selectedOption = useMemo(
    () => findWorldTimezoneForProfile(value),
    [value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

    return allOptions.filter((opt) => {
      if (regionTab !== "all") {
        if (regionTab === "Pacific") {
          if (opt.region !== "Pacific" && opt.region !== "Australia") return false;
        } else if (regionTab === "Indonesia") {
          if (opt.region !== "Indonesia") return false;
        } else if (opt.region !== regionTab) {
          return false;
        }
      }
      if (tokens.length === 0) return true;
      return tokens.every((tok) => opt.searchText.includes(tok));
    });
  }, [allOptions, query, regionTab]);

  const visibleItems = useMemo(
    () => filtered.slice(0, MAX_RENDERED_ITEMS),
    [filtered]
  );

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleSelect = (opt: WorldTimezoneOption) => {
    onChange(opt);
    setOpen(false);
    setQuery("");
  };

  const handleAutoDetect = () => {
    const detected = detectDeviceTimezoneOption();
    if (detected) {
      handleSelect(detected);
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls="global-timezone-listbox"
        data-timezone-picker-trigger
        onClick={() => {
          setOpen((prev) => !prev);
          setActiveIndex(0);
        }}
        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] border border-border bg-background text-left text-xs font-medium text-foreground transition-colors hover:border-[var(--phase-0-border)] focus-visible:outline-2 focus-visible:outline-ring ${
          compact ? "px-2.5 py-2" : "px-3 py-2"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--phase-0-accent)]" aria-hidden="true" />
          <span className="truncate font-semibold text-foreground">{selectedOption.label}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="rounded-[4px] bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-muted-foreground">
            {selectedOption.offsetLabel}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </span>
      </button>

      {open && (
        <div
          data-timezone-picker-panel
          className="absolute left-0 right-0 z-[120] mt-1.5 overflow-hidden rounded-[11px] border border-[var(--node-border)] bg-[var(--node-surface)] shadow-xl"
        >
          {/* Search Input + 1-Click Auto-Detect */}
          <div className="flex items-center gap-1.5 border-b border-border bg-secondary/35 p-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIndex((prev) => Math.min(visibleItems.length - 1, prev + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIndex((prev) => Math.max(0, prev - 1));
                  } else if (e.key === "Enter" && visibleItems[activeIndex]) {
                    e.preventDefault();
                    handleSelect(visibleItems[activeIndex]);
                  }
                }}
                placeholder={
                  isId
                    ? "Cari kota, negara, IANA, atau UTC (mis. Bali, Tokyo, New York, +5:30)..."
                    : "Search city, country, IANA zone, or UTC (e.g. Tokyo, New York, +5:30)..."
                }
                aria-label={isId ? "Cari zona waktu dunia" : "Search world timezones"}
                className="w-full rounded-[7px] border border-border bg-background py-1.5 pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setActiveIndex(0);
                    inputRef.current?.focus();
                  }}
                  aria-label={isId ? "Hapus pencarian" : "Clear search"}
                  className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleAutoDetect}
              title={
                isId
                  ? "Deteksi otomatis zona waktu perangkat Anda"
                  : "Auto-detect your device timezone"
              }
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-[7px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-2.5 text-[11px] font-semibold text-[var(--phase-0-accent)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring"
            >
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{isId ? "Otomatis" : "Auto"}</span>
            </button>
          </div>

          {/* Continent / Region Filter Pills */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-border/70 px-2 py-1.5">
            {REGION_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setRegionTab(tab.id);
                  setActiveIndex(0);
                }}
                className={`shrink-0 cursor-pointer rounded-[6px] px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                  regionTab === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                {isId ? tab.labelId : tab.labelEn}
              </button>
            ))}
          </div>

          {/* Results Count Header */}
          <div className="flex items-center justify-between border-b border-border/50 bg-secondary/20 px-3 py-1 text-[10px] font-medium text-muted-foreground">
            <span>
              {isId
                ? `${filtered.length} zona waktu tersedia (UTC-12:00 s.d. UTC+14:00)`
                : `${filtered.length} world timezones available (UTC-12:00 to UTC+14:00)`}
            </span>
            {filtered.length > MAX_RENDERED_ITEMS && (
              <span>
                {isId
                  ? `Menampilkan ${MAX_RENDERED_ITEMS} teratas — ketik untuk filter`
                  : `Showing top ${MAX_RENDERED_ITEMS} — type to narrow`}
              </span>
            )}
          </div>

          {/* Scrollable Listbox */}
          <ul
            id="global-timezone-listbox"
            role="listbox"
            aria-label={isId ? "Daftar zona waktu dunia" : "World timezone list"}
            className="max-h-60 overflow-y-auto p-1"
          >
            {visibleItems.length === 0 ? (
              <li className="px-3 py-5 text-center text-xs text-muted-foreground">
                {isId
                  ? `Tidak ada zona waktu yang cocok dengan "${query}".`
                  : `No timezone matched "${query}".`}
              </li>
            ) : (
              visibleItems.map((opt, idx) => {
                const isSelected = opt.id === selectedOption.id;
                const isFocused = idx === activeIndex;
                return (
                  <li key={opt.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(opt)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-xs transition-colors ${
                        isSelected
                          ? "bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                          : isFocused
                            ? "bg-accent text-foreground"
                            : "text-foreground hover:bg-accent/70"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold leading-tight">
                          {opt.cityTitle}
                          {opt.featured && (
                            <span className="ml-1.5 rounded-[4px] bg-[var(--phase-2-tint)] px-1 py-0.2 text-[9.5px] font-bold text-[var(--phase-2-accent)]">
                              {opt.region === "Indonesia" ? "ID" : "SEA"}
                            </span>
                          )}
                        </p>
                        <p className="truncate font-mono text-[10px] text-muted-foreground">
                          {opt.timezone}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded-[4px] border border-border/70 bg-background/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-foreground">
                          {opt.offsetLabel}
                        </span>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 text-[var(--phase-0-accent)]" aria-hidden="true" />
                        )}
                      </div>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
