# Koda — landing page

## Brief
- Subject: Koda, a hosted AI workspace staffed by a crew of small agents (chat, agents, artifacts, memories, workflows).
- Audience: developers and teams evaluating an agent workspace; the page's job is to make them open `/app`.
- Assets: the product's own procedural agent avatars (`open-bot-avatar`), the coss component system, Clash Display / Inter / JetBrains Mono.
- Language: English. Constraint: lives inside the existing Next.js app at `/`; must not disturb `/app`.
- References (Mobbin): Greptile + Heron AI (technical-sheet heroes), Retool (left editorial headline), Sequence / Ditto / Wild (numbered step rails), Obys-style index lists.

## Concept card
```
Idea:        Koda's landing is an engineering specimen sheet for your agent crew: the workspace documented like a field manual, the agents drawn as annotated figures.
Metaphor:    a drafting table / field manual — graph paper, sheet numbers, figure callouts, dimension lines, a parts index.
Signature:   the hero "specimen": the lead agent rendered large with live eyes, mono annotation callouts and dimension lines that draw in on load; the crew below is a parts index.
Emotion:     precise, confident, a little playful — "these little guys are real, documented, and work for me."
Motion verb: settle like paper, stamp like a sheet — crisp line-mask reveals and short snaps, no floaty drift.
Screenshot:  graph-paper hero, mega Clash headline left, the lead agent as an annotated specimen right with coral callout ticks.
```
Chosen over a generic SaaS hero because the crew-as-specimens is Koda-specific; the technical-sheet rule system drives layout (sheets, index, rails), type (grotesk + mono data), color (paper + one signal + crew color) and copy (FIG / SHEET / parts).

Territories considered: A "shift board" (process, dark) — stole its live task ticker + status dots; B "specimen sheet" (material/technical) — chosen; C "one sentence" (formal) — too thin for a product.

## Art direction
- Palette (cool paper, NOT warm cream; grotesk, NOT serif — avoids the cream/terracotta tell):
  - ground `#f1f1ee`, ink `#141412`, muted `#63635e` (AA on ground), line `rgb(20 20 18 / 0.14)`,
  - signal `#ff4d24` (coral, used rarely: the word "staffed", callout ticks, status dots, focus),
  - crew color = the avatars' own rose/green/amber/violet/teal (the only other saturation).
  - Light landing (showroom) vs the dark app (workspace) is a motivated contrast.
- Type: Clash Display (display 600/700, tracking -0.035em, lh 0.9) + Inter (body 16-18/1.55) + JetBrains Mono (sheet labels, coordinates, data 11-13px).
- Grid: 12 col, fluid gutter, hang from col 1 / col 7; four-corner frame (mark top-left, nav top-right, meta bottom).
- Shape: one radius rule `--radius: 2px` (crisp drafting); CTAs are full-round pills (Greptile/Heron black pills).
- Motion: one clock (GSAP ticker drives Lenis + ScrollTrigger). ease = expo.out / smooth-out. Line-mask headline reveals, short snap reveals, task ticker marquee, pointer parallax on the specimen. Stagger 40-80ms.
- Reduced motion: native scroll, no reveals/parallax/ticker motion, all content fully visible.

## Composition (a different layout family per section)
1. Header — four-corner frame: mark + name left, nav + CTA right; hairline bottom; paper blur.
2. Hero — split frame / asymmetric pair: left sheet label + mega headline + sub + CTAs + meta; right the specimen (lead agent + SVG callouts + dimension lines) on graph paper.
3. Ticker — full-bleed mono marquee of the crew's current tasks (the "shift board" steal).
4. Crew — index list: "SHEET 01 · THE CREW", full-width rows (avatar / role·name / one-liner / status + mono spec), hover lift + coral tick.
5. Workflow — sticky narrative: "SHEET 02 · HOW WORK MOVES", sticky numbered rail (01 Ask / 02 Route / 03 Do / 04 Remember) left, scrolling real previews right (live ChatDemo, artifact records, memory records).
6. Memory — statement + records: "SHEET 03 · MEMORY", large statement + plain memory record cards with mono ids.
7. CTA — poster: mega "Your crew is waiting." + gathered crew + CTA + command line.
8. Footer — finale: giant KODA wordmark, real links, mono colophon.

## Genericness test
A generic model ships a centered hero over a gradient + three equal cards + purple glow. Changed: light graph-paper specimen hero (asymmetric), parts-index crew, sticky numbered workflow rail, record-card memory, poster footer; one coral signal + crew color instead of a gradient; grotesk + mono instead of serif. No fake logos or metrics (trust strip replaced by the honest crew index).

## Self-score target
Design 8 (every frame composed, type as image, varied rhythm), Usability 8 (instant orientation, composed mobile, reduced motion complete), Creativity 8 (specimen concept drives layout/motion/signature), Content 7 (specific copy, honest procedural imagery). Raise most with real product screenshots in the workflow rail.
