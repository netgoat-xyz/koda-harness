import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import "./landing.css";
import { LandingMotion } from "@/components/landing/LandingMotion";
import { HeroCrew } from "@/components/landing/HeroCrew";
import { ChatDemo } from "@/components/landing/ChatDemo";
import { AgentGlyph } from "@/components/landing/avatars";
import { artifacts, chapters, crew, marquee, memories, nav, site } from "@/lib/landing-content";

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
        <Link className="l-btn l-btn-primary l-btn-sm" href="/app" data-magnetic="0.2">
          Open the workspace
        </Link>
      </header>

      <main id="main">
        {/* Hero */}
        <section className="l-hero">
          <HeroCrew />
          <div className="l-hero-inner">
            <p className="l-eyebrow" data-reveal="fade" data-intro>Your workspace, staffed</p>
            <h1 className="l-title" data-split="lines" data-intro>
              Hire a crew of <em>little agents.</em>
            </h1>
            <p className="l-sub" data-reveal="up" data-intro data-delay="0.35">
              Koda is a hosted workspace where small, capable agents chat, build,
              review and remember alongside you. Your work is saved securely and
              ready when you return.
            </p>
            <div className="l-cta-row" data-reveal="up" data-intro data-delay="0.5">
              <Link className="l-btn l-btn-primary" href="/app" data-magnetic="0.25">
                Meet the crew <ArrowUpRight aria-hidden="true" size={18} />
              </Link>
              <a className="l-btn l-btn-ghost" href="#how" data-magnetic="0.2">See how it works</a>
            </div>
            <div className="l-crew-mobile" aria-hidden="true">
              {crew.slice(0, 5).map((m) => (
                <AgentGlyph key={m.id} member={m} size={52} />
              ))}
            </div>
            <dl className="l-hero-meta" data-reveal="fade" data-intro data-delay="0.65">
              <div><dt>Agents</dt><dd><b>Yours to build</b></dd></div>
              <div><dt>Storage</dt><dd><b>Hosted</b></dd></div>
              <div><dt>Setup</dt><dd><b>One command</b></dd></div>
            </dl>
          </div>
          <p className="l-scrollcue" aria-hidden="true">Scroll</p>
        </section>

        {/* Marquee */}
        <div className="l-marquee" aria-hidden="true">
          <div className="marquee-track" data-marquee>
            {[0, 1].map((half) => (
              <span key={half}>
                {marquee.map((m) => (
                  <span key={m}>{m} <i>✳</i></span>
                ))}
              </span>
            ))}
          </div>
        </div>

        {/* Crew */}
        <section className="l-section" id="crew">
          <div className="l-section-head">
            <div>
              <p className="l-index" data-reveal="fade">The crew</p>
              <h2 className="l-h2" data-split="lines">Eight specialists, one sidebar.</h2>
            </div>
          </div>
          <div className="l-crewlist">
            {crew.map((member, i) => (
              <div className="crew-row" key={member.id} data-reveal="up" data-delay={String(i * 0.05)}>
                <AgentGlyph member={member} size={44} />
                <div>
                  <h3>{member.role} · {member.name}</h3>
                  <p>{member.line}</p>
                </div>
                <span className="crew-status">{member.status}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Chapters */}
        <section className="l-section" id="how">
          <div className="l-section-head">
            <div>
              <p className="l-index" data-reveal="fade">How it works</p>
              <h2 className="l-h2" data-split="lines">A workspace that does the work.</h2>
            </div>
          </div>

          {chapters.map((chapter) => (
            <article className="l-chapter" key={chapter.index}>
              <div className="chapter-text">
                <p className="chapter-index" data-reveal="fade">{chapter.index}</p>
                <h3 data-reveal="up">{chapter.title}</h3>
                <p data-reveal="up" data-delay="0.1">{chapter.body}</p>
              </div>
              <div className="chapter-visual" data-reveal="scale">
                {chapter.kind === "chat" && <ChatDemo />}
                {chapter.kind === "agents" && (
                  <>
                    <div className="flex items-end gap-4">
                      {crew.slice(0, 5).map((m) => (
                        <AgentGlyph key={m.id} member={m} size={64} />
                      ))}
                    </div>
                    <div className="agent-chips">
                      {crew.slice(0, 6).map((m) => (
                        <span className="agent-chip" key={m.id}>
                          <AgentGlyph member={m} size={22} /> {m.name} · {m.role}
                        </span>
                      ))}
                    </div>
                  </>
                )}
                {chapter.kind === "artifacts" && (
                  <>
                    {artifacts.map((a) => (
                      <div className="artifact-card" key={a.title}>
                        <div>
                          <b>{a.title}</b>
                          <small>{a.meta}</small>
                        </div>
                        <span className="artifact-kind">{a.kind}</span>
                      </div>
                    ))}
                  </>
                )}
                {chapter.kind === "memories" && (
                  <>
                    {memories.map((m, i) => (
                      <div className="memory-card" key={m}>
                        <small>Memory {String(i + 1).padStart(2, "0")}</small>
                        {m}
                      </div>
                    ))}
                  </>
                )}
              </div>
            </article>
          ))}
        </section>

        {/* Memory band */}
        <section className="l-memory" id="memory">
          <div className="l-memory-inner">
            <div>
              <p className="l-index" data-reveal="fade">Memory</p>
              <h2 className="l-h2" data-split="lines">It remembers. You stay in control.</h2>
              <p className="l-lede" data-reveal="up">
                Every preference is a plain record you can read, edit or delete.
                No hidden profile, no surprise training. Just a crew that gets better.
              </p>
            </div>
            <div className="memory-stack">
              {memories.map((m, i) => (
                <div className="memory-card" key={m} data-parallax={String(0.06 + i * 0.05)}>
                  <small>Saved memory</small>
                  {m}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="l-cta">
          <div className="l-cta-crew" aria-hidden="true">
            {crew.slice(0, 6).map((m, i) => (
              <span className="crew-float" key={m.id} style={{ animationDelay: `${i * 0.4}s` }}>
                <AgentGlyph member={m} size={i === 2 ? 72 : 52} />
              </span>
            ))}
          </div>
          <h2 className="l-h2" data-split="lines">Your crew is waiting.</h2>
          <div data-reveal="up">
            <Link className="l-btn l-btn-primary" href="/app" data-magnetic="0.25">
              Open the workspace <ArrowUpRight aria-hidden="true" size={18} />
            </Link>
          </div>
          <p className="l-command" data-reveal="fade">
            <b>$</b> bun run dev <span aria-hidden="true">·</span> localhost:3000
          </p>
        </section>
      </main>

      <footer className="l-footer">
        <span>© 2026 {site.name}. A hosted agent workspace.</span>
        <span>
          <Link href="/app">Workspace</Link> · <a href="#crew">Crew</a> · <a href="#memory">Memory</a>
        </span>
      </footer>

      <LandingMotion />
    </div>
  );
}
