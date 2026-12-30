# Design-to-Code Visual Parity Loop (`EXPERIMENTAL` — Feature-Flagged)

> Active ONLY when `experimental_features.visual_parity_loop: true` in `.harness/project-manifest.yaml` OR when `.harness/design-refs/` contains reference assets for the target screen. Does **not** create a new pillar.

1. **Chat-First Reference Intake (`.harness/design-refs/`):** Accept raster mockups (`PNG`/`JPG`/`WebP`) and interactive `HTML` prototypes. When the operator pastes or attaches visual references in chat, the Orchestrator saves them into `.harness/design-refs/<screen-slug>.<ext>` before delegating via `harness-delegate.mjs`.
2. **Hybrid Visual Parity & Circuit-Breaker (`max_visual_rounds: 3`):**
   - `development-specialist` implements the screen matching `.harness/design-refs/` and captures Playwright screenshots (`desktop` + `mobile`).
   - Generate numeric visual diff/overlay (e.g. `pixelmatch`) when feasible as supporting evidence (never sole blind blocker).
   - `review-specialist` (`fresh_adversarial`) critiques reference vs. live render across **Structure & Hierarchy**, **Visual Tokens & WCAG 2.2 AA**, **States & Responsiveness**, and **Copy & Surface Hygiene**.
   - Escalate to the operator with side-by-side captures after `3` rounds if parity is not reached.
3. **Viewport Derivation:** When only a desktop mockup is supplied, derive mobile responsively unless the operator explicitly defers mobile design.
