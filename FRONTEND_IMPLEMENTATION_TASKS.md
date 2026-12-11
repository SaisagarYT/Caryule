# Carule Frontend Implementation Checklist (Temporary)

> **Note:** Temporary tracking document for implementing the Carule Multi-Agent & Concurrent Browser Frontend (before Port `8000` backend wiring). Keep this file updated phase-by-phase and **delete it once all frontend phases are implemented and verified**.

---

## Project Context & Guardrails (Preserve Across Sessions)
- **Reference Docs**: [README.md](README.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Theme Rule**: Strict monochrome lifted-graphite (`#141416` / `#18181b` / `#1f1f23` dark, `#f8f9fa` / `#ffffff` light) with soft borders (`#333339` / `#dcdfe4`). **Zero green colors anywhere in the UI.**
- **Accessibility & Motion**: Preserve WCAG `:focus-visible` outlines (`--focus-ring`), `@media (forced-colors: active)`, `>= 24×24px` interactive targets, `<dialog>` modals (`showModal()`), `rem` typography, container queries (`@container`), and `<MotionConfig reducedMotion="user">` in [src/App.tsx](src/App.tsx).
- **Electron Chrome**: Keep OS-tracked 3-button [SlidingTitleBar.tsx](src/components/layout/SlidingTitleBar.tsx) and drag-safe [TopTabsBar.tsx](src/components/browser/TopTabsBar.tsx) intact.
- **Backend Strategy**: Every screen connects to typed state (`useAgentStore`) and a transport layer (`agentApi.ts`) matching the planned Port `8000` API (`POST /api/tasks/execute`, SSE updates, HITL approve/reject), backed by a deterministic multi-agent **simulation engine** until the backend server is built.

---

## Phase 1: Typed Agentic Contracts, Store & API/Simulation Layer
- [x] **Define multi-agent TypeScript contracts** (`src/types/agent.ts` and export via `src/types/index.ts`)
  - Types for `TaskRun`, `SubTask` (isolated context worker), `TaskPhase` (`'planner' | 'browser' | 'critique' | 'recovery' | 'waiting_hitl' | 'completed' | 'failed' | 'paused'`), `TaskStep` (`mmid` target, tool name, reasoning summary, durationMs), `HITLRequest` (action preview, risk level, URL policy check), `ObstacleAlert` (CAPTCHA / 2FA / login wall), `AggregatedResult` (unified summary, structured table rows, citations, markdown), `WorkspaceSpace`, `KnowledgeItem`, and `BenchmarkMetrics` (concurrent vs. sequential estimate).
- [x] **Create Zustand multi-agent & workspace store** (`src/store/useAgentStore.ts`)
  - Manage `runs` (active & historical `TaskRun[]`), `activeRunId`, `pendingHitl` queue, `obstacles`, `knowledgeItems`, `spaces` (`Default`, `Work`, `Personal`, `Research`), `activeSpaceId`, `securityPolicy` (`ssrfGuard`, `hitlMode`), `executionMode` (`'simulation' | 'live'`), and `backendUrl` (`http://localhost:8000`), persisted cleanly in `localStorage`.
- [x] **Implement `agentApi.ts` transport + concurrent simulator** (`src/services/agentApi.ts`)
  - REST + SSE client stubs for `executeGoal`, `pauseSubTask`, `resumeSubTask`, `cancelSubTask`, `resolveHitl`, `resolveObstacle`, and `fetchSessions`.
  - Simulation engine that decomposes compound user prompts into 2–3 independent concurrent subtasks executing overlapping Tri-Agent steps (`Planner` → `Browser` → `Critique`), optionally triggering HITL/obstacle checkpoints and computing concurrent vs. sequential timing metrics.

---

## Phase 2: Global HITL Guardrail, Obstacle & URL-Policy Modal
- [x] **Build `GuardrailModal`** (`src/components/modals/GuardrailModal.tsx` & `.css`)
  - Use native `<dialog>` with `.showModal()` / `.close()`, `Escape` handling, and clear focus management.
  - Support 3 intercept types matching the security architecture:
    1. **Sensitive Action (`guardrails.service.js`)**: Payment/checkout, form submission, account mutation, destructive delete — display subtask ID, domain verification badge, `mmid` element selector & payload preview, and risk badge.
    2. **Obstacle (`obstacle.service.js`)**: CAPTCHA, 2FA, popup, or login required — allow user manual takeover or retry.
    3. **URL Policy Block (`url-policy.js`)**: SSRF / loopback / restricted destination alert.
  - Actions: **Approve Once**, **Take Manual Control**, and **Reject & Abort Task**.
- [x] **Mount & wire modal cleanly in [src/components/layout/AppShell.tsx](src/components/layout/AppShell.tsx)**
  - Render active pending HITL/obstacle items automatically without disrupting `SlidingTitleBar` (`z-index` safe via native top-layer `<dialog>`).

---

## Phase 3: Upgrade Browser Copilot Drawer (`AIChatSidebar`)
- [x] **Supervisory Goal Decomposition & Concurrent Task Tree** in [src/components/browser/AIChatSidebar.tsx](src/components/browser/AIChatSidebar.tsx), `ConcurrentRunView.tsx`, & `.css`
  - Sync turns directly with `useAgentStore` + `agentApi.ts` (`executeGoal`, `pauseSubTask`, `resumeSubTask`, `cancelSubTask`) and unify run history in the session switcher.
  - Keep `fast_qa` & `navigate` responses ultra-clean (Antigravity editorial prose + optional `"Verify Live in Browser"` escalation); render the collapsible **Concurrent Subtasks** tracker for `multi_task_web` runs showing parallel workers (`ctx-1`, `ctx-2`, ...), Tri-Agent phases (`Planner` / `Browser` / `Recovery` / `Critique`), `mmid` action chips, per-subtask Pause / Resume / Cancel controls, and direct **"Open Tab"** / **"Split View"** jumps.
- [x] **Drawer-Adapted Aggregated Result Card**
  - Render unified synthesis tailored for the slim `290px–380px` drawer (summary bullets + compact stacked key-value worker cards + citations), with Copy Markdown, Export `.md`, and `"Open Full Table in Console"` jump to `AIChatPage`.
- [x] **Interactive `[Edit]` Target Scope Selector**
  - Make the bottom toolbar `[Edit]` crosshair toggle open an honest inline Target Scope & `#mmid` / CSS selector picker grounded to the active tab, attaching removable target chips synced to `useAgentStore.selectedElementTarget`.

---

## Phase 4: Upgrade Split Workspace (`MultiBrowserPage`) & Command Console (`AIChatPage`)
- [x] **Upgrade `MultiBrowserPage` to Concurrent Multi-Context Monitor** ([src/components/pages/MultiBrowserPage.tsx](src/components/pages/MultiBrowserPage.tsx) & `.css`)
  - Support `50 / 50`, `70 / 30`, `30 / 70`, and **`2 × 2` Quad Grid** (up to 4 isolated `BrowserContext` panes).
  - Add a **Per-Pane Agent Shelf**: assigned Subtask title, isolated context/space badge (`ctx-1`, `Work`), Tri-Agent status pill, Pause/Stop button, and toggleable live `mmid` step drawer per pane.
  - Add a collapsible **Unified Aggregation & Comparison Drawer** compiling extracted outputs across all active panes into structured comparison tables + Markdown export.
- [x] **Upgrade `AIChatPage` to Full-Page Supervisor Console & Session Archive** ([src/components/pages/AIChatPage.tsx](src/components/pages/AIChatPage.tsx) & `.css`)
  - Left column: persisted **Session History** + searchable **Knowledge Entities** archive.
  - Center workspace: high-level goal submission, **Parallel Execution Lane Timeline** visualizing concurrent vs. sequential duration savings, aggregated answer/code blocks, and `.md` export.
  - Right/bottom inspector: live `TaskStep` audit log, `TokenManager` usage meter, URL policy status, and benchmark readout.

---

## Phase 5: Spaces, Security Vault, Backend Settings (`ProfilePage`), Code-Splitting & Final Verification
- [x] **Upgrade `ProfilePage` for Spaces, Security Vault, Backend Config & Benchmarks** ([src/components/pages/ProfilePage.tsx](src/components/pages/ProfilePage.tsx) & `.css`)
  - **Multi-Identity Spaces Manager**: Create/select/switch isolated spaces (`Default`, `Work`, `Personal`, `Research`).
  - **Security & Guardrails Panel**: SSRF/loopback protection toggle, HITL rule sensitivity (`Payments & Submits`, `All External Mutations`), and `@infisical/sdk` Vault status card (no plaintext credentials shown).
  - **Backend & LLM Settings**: Endpoint URL (`http://localhost:8000`), OpenRouter (`Llama 3.3`) config status, **Simulation vs. Live Backend** mode toggle, and Benchmark Evaluation Export (`JSON` / `CSV`).
- [x] **Bundle Optimization & Code-Splitting**
  - Lazy-load secondary views (`MultiBrowserPage`, `AIChatPage`, `ProfilePage`, `SearchResultsView`) via `React.lazy` + `Suspense` in [BrowserViewport.tsx](src/components/browser/BrowserViewport.tsx) / [MultiBrowserPage.tsx](src/components/pages/MultiBrowserPage.tsx) to keep the initial chunk lean.
- [ ] **Final Verification & Cleanup**
  - Verify `npm run build` (`tsc && vite build`), check dark/light mode, HITL modal, concurrent simulation across `AIChatSidebar`, `MultiBrowserPage` (`2×2`), `AIChatPage`, and `ProfilePage` in Chromium/Electron, commit cleanly, and **delete this temporary `.md` file**.
