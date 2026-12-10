import Link from "next/link";
import "./landing.css";
import { AgentGlyph } from "@/components/landing/avatars";
import { crew } from "@/lib/landing-content";

export default function NotFound() {
  return (
    <div className="landing">
      <main className="l-404">
        <div>
          <div className="flex justify-center mb-6" aria-hidden="true">
            <AgentGlyph member={crew[3]} size={96} />
          </div>
          <p className="l-index">404</p>
          <h1 className="l-title">This page wandered off.</h1>
          <p className="l-sub" style={{ marginInline: "auto" }}>
            Verity looked everywhere. The page you want is not here, but the crew is.
          </p>
          <div className="l-cta-row" style={{ justifyContent: "center" }}>
            <Link className="l-btn l-btn-primary" href="/">Back home</Link>
            <Link className="l-btn l-btn-ghost" href="/app">Open the workspace</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
