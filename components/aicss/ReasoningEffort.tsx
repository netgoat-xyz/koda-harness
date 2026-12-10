// components/ReasoningEffort.tsx
"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

export const EFFORT_STOPS = ["Low", "Medium", "High", "Extra High", "Max"] as const;

const MIN_TRACK = 120;
const HEIGHT = 32;
const RADIUS = HEIGHT / 2;
const BUMP_H = 20;
const REST_W = 27.2;
const DRAG_W = 34.6;
const REST_H = 27.2;
const EDGE_PAD = (HEIGHT - REST_H) / 4;

const LEFT_SHOULDER = 23.572;
/** Space from each glyph edge to the foot of the label shoulder. */
const TEXT_SIDE = 20;
/** How far the outer foot walks down the cap once it passes the crown. */
const PHI_MAX = 0.6;
const PHI_REACH = 36;

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Palette lives on the root as inline vars so SVG stops can resolve them. */
const PALETTE = {
  "--ss-shell": "color-mix(in srgb, var(--foreground) 5%, var(--popover))",
  "--ss-shell-2": "color-mix(in srgb, var(--foreground) 2%, var(--popover))",
} as CSSProperties;

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function centerFor(value: number, count: number, w: number) {
  const span = w - RADIUS * 2;
  return RADIUS + (value / (count - 1)) * span;
}

function easeOut(t: number) {
  return 1 - (1 - t) ** 3;
}

function plateauFor(textW: number) {
  return Math.max(8, textW + TEXT_SIDE * 2 - LEFT_SHOULDER * 2);
}

function smoothstep(t: number) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function capFoot(side: -1 | 1, phi: number, w: number) {
  const crown = side === -1 ? RADIUS : w - RADIUS;
  return {
    x: crown + side * RADIUS * Math.sin(phi),
    y: BUMP_H + RADIUS * (1 - Math.cos(phi)),
  };
}

function shellGeom(cx: number, plateauW: number, w: number) {
  const crownL = RADIUS;
  const crownR = w - RADIUS;
  let topL = cx - plateauW / 2;
  let topR = topL + plateauW;
  let phiL = 0;
  let phiR = 0;

  const overflowL = crownL - (topL - LEFT_SHOULDER);
  if (overflowL > 0) {
    phiL = PHI_MAX * smoothstep(overflowL / PHI_REACH);
    const foot = capFoot(-1, phiL, w);
    const minTopL = foot.x + LEFT_SHOULDER * Math.cos(phiL);
    if (topL < minTopL) {
      topR += minTopL - topL;
      topL = minTopL;
    }
  }

  const overflowR = topR + LEFT_SHOULDER - crownR;
  if (overflowR > 0) {
    phiR = PHI_MAX * smoothstep(overflowR / PHI_REACH);
    const foot = capFoot(1, phiR, w);
    const maxTopR = foot.x - LEFT_SHOULDER * Math.cos(phiR);
    if (topR > maxTopR) {
      topL -= topR - maxTopR;
      topR = maxTopR;
    }
  }

  // The tilted shoulder is shorter in x, which would pull the text onto the
  // outer edge. Grow the plateau inward by that loss and keep the label with it.
  const insetL = phiL > 0 ? LEFT_SHOULDER * (1 - Math.cos(phiL)) : 0;
  const insetR = phiR > 0 ? LEFT_SHOULDER * (1 - Math.cos(phiR)) : 0;
  topR += insetL;
  topL -= insetR;

  return { topL, topR, phiL, phiR, insetL, insetR };
}

