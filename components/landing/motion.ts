"use client";

// Scoped motion engine for the landing page: one clock (GSAP ticker drives Lenis +
// ScrollTrigger), declarative reveals/parallax, magnetic buttons and a velocity marquee.
// Everything is reverted on unmount so navigating to /app leaves no scroll loop behind.
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const touch = () => matchMedia("(hover: none), (pointer: coarse)").matches;
const easeOut = "expo.out";

export function initLandingMotion(): () => void {
  const html = document.documentElement;
  html.classList.add("js");
  html.classList.toggle("motion", !reduced());
  if (reduced()) return () => {};

  const lenis = new Lenis({ lerp: 0.1, anchors: true, touchMultiplier: 1.2 });
  lenis.on("scroll", ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  const ctx = gsap.context(() => {
    const intro = gsap.timeline({ paused: true });

    document.querySelectorAll<HTMLElement>("[data-split]").forEach((el) => {
      const type = (el.dataset.split || "lines") as "lines" | "words" | "chars";
      const isIntro = el.hasAttribute("data-intro");
      const delay = parseFloat(el.dataset.delay || "0");
      const state = { done: false, tween: undefined as gsap.core.Tween | undefined };
      SplitText.create(el, {
        type: type === "lines" ? "lines" : `lines,${type}`,
        mask: "lines",
        autoSplit: true,
        linesClass: "split-line",
        onSplit(self) {
          gsap.set(el, { visibility: "visible" });
          if (state.done) return;
          const targets = type === "lines" ? self.lines : type === "words" ? self.words : self.chars;
          state.tween = gsap.from(targets, {
            yPercent: 110,
            rotate: type === "chars" ? 0 : 2,
            duration: type === "lines" ? 1.2 : 1,
            stagger: type === "lines" ? 0.08 : 0.035,
            ease: easeOut,
            delay,
            paused: isIntro,
            onComplete: () => {
              state.done = true;
            },
            scrollTrigger: isIntro ? undefined : { trigger: el, start: "top 88%", once: true },
          });
          return state.tween;
        },
      });
      if (isIntro) intro.add(() => state.tween?.play(), 0);
    });

    document.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => {
      const kind = el.dataset.reveal || "up";
      const isIntro = el.hasAttribute("data-intro");
      const delay = parseFloat(el.dataset.delay || "0");
      const from: gsap.TweenVars =
        kind === "fade"
          ? { autoAlpha: 0 }
          : kind === "clip"
            ? { clipPath: "inset(100% 0% 0% 0%)", autoAlpha: 1 }
            : kind === "scale"
              ? { scale: 1.15, clipPath: "inset(12% 12% 12% 12%)", autoAlpha: 1 }
              : { y: 48, autoAlpha: 0 };
      const to: gsap.TweenVars =
        kind === "clip" || kind === "scale" ? { clipPath: "inset(0% 0% 0% 0%)", scale: 1 } : {};
      gsap.set(el, { visibility: "visible" });
      const tween = gsap.fromTo(el, from, {
        ...to,
        y: 0,
        autoAlpha: 1,
        duration: kind === "fade" ? 1 : 1.3,
        ease: easeOut,
        delay,
        paused: isIntro,
        scrollTrigger: isIntro ? undefined : { trigger: el, start: "top 90%", once: true },
      });
      if (isIntro) intro.add(() => tween.play(), 0);
    });

    document.querySelectorAll<HTMLElement>("[data-parallax]").forEach((el) => {
      const amount = parseFloat(el.dataset.parallax || "0.15");
      gsap.fromTo(el, { yPercent: -amount * 100 }, {
        yPercent: amount * 100,
        ease: "none",
        scrollTrigger: { trigger: el.parentElement || el, start: "top bottom", end: "bottom top", scrub: true },
      });
    });

    if (!touch()) {
      document.querySelectorAll<HTMLElement>("[data-magnetic]").forEach((el) => {
        const strength = parseFloat(el.dataset.magnetic || "0.3");
        const x = gsap.quickTo(el, "x", { duration: 0.6, ease: "power3.out" });
        const y = gsap.quickTo(el, "y", { duration: 0.6, ease: "power3.out" });
        const move = (e: PointerEvent) => {
          const r = el.getBoundingClientRect();
          x((e.clientX - (r.left + r.width / 2)) * strength);
          y((e.clientY - (r.top + r.height / 2)) * strength);
        };
        const leave = () => {
          x(0);
          y(0);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerleave", leave);
      });
    }

    const track = document.querySelector<HTMLElement>("[data-marquee]");
    if (track) {
      const loop = gsap.to(track, { xPercent: -50, ease: "none", duration: 26, repeat: -1 });
      lenis.on("scroll", (l: Lenis) => {
        const dir = l.velocity < 0 ? -1 : 1;
        gsap.to(loop, {
          timeScale: dir * (1 + Math.min(Math.abs(l.velocity) / 8, 4)),
          duration: 0.4,
          overwrite: true,
        });
      });
    }

    intro.play();
    requestAnimationFrame(() => ScrollTrigger.refresh());
  });

  return () => {
    ctx.revert();
    gsap.ticker.remove(tick);
    lenis.destroy();
    ScrollTrigger.getAll().forEach((t) => t.kill());
    html.classList.remove("motion");
  };
}
