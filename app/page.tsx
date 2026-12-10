import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import "./landing.css";
import { LandingMotion } from "@/components/landing/LandingMotion";
import { Specimen } from "@/components/landing/Specimen";
import { ChatDemo } from "@/components/landing/ChatDemo";
import { AgentGlyph } from "@/components/landing/avatars";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { artifacts, crew, memories, nav, site } from "@/lib/landing-content";

const steps = [
  { title: "Ask once", body: "One composer reaches the whole crew. Say what you need in plain words." },
  { title: "Route to the right specialist", body: "The chief of staff hands the work to the agent whose role owns it." },
  { title: "Do the work", body: "Agents chat, build and review with tools, and leave the result as an artifact." },
  { title: "Remember what matters", body: "Preferences and decisions become plain records you can read, edit or delete." },
];

const ticker = [
  "Nova · aligning the crew",
  "Quinn · reviewing a diff",
  "Taylor · shipping the interface",
  "Verity · clearing the small things",
  "Pavel · tuning the models",
  "Luna · looking after users",
];

export default function Landing() {
  return (
    <div className="landing">
      <a className="l-skip" href="#main">Skip to content</a>

      <header className="l-nav">
        <Link className="l-logo" href="/" aria-label="Koda home">
          <span className="l-logo-mark" aria-hidden="true">K</span>
          Koda
        </Link>
        <nav className="l-nav-links" aria-label="Primary">
          {nav.map((n) => (
            <a key={n.href} href={n.href}>{n.label}</a>
          ))}
        </nav>
        <Button className="rounded-full" render={<Link href="/app" />} size="sm">
          Open workspace
        </Button>
      </header>

      <main id="main">
        {/* Hero — split frame: statement left, specimen right */}
        <section className="l-hero">
          <div>
            <p className="l-sheet-label" data-reveal="fade" data-intro>Field manual · your workspace</p>
            <h1 className="l-h1 mt-5" data-split="lines" data-intro>
              Your workspace, <em>staffed.</em>
            </h1>
            <p className="l-lede mt-6" data-reveal="up" data-intro data-delay="0.3">
              Koda is a hosted workspace where a crew of small agents chat, build,
              review and remember alongside you. Every answer leaves a record, and
              every preference is yours to keep.
            </p>
            <div className="mt-8 flex flex-wrap gap-3" data-reveal="up" data-intro data-delay="0.45">
              <Button className="rounded-full" render={<Link href="/app" />} size="lg">
                Meet the crew <ArrowUpRight aria-hidden="true" />
              </Button>
              <Button className="rounded-full" render={<a href="#workflow" />} size="lg" variant="outline">
                See how work moves
              </Button>
            </div>
            <dl className="l-hero-meta" data-reveal="fade" data-intro data-delay="0.6">
              <div><dt>Agents</dt><dd><b>Yours to build</b></dd></div>
              <div><dt>Records</dt><dd><b>Hosted</b></dd></div>
              <div><dt>Setup</dt><dd><b>One command</b></dd></div>
            </dl>
          </div>
          <Specimen />
        </section>

        {/* Ticker — the crew's current work */}
        <div className="l-ticker" aria-hidden="true">
          <div className="ticker-track" data-marquee>
            {[0, 1].map((half) => (
              <span key={half}>
                {ticker.map((t) => (
                  <span key={t}>{t} <i>✳</i></span>
                ))}
              </span>
            ))}
          </div>
        </div>

        {/* Sheet 01 — crew index */}
        <section className="l-section" id="crew">
          <div className="l-section-head">
            <p className="l-sheet-label" data-reveal="fade">Sheet 01 · The crew</p>
            <h2 className="l-h2 mt-3" data-split="lines">Eight specialists, one sidebar.</h2>
          </div>
          <div className="l-index">
            {crew.map((member, i) => (
              <div className="crew-row" key={member.id} data-reveal="up" data-delay={String(i * 0.04)}>
                <AgentGlyph member={member} size={44} />
                <div>
                  <h3>{member.role} · {member.name}</h3>
                  <p>{member.line}</p>
                </div>
                <span className="crew-spec">{member.status}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Sheet 02 — sticky workflow rail */}
        <section className="l-section" id="workflow">
          <div className="l-section-head">
            <p className="l-sheet-label" data-reveal="fade">Sheet 02 · How work moves</p>
            <h2 className="l-h2 mt-3" data-split="lines">Ask once. The crew does the rest.</h2>
          </div>
          <div className="l-rail">
            <div className="l-rail-steps">
              {steps.map((s, i) => (
                <div className="rail-step" key={s.title} data-reveal="up" data-delay={String(i * 0.05)}>
                  <span className="rail-num">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <h3>{s.title}</h3>
                    <p>{s.body}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="l-rail-visuals">
              <Card className="p-5" data-reveal="up">
                <p className="record-id mb-3">Live · the composer</p>
                <ChatDemo />
              </Card>
              <div className="grid gap-4 sm:grid-cols-2">
                <Card className="p-5" data-reveal="up">
                  <p className="record-id mb-3">Artifacts left behind</p>
                  <div className="flex flex-col gap-2.5">
                    {artifacts.map((a) => (
                      <div className="flex items-center justify-between gap-3" key={a.title}>
                        <div>
                          <p className="text-[0.9rem] font-medium">{a.title}</p>
                          <p className="record-id mt-0.5">{a.meta}</p>
                        </div>
                        <Badge className="font-mono uppercase tracking-[0.08em]" size="sm" variant="outline">{a.kind}</Badge>
                      </div>
                    ))}
                  </div>
                </Card>
                <Card className="p-5" data-reveal="up" data-delay="0.08">
                  <p className="record-id mb-3">Memory, in plain records</p>
                  <div className="flex flex-col gap-2.5">
                    {memories.map((m, i) => (
                      <div className="flex gap-3" key={m}>
                        <span className="record-id shrink-0">{String(i + 1).padStart(2, "0")}</span>
                        <p className="text-[0.9rem]">{m}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </div>
          </div>
        </section>

        {/* Sheet 03 — memory ledger */}
        <section className="l-section" id="memory">
          <div className="l-section-head">
            <p className="l-sheet-label" data-reveal="fade">Sheet 03 · Memory</p>
            <h2 className="l-h2 mt-3" data-split="lines">It remembers. You stay in control.</h2>
            <p className="l-lede mt-4" data-reveal="up">
              Every preference is a plain record you can read, edit or delete.
              No hidden profile, no surprise training. Just a crew that gets better.
            </p>
          </div>
          <Card className="gap-0 divide-y p-0" data-reveal="up">
            {memories.map((m, i) => (
              <div className="grid gap-2 p-5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-6" key={m}>
                <span className="record-id">Rec {String(i + 1).padStart(3, "0")}</span>
                <p className="text-[0.95rem]">{m}</p>
              </div>
            ))}
          </Card>
        </section>

        {/* Poster CTA */}
        <section className="l-poster">
          <div className="l-poster-crew" aria-hidden="true">
            {crew.slice(0, 6).map((m, i) => (
              <AgentGlyph key={m.id} member={m} size={i === 2 ? 72 : 52} />
            ))}
          </div>
          <h2 className="l-h2" data-split="lines">Your crew is waiting.</h2>
          <div className="mt-8" data-reveal="up">
            <Button className="rounded-full" render={<Link href="/app" />} size="lg">
              Open the workspace <ArrowUpRight aria-hidden="true" />
            </Button>
          </div>
          <p className="l-command" data-reveal="fade">
            <b>$</b> bun run dev <span aria-hidden="true">·</span> localhost:3000
          </p>
        </section>
      </main>

      <footer className="l-footer">
        <p className="l-wordmark" aria-hidden="true">KODA</p>
        <div className="l-footer-meta">
          <span>© 2026 {site.name}. A hosted agent workspace.</span>
          <span>
            <Link href="/app">Workspace</Link> · <a href="#crew">Crew</a> · <a href="#memory">Memory</a>
          </span>
        </div>
      </footer>

      <LandingMotion />
    </div>
  );
}