/** Reference shoulder. phi tilts the foot onto the cap tangent; 0 is the flat scoop. */
function shoulderCmds(
  footX: number,
  footY: number,
  platX: number,
  platY: number,
  phi: number,
  dir: 1 | -1,
) {
  const xScale = Math.abs(platX - footX) / LEFT_SHOULDER;
  const yScale = Math.max(0.001, (footY - platY) / 20);
  const tangent = { x: dir * Math.cos(phi), y: -Math.sin(phi) };
  const map = (lx: number, ly: number) => ({
    x: footX + dir * lx * xScale,
    y: footY + (ly - 20) * yScale,
  });
  const h1 = 5.398 * xScale;
  const p0 = { x: footX, y: footY };
  const c1 = { x: footX + tangent.x * h1, y: footY + tangent.y * h1 };
  const c2 = map(10.012, 16.114);
  const p1 = map(10.93, 10.794);
  const c3 = map(11.916, 4.577);
  const c4 = map(17.277, 0);
  const p3 = { x: platX, y: platY };
  const fmt = (p: { x: number; y: number }) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
  if (dir === 1) return `C${fmt(c1)} ${fmt(c2)} ${fmt(p1)}C${fmt(c3)} ${fmt(c4)} ${fmt(p3)}`;
  return `C${fmt(c4)} ${fmt(c3)} ${fmt(p1)}C${fmt(c2)} ${fmt(c1)} ${fmt(p0)}`;
}

/** One outline: the pill, with the label shoulder grown out of its top edge. */
function shellPath(cx: number, open: number, plateauW: number, w: number) {
  const trackTop = BUMP_H;
  const trackBot = BUMP_H + HEIGHT;
  const crownL = RADIUS;
  const crownR = w - RADIUS;
  if (open < 0.012) {
    return `M${crownL} ${trackTop}H${crownR}A${RADIUS} ${RADIUS} 0 0 1 ${crownR} ${trackBot}H${crownL}A${RADIUS} ${RADIUS} 0 0 1 ${crownL} ${trackTop}Z`;
  }

  const bumpTop = BUMP_H * (1 - open);
  const { topL, topR, phiL, phiR } = shellGeom(cx, plateauW, w);
  const cmds = [`M${crownL} ${trackBot}`];

  if (phiL > 0.001) {
    const foot = capFoot(-1, phiL, w);
    cmds.push(`A${RADIUS} ${RADIUS} 0 0 1 ${foot.x.toFixed(2)} ${foot.y.toFixed(2)}`);
    cmds.push(shoulderCmds(foot.x, foot.y, topL, bumpTop, phiL, 1));
  } else {
    cmds.push(`A${RADIUS} ${RADIUS} 0 0 1 ${crownL} ${trackTop}`);
    const footL = topL - LEFT_SHOULDER;
    if (footL > crownL + 0.4) cmds.push(`H${footL.toFixed(2)}`);
    cmds.push(shoulderCmds(footL, trackTop, topL, bumpTop, 0, 1));
  }

  if (topR > topL + 0.4) cmds.push(`H${topR.toFixed(2)}`);

  if (phiR > 0.001) {
    const foot = capFoot(1, phiR, w);
    cmds.push(shoulderCmds(foot.x, foot.y, topR, bumpTop, phiR, -1));
    cmds.push(`A${RADIUS} ${RADIUS} 0 0 1 ${crownR} ${trackBot}`);
  } else {
    const footR = topR + LEFT_SHOULDER;
    cmds.push(shoulderCmds(footR, trackTop, topR, bumpTop, 0, -1));
    if (footR < crownR - 0.4) cmds.push(`H${crownR}`);
    cmds.push(`A${RADIUS} ${RADIUS} 0 0 1 ${crownR} ${trackBot}`);
  }

  cmds.push(`H${crownL}Z`);
  return cmds.join("");
}

type ReasoningEffortProps = {
  /** Controlled stop index. Omit to let the slider own its state. */
  value?: number;
  defaultValue?: number;
  /** Fires on release and on keyboard commits, with the snapped index. */
  onValueChange?: (value: number) => void;
  stops?: readonly string[];
  /** Optional muted prefix in the drag label, e.g. the model name. */
  model?: string;
  className?: string;
};

