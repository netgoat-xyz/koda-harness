"use client";

import { crew } from "@/lib/landing-content";
import { LeadAgent } from "./avatars";

const lead = crew.find((c) => c.id === "nova")!;

/**
 * The signature figure: the lead agent drawn as an annotated specimen on
 * drafting paper. Live eyes follow the pointer; callouts and dimension lines
 * frame it like a field-manual plate.
 */
export function Specimen() {
  return (
    <figure className="l-specimen graph" data-reveal="scale">
      <span className="spec-corner tl" aria-hidden="true" />
      <span className="spec-corner tr" aria-hidden="true" />
      <span className="spec-corner bl" aria-hidden="true" />
      <span className="spec-corner br" aria-hidden="true" />

      <figcaption className="flex items-center justify-between font-mono text-[0.66rem] uppercase tracking-[0.14em] text-muted-foreground">
        <span>Fig. 01 — Lead agent</span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--sig)]" />
          On shift
        </span>
      </figcaption>

      <div className="l-specimen-stage" data-parallax="0.05">
        <LeadAgent member={lead} size={210} />

        <span className="spec-callout" style={{ left: 0, top: "18%" }}>
          Optics / follow pointer
        </span>
        <span className="spec-callout" style={{ right: 0, top: "8%" }}>
          Role / chief of staff
        </span>
        <span className="spec-callout" style={{ right: 0, bottom: "16%" }}>
          Memory / persistent
        </span>

        <span className="spec-dim" style={{ left: "50%", bottom: 0, transform: "translateX(-50%)" }}>
          Ø 210 px
        </span>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-border pt-3 font-mono text-[0.64rem] uppercase tracking-[0.12em] text-muted-foreground">
        <span>{lead.name} · {lead.role}</span>
        <span>X 076 / Y 044</span>
      </div>
    </figure>
  );
}
