# Carule UI Design & Interactive Orchestration Plan (Excalidraw-Aligned)

> **Status:** Implemented (Phases 1–4 Complete, including `WorkerPagePreview`, `BrowserWatchPanel` with `Take over`, `EndSummaryCard` with `Save as Skill`, `RunsDrawer`, and 2-column `Recording` visual replay).  
> **Scope:** Aligns Carule's Multitasking & Multi-Agent UI directly with your Excalidraw blueprint (`Separate Execution`, `Parallel Execution`, `Coordinated Execution`, `watch → Browser`, `... Menu`, and the `Antigravity-style Prompt Bar`) while honoring Carule's monochrome lifted-graphite theme.

---

## 1. Review of Your Excalidraw UI Blueprint

Your Excalidraw layout is **significantly cleaner and better suited for an agentic browser** than generic node-wiring tools because every worker is represented as a **visual Mini-Browser Card** rather than an abstract box:

### What Works Exceptionally Well
1. **Consistent Agent Card Anatomy (`Live running`):**
   * **Top pill (`state`):** Shows live worker status (`Processing`, `Searching`, `Waiting`, `Resume`, `Done`).
   * **Center Mini-Browser Window:** Shows a live visual preview (address bar + page surface + active status dot) so you can see at a glance what each agent is doing.
   * **Bottom pill (`prompting`):** Displays the active sub-prompt assigned to that worker.
   * **Bottom Controls (`watch` + `...` Menu):** Keeps advanced controls hidden until clicked, leaving the screen calm and uncluttered.
2. **Three Clear Execution Topologies:**
   * **Separate Execution:** Independent agent cards running side-by-side in isolation above the prompt bar, converging to an **End Summary**.
   * **Parallel Execution:** Concurrent worker cards executing simultaneously and merging into **End Summary Agent**.
   * **Coordinated Execution:** A top **Orchestrator Agent** with bidirectional coordination links (`↔`) managing 2–4+ worker cards, then synthesizing into **End Summary Agent**.
3. **Progressive `watch` → Live Browser (`Component full view`):**
   * Clicking **`watch`** on any card expands the **Live Browser Panel** right alongside it so you can inspect or manually take over that worker's session.
4. **Compact `...` Action Menu (`Sample buttons`):**
   * Clicking **`...`** opens a clean 5-item menu: **`Stop / Start`**, **`Plan of action`**, **`Tokens used`**, **`Recording`** *(trace/replay)*, and **`Logs`**.
5. **Bottom Antigravity-Style Prompt Bar:**
   * One clean unified prompt composer anchored at the bottom—no manual URL or stage forms.

### 3 Refinements Recommended Before Building
1. **Live Mini-Preview Handling (`X-Frame-Options` Reality):**
   * Sites like GitHub, Gmail, and Google Docs block `<iframe>` embedding.
   * **Solution:** In Electron/Playwright live mode, render periodic `capturePage()` thumbnails inside each card's mini-browser window; in Simulation mode, render a crisp **live miniature page/activity preview** inside the card. Clicking **`watch`** opens the full interactive view (or switches cleanly to a native Electron `BrowserView` tab if embed-blocked).
2. **Integrating HITL Guardrails (`GuardrailModal`) into `waiting` State:**
   * When a worker hits a sensitive mutation, CAPTCHA, or SSRF block, its `state` pill switches cleanly to `Waiting (HITL)` and clicking the card or `watch` opens `GuardrailModal`.
3. **Label Polish & Monochrome Theme Consistency:**
   * Normalize labels (`Separate Execution`, `Coordinated Execution`, `End Summary Agent`, `Processing`, `Recording`), and style all cards, connectors, and active states strictly with Carule's monochrome lifted-graphite tokens (`--surface`, `--surface-2`, `--chrome-border`, `--text`, `--attention` — zero green).

---

## 2. Target Visual Layout Structure

