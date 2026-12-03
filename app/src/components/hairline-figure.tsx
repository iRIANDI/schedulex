"use client";

/**
 * Hosts a Hairline figure (isometric line drawing that answers the pointer) inside the app.
 * The kernel (`/hairline/kernel.js`) and the figure file are shipped unchanged; this host
 * plays the role the package's mount plays: it makes the stage and the svg, hands them to the
 * figure, and owns the read-out. Kernel CSS follows the app's `.dark` class automatically, and
 * its loop sleeps offscreen and honours reduced motion.
 */

import { useEffect, useRef, useState } from "react";

type HairlineHandle = { set: (v: number) => void; destroy: () => void };
type HairlineFigure = {
  name: string;
  means: string;
  range: [number, number, number];
  mount: (
    ctx: { stage: HTMLElement; svg: SVGSVGElement; read: { textContent: string | null } },
    value: number
  ) => HairlineHandle;
};
type HLKernel = {
  inject: (root: Document) => void;
  mk: (tag: string, attrs: Record<string, string>, parent: Element) => SVGSVGElement;
};

declare global {
  interface Window {
    HL?: HLKernel;
    hairline?: (figure: HairlineFigure) => void;
  }
}

let kernelPromise: Promise<void> | null = null;
const figureSource = new Map<string, Promise<string>>();

function loadKernel(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.HL) return Promise.resolve();
  if (!kernelPromise) {
    kernelPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/hairline/kernel.js";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        kernelPromise = null;
        reject(new Error("hairline kernel failed to load"));
      };
      document.head.appendChild(s);
    });
  }
  return kernelPromise;
}

function loadFigure(src: string): Promise<string> {
  let p = figureSource.get(src);
  if (!p) {
    p = fetch(src, { cache: "force-cache" }).then((r) => {
      if (!r.ok) throw new Error(`hairline figure ${src} failed`);
      return r.text();
    });
    figureSource.set(src, p);
  }
  return p;
}

export function HairlineFigureHost({
  src,
  label,
  className = "",
}: {
  src: string;
  label: string;
  className?: string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [readout, setReadout] = useState("rest");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let handle: HairlineHandle | null = null;
    const stage = stageRef.current;
    if (!stage) return;

    (async () => {
      try {
        await loadKernel();
        const code = await loadFigure(src);
        if (cancelled || !window.HL) return;
        const HL = window.HL;

        window.hairline = (figure) => {
          if (cancelled) return;
          HL.inject(document);
          stage.replaceChildren();
          stage.setAttribute("data-hairline", figure.name);
          stage.setAttribute("role", "img");
          stage.setAttribute("aria-label", label || figure.means);
          const svg = HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true" }, stage);
          let text: string | null = null;
          const read = {
            get textContent() {
              return text;
            },
            set textContent(v: string | null) {
              text = v == null ? "" : String(v);
              setReadout(text);
            },
          };
          handle = figure.mount({ stage, svg, read }, figure.range[1]);
          if (text === null) read.textContent = "rest";
        };

        // Run the figure file unchanged, scoped so its top-level declarations can mount again later.
        const script = document.createElement("script");
        script.textContent = `(() => {\n${code}\n})();`;
        document.body.appendChild(script);
        script.remove();
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      handle?.destroy();
      stage.replaceChildren();
    };
  }, [src, label]);

  if (failed) return null;

  return (
    <div className={`relative ${className}`}>
      <div ref={stageRef} className="hairline-stage w-full" />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-2 top-1.5 font-mono text-[10.5px] tabular-nums text-muted-foreground"
      >
        {readout}
      </span>
    </div>
  );
}
