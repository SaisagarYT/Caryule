# Caryule

**A Multi-Agent Architecture for Autonomous and Concurrent Web Task Execution in an Agentic Browser**

Caryule is an Electron + React + TypeScript agentic desktop browser workspace designed around a single guiding goal: enabling an AI browser to decompose complex user goals into independent tasks and execute them **concurrently** inside isolated browser contexts—with unified task monitoring, verification, failure recovery, security guardrails, and human-in-the-loop (HITL) oversight.

> See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the complete problem statement, 7-layer system architecture, 10-paper literature review, novelty positioning, and implementation status matrix.

---

## Core Thesis & Problem Focus

Existing AI browser agents commonly operate with a single continuous reasoning context over isolated automation flows. Handling multiple concurrent workflows (researching, reading documents, managing emails, comparing pages) in a single reasoning loop causes context interference, execution delays, and loss of state.

**Short Summary:**
> Existing AI browser agents face limitations in concurrent task execution, context management, reliability, and user control. Caryule proposes a multi-agent agentic browser in which a supervisory orchestrator decomposes user goals into independent tasks and delegates them to isolated task agents executing concurrently while preserving task-specific context, execution verification, recovery, security controls, and human oversight.

### Research Novelty Scope
Following a review of 10 related papers (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#4-literature-review--novelty-positioning)), standard capabilities such as natural-language planning, single-agent Playwright navigation, `mmid` DOM tagging, workflow replay, recovery heuristics, HITL approvals, and copilot drawers are treated as **established foundations**, not standalone novelty claims. Caryule's primary research & engineering focus is:
1. **Concurrent execution of independent tasks within Caryule** via an isolated Playwright `BrowserContext` pool and supervisory orchestration.
2. **Unified task monitoring and result aggregation across concurrent browser sessions** inside a single workspace.

---

## Architecture Overview (7 Layers)

1. **Client & Interface Layer (`src/`, `electron/`)**: Electron 45 desktop shell + React 19 UI (`AppShell`, `TopTabsBar`, `TopNavBar`, `ZenCenter` with Natural Earth Mercator dot-matrix world map, `AIChatSidebar` with 2-tier `Ask | Think | Act` composer & document attachment, `MultiBrowserPage`, `SearchResultsView`, `ProfilePage` with grouped Claude/OpenAI-style settings rail, `SlidingTitleBar`), animated navigation rail icons (`NavGlobeIcon`, `NavOrchestratorIcon`, `PixelIcon` sparkle), matte-charcoal monochrome design system with tactile film-grain overlay, and HITL approval modal.
2. **API & Controller Layer (`server/` — Port 8000)**: Layered Node server (`server/index.mjs`), `tasks.routes.mjs`, `stt.routes.mjs`, `mcp.routes.mjs`, SSE event stream (`/api/events/:runId`), and `POST /api/tasks/execute` with strict `reasoningMode` (`ask` / `think` / `act`) forwarding.
3. **Orchestration Layer (`server/services/`)**: Supervisory `orchestratorService.mjs` (enforcing chat-only Mode 1 for `Ask` and `Think`, step-by-step deep reasoning prompt for `thinking: true`, and Stage 1→2 DAG orchestration for `Act` / multi-agent goals), session state, and isolated workspace space routing.
4. **Reasoning, Multi-Provider & Local STT Layer**: Cross-provider registry (`agy-cli`, `claude-cli`, `codex-cli`, `openrouter`, `anthropic`, `openai`, `local`) with `ModelSelector` (`Low | Medium | High | X-High` thinking strip), `triAgentService.mjs`, **Planner / Browser / Critique** stages, and a persistent warm local **`faster-whisper`** worker (`server/scripts/whisper_transcribe.py`, `ffmpeg` PCM decode, zero API keys).
5. **Execution & DOM Skills Layer (`electron/`)**: Electron native `BrowserView` pool (`electron/main.ts`), `electron/neoPrimitives.ts` (top-frame + iframe `[ref=eN]` snapshots, mouse/keyboard/drag/scroll/clipboard/upload CDP primitives, sandboxed `run`), plus visible-tab navigation fallback in web dev mode for single-target `Act` commands.
6. **Security & Guardrails Layer (`server/security/`, `electron/vault.ts`)**: `urlPolicy.mjs` (SSRF & loopback blocking), `hitlService.mjs` + `GuardrailModal.tsx` (sensitive action HITL interception), `Strict / Guarded / Turbo` policy selector, and OS-encrypted `safeStorage` credential vault with zero secret exposure to the LLM.
7. **Local Persistence Layer (`server/db/`)**: Embedded `node:sqlite` (`WAL` + foreign keys + migrations v1–v3) storing `sessions`, `runs`, `subtasks`, `task_steps`, `hitl_events`, `skills`, `settings`, and `provider_configs` (zero external database).

---

## Current Repository Status

| Area | Current Implementation | Target / Next Work |
| :--- | :--- | :--- |
| **Desktop & UI Shell** | Electron 45 unified `BrowserView`, IPC bridge (`electron/preload.ts`), `SlidingTitleBar`, matte-charcoal monochrome theme (`variables.css`) + monochrome film-grain texture (`base.css`), Natural Earth `156×84` Mercator dot-matrix world map (`PixelWorldMapCanvas`), animated rail icons (`NavGlobeIcon`, `NavOrchestratorIcon`, `PixelIcon` sparkle), WCAG `:focus-visible` & `prefers-reduced-motion` | Optional CDP screencast streaming enhancements for remote/headless workers |
| **Home & Single-Tab AI Chat** | Minimal `ZenCenter` search bar (3-line auto-sizing textarea, Mic + live `faster-whisper` dictation, Lens camera), redesigned `AIChatSidebar` (session search/rename/delete, strictly isolated from agent runs, lifted 2-tier prompt bar with real text-file `Attach`, `Ask \| Think \| Act` strict routing, deduplicated responses, Markdown summary rendering, GPU-composited 60fps close transition) | Dedicated server-side binary PDF/image extraction for non-text attachments |
| **Multi-Agent Orchestration UI** | `MultiBrowserPage` (seamless borderless header, clickable `Orchestrator` home breadcrumb, lifted split-pane `RunsDrawer` with `All \| Active \| Review \| Done` filter tabs, `AgentCard` with dynamic actions & shimmer status, `PixelMatrix` retro equalizer & mode symbols, `EndSummaryCard` with factual metrics & `Save as Skill`, `BrowserWatchPanel` with takeover controls, `AntigravityPromptBar` with dynamic SQLite `+` skills & `@` mentions) | Expand Stage 2 workspace automation macros (Docs/Slides/PDF) |
| **Settings & Profile** | Re-architected `ProfilePage` with grouped left rail (**Workspace**, **Intelligence & Safety**, **Preferences**), inline rail search, contextual page headers, and live workspace summary footer (`runs · skills · spaces`) | Optional provider usage telemetry view (real API data only) |
| **Backend, STT & Security** | Port `8000` modular `server/` (REST, SSE, `POST /mcp`), `node:sqlite` WAL persistence, multi-provider registry (`ModelSelector`), warm local `faster-whisper` STT (`server/scripts/whisper_transcribe.py` + `ffmpeg` PCM), `safeStorage` vault, SSRF policy (`urlPolicy.mjs`), and strict `Ask`/`Think` chat-only routing | Server-side headless Playwright `BrowserContext` pool |

---

## Development & Scripts

```bash
# Install dependencies
npm install

# Run Node backend orchestrator (Port 8000)
npm run server

# Run Vite + Electron desktop dev environment (Port 5173)
npm run dev

# Type-check and build client + Electron production bundles
npm run build

# Launch compiled Electron desktop app (strips ELECTRON_RUN_AS_NODE automatically)
npm start

# Run backend integration tests
npm test

# Run multi-trial concurrency benchmark
npm run benchmark

# Preview built web client bundle
npm run preview
```

---

## Repository Structure

```text
Caryule/
├── electron/
│   ├── main.ts            # Electron BrowserWindow, BrowserView pool, OS top-hover IPC
│   └── preload.ts           # contextBridge window.electronAPI bindings
├── src/
│   ├── components/
│   │   ├── browser/         # TopTabsBar, TopNavBar, ZenCenter, SearchResultsView, AIChatSidebar, WebCanvas
│   │   ├── common/          # CaruleMark SVG logo
│   │   ├── layout/          # AppShell, SlidingTitleBar
│   │   ├── pages/           # MultiBrowserPage, AIChatPage, ProfilePage
│   │   └── sidebar/         # Left rail navigation
│   ├── services/            # searchEngine.ts (Wikipedia/Wikimedia lookup & local fallbacks)
│   ├── store/               # useBrowserStore.ts (Zustand tab, theme, model, search engine state)
│   ├── styles/              # variables.css tokens (dark/light), base.css focus & reduced-motion
│   └── types/               # Tab, search, store, and ElectronAPI TypeScript definitions
├── docs/
│   └── ARCHITECTURE.md      # Full research spec, Mermaid diagram, 10-paper review & novelty matrix
├── index.html               # Anti-FOUC theme bootstrap + SVG favicon
├── package.json
└── vite.config.ts           # Vite 8 + vite-plugin-electron config
```