### 2.1 Standby State (Default Clean Screen)
* Clean monochrome dot-grid workspace with **zero visual noise**.
* Top minimal bar: `CaruleMark` + **Multi-Agent Screen** + subtle mode indicator (`Standby` / `Separate` / `Parallel` / `Coordinated`) + `History`.
* Center: Calm empty state with subtle dashed ghost card outline + **3 clickable single-prompt starters**.
* Bottom: **Pixel-perfect Antigravity-style Prompt Bar** (textarea, Space pill, Model pill, `↑` send button).

### 2.2 Active Execution Layout (Driven by One Prompt)
1. **Top Orchestrator Node *(shown automatically for Coordinated Execution)*:**
   * Displays the user's single goal + coordination status, with bidirectional SVG connector lines (`↔`) down to active worker cards.
2. **Horizontal Row / Responsive Grid of Agent Cards (2 to 5+ cards):**
   * Each card strictly follows your Excalidraw anatomy:
     * **Top:** `state` pill (`Processing` / `Searching` / `Waiting` / `Resume` / `Done`)
     * **Middle:** Mini-browser preview window (URL bar + live preview + progress indicator)
     * **Bottom:** `prompting` pill + **`watch`** button + **`...`** menu button
3. **Bottom Merge → `End Summary Agent` Card:**
   * Converging arrows from all worker cards into one clean **End Summary Agent** card displaying the unified synthesis, comparison table toggle, `Copy MD`, and `Export .md`.
4. **Expandable `watch` Browser Drawer / Split Panel:**
   * Clicking **`watch`** on any card smoothly opens the **Live Browser Panel** on the right (matching Section 4 of your Excalidraw), showing that worker's live view, address bar, and `"Take Manual Control"` / `"Open in Main Tab"` controls.
5. **Node `...` Menu Popover & Inspector Panel:**
   * Clicking **`...`** opens the 5-item menu:
     * **`Stop / Start`** — Pause, resume, or stop that worker
     * **`Plan of action`** — View that worker's Planner steps & stage dependencies
     * **`Tokens used`** — View `TokenManager` usage for that worker
     * **`Recording`** — View step-by-step action replay timeline
     * **`Logs`** — View raw `TaskStep` execution & `mmid` audit logs
6. **Anchored Bottom Antigravity-Style Prompt Bar:**
   * Always ready at the bottom to dispatch a new goal or follow-up instruction.

---

## 3. Component Impact & File Map (When Approved)

| File | Planned Change |
| :--- | :--- |
| `src/components/canvas/AgentCard.tsx` & `.css` | Reusable Excalidraw-exact Agent Card (`state` pill, mini-browser preview, `prompting` pill, `watch`, `...` menu popover). |
| `src/components/canvas/BrowserWatchPanel.tsx` | Side/expanded **Browser** panel opened by clicking `watch` on any card (supports `SearchResultsView`, `iframe`, and blocked-embed native-tab handoff). |
| `src/components/canvas/EndSummaryCard.tsx` | Bottom converging **End Summary Agent** synthesis card with bullets, comparison table, and `.md` export. |
| `src/components/canvas/AntigravityPromptBar.tsx` | Clean floating bottom prompt bar matching `AIChatSidebar` / Antigravity input ergonomics (Model + Space + Voice/Attach + Submit). |
| `src/components/pages/MultiBrowserPage.tsx` & `.css` | Hosts Standby view, `Orchestrator Agent` ↔ `AgentCard[]` → `End Summary Agent` flow (for Separate / Parallel / Coordinated runs), `watch` split browser drawer, and bottom prompt bar. |
| `src/services/agentApi.ts` | Add `executionTopology` (`'separate' | 'parallel' | 'coordinated'`) detection + `retrySubTask` support. |

---

## 4. Next Step
Review this updated plan against your Excalidraw file:
* Does this capture **every** detail of your Excalidraw design accurately?
* Once you say **"approved"** (or tell me any tweaks), I will implement these exact components cleanly and verify `npm run build`.
