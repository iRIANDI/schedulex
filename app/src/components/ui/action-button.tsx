"use client";

import React, { useRef, useState } from "react";
import { Loader2 } from "lucide-react";

export interface ActionButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> {
  /** Async or sync handler automatically protected by synchronous mutex lock against double-clicks. */
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void | Promise<unknown>;
  /** External loading override (e.g. for form submit buttons). */
  loading?: boolean;
  /** Optional icon rendered before children; replaced by Loader2 spinner while pending. */
  icon?: React.ReactNode;
  /** Spinner size Tailwind classes (defaults to h-3.5 w-3.5). */
  spinnerClassName?: string;
  /** Minimum ms to hold anti-double-click lock & show visual feedback (defaults to 240ms). */
  lockMs?: number;
  /** Optional text shown while busy instead of children. */
  loadingLabel?: string;
}

/**
 * Enterprise Anti-Double-Click Button with built-in Loader2 spinner helper.
 * Uses a synchronous ref lock so rapid double-clicks (< 1ms apart) cannot trigger duplicate mutations.
 */
export function ActionButton({
  onClick,
  loading = false,
  icon,
  spinnerClassName = "h-3.5 w-3.5",
  lockMs = 240,
  loadingLabel,
  disabled,
  children,
  className = "",
  type = "button",
  ...rest
}: ActionButtonProps) {
  const [internalBusy, setInternalBusy] = useState(false);
  const lockRef = useRef(false);

  const isBusy = loading || internalBusy;

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled || isBusy || lockRef.current) {
      e.preventDefault();
      return;
    }
    if (!onClick) return;

    lockRef.current = true;
    setInternalBusy(true);
    const started = Date.now();
    try {
      await onClick(e);
    } finally {
      const elapsed = Date.now() - started;
      const wait = Math.max(0, lockMs - elapsed);
      if (wait > 0) {
        await new Promise((r) => setTimeout(r, wait));
      }
      lockRef.current = false;
      setInternalBusy(false);
    }
  };

  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || isBusy}
      aria-busy={isBusy}
      onClick={onClick ? (e) => void handleClick(e) : undefined}
      className={`cursor-pointer disabled:cursor-not-allowed ${className}`}
    >
      {isBusy ? (
        <Loader2
          className={`${spinnerClassName} shrink-0 animate-spin`}
          aria-hidden="true"
        />
      ) : (
        icon ?? null
      )}
      {isBusy && loadingLabel ? loadingLabel : children}
    </button>
  );
}
