# Multi-Agent Screen (`MultiBrowserPage`) — Complete Refinement & Hardening Plan

> **Scope:** `MultiBrowserPage` and its supporting components (`AntigravityPromptBar`, `AgentCard`, `WorkerPagePreview`, `BrowserWatchPanel`, `EndSummaryCard`, `RunsDrawer`), orchestration (`agentApi.ts`, `orchestratorService.mjs`), and local persistence (`carule.db`, `neoPrimitives.ts`).  
> **Goal:** Remove anomalies, UI/Markdown bugs, split state, and dead simulation toggles so the Multi-Agent Screen operates as a clean, reliable, production-grade **Live Chromium** workspace for both **Parallel** (unrelated) and **Coordinated** (multi-stage/multi-model) execution.

---

## 1. Runtime & UI Cleanup (No Confusing Simulation Toggle)
- **Remove `Simulated Browser` from `AntigravityPromptBar`**:
  - Remove the `Execution Environment` (`Live Chromium` / `Simulated Browser`) `SaaSSelect` from the top tray of `src/components/canvas/AntigravityPromptBar.tsx`, keeping only the `Workspace Space Partition` selector.
  - Default `executionMode` in `src/store/useAgentStore.ts` strictly to `'live'` (ignoring stale `'simulated'` values in `localStorage`).
  - Keep deterministic simulation strictly as an internal fallback when Port `8000` is intentionally disabled/unreachable in dev tests.
- **Model Selector Consistency**:
  - Already patched `src/components/common/ModelSelector.tsx` to re-sync `/api/models?discover=1` on open if unauthenticated/empty, preventing stale `"Sign in required"` states on `MultiBrowserPage`.

---

## 2. Intent Routing & Topology Accuracy
- **Greeting & Small-Talk Guard (`src/services/agentApi.ts`)**:
  - Detect simple greetings/acknowledgments (`"hi"`, `"hello"`, `"hey"`, `"thanks"`, etc.) **before** `forceBrowserExecution` forces `multi_task_web`, so trivial inputs return a direct reply instead of spawning Wikipedia + GitHub `BrowserView` workers.
- **Parallel vs. Coordinated (`stage: 1` vs `stage: 2`) Decomposition (`server/services/orchestratorService.mjs`)**:
  - Review `isCliProvider` handling at `orchestratorService.mjs:420` so `agy-cli` can optionally use `decomposeWithLLM` (with fast timeout + deterministic fallback) when complex multi-step goals require true AI stage planning.
  - Verify `Stage 1 -> Stage 2` `stageContext` handoff passes structured, concise summaries rather than raw truncated blobs.

---

## 3. `EndSummaryCard` Markdown & Table Integrity
- **Fix Broken Markdown Table (`src/services/agentApi.ts` — `buildAggregation`)**:
  - Sanitize every cell in `| Context | App | Output | Status |`:
    - Collapse `\r?\n` into single spaces.
    - Escape or replace `|` characters inside cell text.
    - Strip raw Markdown headings (`##`, `###`) from `Live extract:` snippets and cap cell length cleanly.
  - Verify both the **Summary** tab (embedded table) and **Table** tab in `src/components/canvas/EndSummaryCard.tsx` render aligned rows with zero broken pipes.

---

## 4. Context, Token Budget & Persistence Hardening
- **Single Source of Truth (`carule.db` vs. `localStorage`)**:
  - Persist `runs`, `subtasks`, `steps`, and `skills` exclusively in local SQLite (`server/data/carule.db`), hydrating `useAgentStore` from `GET /api/runs` and `GET /api/skills` on startup instead of duplicating full run payloads in `localStorage`.
  - Reserve `localStorage` strictly for lightweight UI preferences (theme, active space ID, sidebar collapse state).
- **Temp Snapshot Cleanup (`electron/neoPrimitives.ts`)**:
  - Add automatic TTL/count-based pruning for `os.tmpdir()/carule-neo` snapshot files (e.g., delete files older than 1 hour or keep only the latest 30 files) so temp disk usage never grows unbounded.
- **Sliding-Window Context Compaction (`src/services/agentApi.ts` & `server/services/orchestratorService.mjs`)**:
  - Cap `history` (keep recent `N` steps + compact summary of earlier steps) and `pageMarkdown` per `plan-step` turn so long-running workers don't bloat prompt tokens or hit context limits.
- **History Retention & Search (`RunsDrawer.tsx` & `runRepo.mjs`)**:
  - Add configurable run history retention (e.g., auto-prune or archive old runs beyond N days/entries) and SQLite-backed search/filtering in `RunsDrawer`.

---

## 5. Live Preview, Watch & Take Over Verification
- **Zero-Reload Shared `BrowserView` Handoff**:
  - Verify card preview (`WorkerPagePreview`) -> full-screen `Watch` (`BrowserWatchPanel`) -> `Back` preserves exact page state and updates `subTask.frameDataUrl` immediately.
- **`Take over` -> `Resume Carule` Continuity**:
  - Verify pausing via `Take over` (or direct user click inside Watch) halts `waitLiveGate`, and `Resume Carule` captures a fresh `neo.snapshot()` + `neo.read()` of the user-updated page and continues seamlessly.
- **HITL & Vault Safety**:
  - Verify `GuardrailModal` triggers cleanly on sensitive mutations/SSRF blocks and `safeStorage` Vault autofill honors domain permissions without exposing secrets to LLM prompts.

---

## 6. Execution Order & Verification Checklist
1. **Step 1 — UI & Table Fixes**: Remove `Simulated Browser` from `AntigravityPromptBar`, default `executionMode` to `'live'`, add greeting guard, and sanitize `EndSummaryCard` table cells.
2. **Step 2 — Context & Temp Cleanup**: Add `os.tmpdir()/carule-neo` pruning in `neoPrimitives.ts` and sliding-window `history` compaction in `plan-step`.
3. **Step 3 — SQLite Single Source of Truth**: Migrate `runs` & `skills` hydration/persistence fully to `carule.db` and remove redundant `localStorage` run blobs.
4. **Step 4 — End-to-End Verification**:
   - Run `npm run build` (`tsc && vite build` + Electron main/preload) -> exit code `0`.
   - Test 3 live scenarios in Electron (`npm start`):
     1. Greeting (`"hi"`) -> direct reply, zero browser workers spawned.
     2. Parallel unrelated tasks + mid-flight append -> independent `AgentCard` previews + clean `EndSummaryCard` table.
     3. Coordinated task with `Watch` -> `Take over` -> `Resume Carule` -> Stage 2 handoff -> `Save as Skill`.