export function ReasoningEffort({
  value,
  defaultValue = 1,
  onValueChange,
  stops = EFFORT_STOPS,
  model,
  className,
}: ReasoningEffortProps) {
  const max = stops.length - 1;
  const controlled = value !== undefined;
  const [internal, setInternal] = useState(() => clamp(defaultValue, 0, max));
  const target = clamp(controlled ? value : internal, 0, max);

  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const displayRef = useRef(target);
  const openRef = useRef(0);
  const draggingRef = useRef(false);
  const [display, setDisplay] = useState(target);
  const [open, setOpen] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState(false);
  const [trackW, setTrackW] = useState(224);
  const [textW, setTextW] = useState(64);
  const plateauTarget = plateauFor(textW);
  const plateauRef = useRef(plateauTarget);
  const [plateauW, setPlateauW] = useState(plateauTarget);
  const revealRef = useRef(0);
  const [reveal, setReveal] = useState(0);
  const gradId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const w = Math.max(MIN_TRACK, trackW);

  // The pill stretches with its container; geometry follows the measured width.
  useIsoLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const read = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) setTrackW((p) => (Math.abs(width - p) > 0.5 ? width : p));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Open/close the bump, and settle the thumb onto `target` whenever the
  // drag ends OR the committed value changes (keyboard, parent state).
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const toOpen = dragging ? 1 : 0;
    const fromOpen = openRef.current;
    const fromValue = displayRef.current;
    if (reduce) {
      openRef.current = toOpen;
      setOpen(toOpen);
      if (!dragging) {
        displayRef.current = target;
        setDisplay(target);
      }
      return;
    }
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 220);
      const e = easeOut(t);
      const nextOpen = fromOpen + (toOpen - fromOpen) * e;
      openRef.current = nextOpen;
      setOpen(nextOpen);
      if (!dragging) {
        const nextValue = fromValue + (target - fromValue) * e;
        displayRef.current = nextValue;
        setDisplay(nextValue);
      }
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [dragging, target]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = plateauRef.current;
    const to = plateauTarget;
    if (reduce || Math.abs(to - from) < 0.3) {
      plateauRef.current = to;
      setPlateauW(to);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 90);
      const next = from + (to - from) * easeOut(t);
      plateauRef.current = next;
      setPlateauW(next);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [plateauTarget]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const to = dragging ? 1 : 0;
    const from = revealRef.current;
    if (reduce) {
      revealRef.current = to;
      setReveal(to);
      return;
    }
    const delay = dragging ? 85 : 0;
    const dur = dragging ? 132 : 90;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const elapsed = now - start - delay;
      if (elapsed < 0) {
        raf = requestAnimationFrame(step);
        return;
      }
      const t = Math.min(1, elapsed / dur);
      const next = from + (to - from) * easeOut(t);
      revealRef.current = next;
      setReveal(next);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [dragging]);

  const active = clamp(Math.round(display), 0, max);
  const level = stops[active];

  // Re-measure when the text changes, and again once Cal Sans finishes loading.
  useIsoLayoutEffect(() => {
    let alive = true;
    const measure = () => {
      if (!alive) return;
      const width = labelRef.current?.getBoundingClientRect().width ?? 0;
      if (width > 0) setTextW((p) => (Math.abs(width - p) > 0.4 ? width : p));
    };
    measure();
    document.fonts?.ready.then(measure);
    return () => {
      alive = false;
    };
  }, [level, model]);

  function notify(next: number) {
    if (!controlled) setInternal(next);
    onValueChange?.(next);
  }

  function valueFrom(clientX: number) {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return displayRef.current;
    const t = (clientX - rect.left - RADIUS) / (rect.width - RADIUS * 2);
    return clamp(t * max, 0, max);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    draggingRef.current = true;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* Pointer capture needs a trusted event. */
    }
    event.currentTarget.focus({ preventScroll: true });
    const v = valueFrom(event.clientX);
    displayRef.current = v;
    setDisplay(v);
    setDragging(true);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    const v = valueFrom(event.clientX);
    displayRef.current = v;
    setDisplay(v);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      /* Ignore when the event was not trusted. */
    }
    notify(clamp(Math.round(displayRef.current), 0, max));
    setDragging(false);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const current = Math.round(target);
    let next = current;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(max, current + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(0, current - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = max;
    else return;
    event.preventDefault();
    notify(next);
  }

  const center = centerFor(display, stops.length, w);
  const thumbW = REST_W + (DRAG_W - REST_W) * open;
  const thumbH = REST_H;
  let thumbLeft = center - thumbW / 2;
  let thumbRight = thumbLeft + thumbW;
  if (thumbLeft < EDGE_PAD) {
    thumbLeft = EDGE_PAD;
    thumbRight = thumbLeft + thumbW;
  }
  if (thumbRight > w - EDGE_PAD) {
    thumbRight = w - EDGE_PAD;
    thumbLeft = thumbRight - thumbW;
  }
  const fillW = Math.min(w, thumbRight + EDGE_PAD);
  const plateau = shellGeom(center, plateauW, w);
  const labelX =
    (plateau.topL + plateau.topR) / 2 + (plateau.insetL - plateau.insetR) / 2;

  return (
    <div
      ref={rootRef}
      className={`relative h-[52px] w-full select-none ${className ?? ""}`}
      style={PALETTE}
      data-dragging={dragging ? "true" : "false"}
    >
      <svg
        className="absolute inset-0 block h-full w-full overflow-visible"
        viewBox={`0 0 ${w} ${BUMP_H + HEIGHT}`}
        aria-hidden
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--ss-shell)" }} />
            <stop offset="1" style={{ stopColor: "var(--ss-shell-2)" }} />
          </linearGradient>
        </defs>
        <path
          d={shellPath(center, open, plateauW, w)}
          fill={`url(#${gradId})`}
          className={`transition-colors ${hover || dragging ? "stroke-ring/40" : "stroke-border"}`}
          strokeWidth="0.5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <div
        ref={labelRef}
        className="pointer-events-none absolute top-0 flex h-5 items-center justify-center whitespace-nowrap text-[11px] leading-none tracking-[0.01em]"
        style={{
          left: labelX,
          opacity: reveal,
          filter: reveal > 0.98 ? undefined : `blur(${((1 - reveal) * 3).toFixed(2)}px)`,
          transform: `translate(-50%, ${3 * (1 - open)}px)`,
        }}
      >
        <span className="inline-flex items-baseline gap-1">
          {model && (
            <span className="font-medium text-muted-foreground">{model}</span>
          )}
          <span
            key={level}
            ref={(el) => {
              if (!el) return;
              if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
              el.animate(
                [
                  { opacity: 0, transform: "translateY(4px)", filter: "blur(2px)" },
                  { opacity: 1, transform: "translateY(0)", filter: "blur(0px)" },
                ],
                { duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
              );
            }}
            className="font-semibold text-foreground"
          >
            {level}
          </span>
        </span>
      </div>

      <div
        ref={trackRef}
        className={`group absolute left-0 top-5 h-8 w-full touch-none rounded-[16px] outline-none focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
        role="slider"
        tabIndex={0}
        aria-label="Reasoning effort"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={active}
        aria-valuetext={model ? `${model} ${level}` : level}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onKeyDown={onKeyDown}
      >
        <div
          className="pointer-events-none absolute left-0 top-0 h-full rounded-full bg-foreground/25"
          style={{ width: fillW }}
        />
        <div
          className="pointer-events-none absolute top-1/2 rounded-full border border-background/10 bg-foreground shadow-[0_1px_2px_rgb(0_0_0/0.25),0_0_0_0.5px_rgb(0_0_0/0.08)] transition-shadow group-hover:ring-2 group-hover:ring-foreground/10"
          style={{
            left: thumbLeft,
            width: thumbW,
            height: thumbH,
            marginTop: -thumbH / 2,
          }}
        />
        {stops.map((label, index) => {
          const x = centerFor(index, stops.length, w);
          const onThumb = x >= thumbLeft + 0.5 && x <= thumbRight - 0.5;
          const passed = x < thumbLeft - 0.5;
          return (
            <span
              key={label}
              className={`pointer-events-none absolute top-1/2 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-100 ${
                onThumb
                  ? "bg-background opacity-90"
                  : passed
                    ? "bg-background/60"
                    : index === active
                      ? "bg-foreground opacity-90"
                      : "bg-muted-foreground opacity-60"
              }`}
              style={{ left: x, height: 4.8 + (4.8 * index) / max }}
            />
          );
        })}
      </div>
    </div>
  );
}