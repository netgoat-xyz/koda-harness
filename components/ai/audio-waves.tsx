"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export function AudioWaves({
  stream,
  active = true,
  bars = 32,
  className,
}: {
  stream?: MediaStream | null;
  active?: boolean;
  bars?: number;
  className?: string;
}) {
  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const frameRef = useRef<number>(0);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const dataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !active) {
      for (const bar of barRefs.current) {
        if (bar) bar.style.transform = "scaleY(0.18)";
      }
      return;
    }

    if (stream) {
      try {
        const Context =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const context = new Context();
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        source.connect(analyser);
        contextRef.current = context;
        analyserRef.current = analyser;
        dataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        analyserRef.current = null;
      }
    }

    let tick = 0;
    const paint = () => {
      tick += 1;
      const analyser = analyserRef.current;
      const data = dataRef.current;
      if (analyser && data) {
        analyser.getByteFrequencyData(data);
      }
      for (let index = 0; index < bars; index++) {
        const bar = barRefs.current[index];
        if (!bar) continue;
        let value: number;
        if (analyser && data) {
          const bucket = Math.floor((index / bars) * (data.length * 0.65));
          value = (data[bucket] ?? 0) / 255;
        } else {
          const wave =
            Math.sin(tick * 0.07 + index * 0.55) * 0.5 +
            Math.sin(tick * 0.11 + index * 0.22) * 0.35 +
            Math.sin(tick * 0.03 + index * 0.9) * 0.15;
          value = Math.abs(wave) * 0.72;
        }
        const shaped = Math.max(0.1, Math.min(1, value * 1.45));
        bar.style.transform = `scaleY(${shaped.toFixed(3)})`;
      }
      frameRef.current = window.requestAnimationFrame(paint);
    };
    frameRef.current = window.requestAnimationFrame(paint);

    return () => {
      window.cancelAnimationFrame(frameRef.current);
      analyserRef.current = null;
      contextRef.current?.close().catch(() => {});
      contextRef.current = null;
      dataRef.current = null;
    };
  }, [active, bars, stream]);

  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex h-16 w-full items-center justify-center gap-[3px] overflow-hidden",
        className,
      )}
    >
      {Array.from({ length: bars }).map((_, index) => (
        <span
          className={cn(
            "relative h-full w-[3px] origin-center rounded-full bg-linear-to-t from-info/40 via-info to-info-foreground/80 motion-reduce:scale-y-25 sm:w-[4px]",
            !active && "opacity-40",
          )}
          key={index}
          ref={(node) => {
            barRefs.current[index] = node;
          }}
        />
      ))}
    </div>
  );
}
