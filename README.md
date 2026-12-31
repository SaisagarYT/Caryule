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

1. **Client & Interface Layer (`src/`, `electron/`)**: Electron 45 desktop shell + React 19 UI (`AppShell`, `TopTabsBar`, `TopNavBar`, `ZenCenter`, `AIChatSidebar`, `AIChatPage`, `MultiBrowserPage`, `SearchResultsView`, `SlidingTitleBar`), on-page voice overlay, and HITL approval modal.
2. **API & Controller Layer *(Planned — Port 8000)***: Express server (`server.js`), `task.routes.js`, `task.controller.js`, and `session.routes.js` (`POST /api/tasks/execute`).
3. **Orchestration Layer *(Planned)***: Supervisory `orchestrator.service.js`, per-task `task-context.js`, `session.state.js`, and `token.manager.js`.
4. **Reasoning & Tri-Agent Layer *(Planned)***: OpenRouter client (`Llama 3.3` structured tool calling), `intent.service.js`, `destination.service.js`, **Planner Agent**, **Browser Agent**, **Critique Agent**, `recovery.js`, and `goal-review.js`.
5. **Execution & DOM Skills Layer *(Desktop Core + Planned Automation)***: Electron native `BrowserView` pool (`electron/main.ts`), Playwright `browser.service.js` (`./browser_storage` + isolated `BrowserContext` pool), `dom.skill.js` (`mmid` tagging), `actions.skill.js` (Bézier cursor & typing dynamics), `media.skill.js`, and 21 web/workspace tools (Google Docs, Sheets, Slides, Office 365, PDF).
6. **Security & Guardrails Layer *(Planned)***: `url-policy.js` (SSRF & loopback blocking), `guardrails.service.js` (sensitive action HITL interception), `obstacle.service.js` (popups/CAPTCHAs), and local `safeStorage` credential vault for permission-scoped auto-login without exposing secrets to the LLM.
7. **Local Persistence Layer *(Planned — Embedded SQLite + Skill Cache)***: Local-only structured entities for `Session`, `Interaction`, `TaskStep`, and `Skill` fast-replay records (no external database).

---

## Current Repository Status

| Area | Current Implementation | Target / Next Work |
| :--- | :--- | :--- |
| **Desktop & UI Shell** | Electron 45 unified `BrowserView` (zero-reload card capture & Watch), IPC bridge (`electron/preload.ts`), OS top-edge cursor hover `SlidingTitleBar`, dark/light monochrome design tokens, WCAG `:focus-visible` & `prefers-reduced-motion` support | Wire CDP `Page.startScreencast` WebSocket stream (`/api/v1/screencasts`) for browser-mode live previews |
| **Copilot & Multitasking UI** | Phases 1–4 complete: `AIChatSidebar`, `AIChatPage`, `MultiBrowserPage` (`AgentCard`, `WorkerPagePreview`, `BrowserWatchPanel` with `Take over` / `Resume Caryule`, `EndSummaryCard` with `Save as Skill`, `RunsDrawer`, 2-column `Recording` visual replay), `ZenCenter`, `SearchResultsView` | Connect `AIChatSidebar` & `MultiBrowserPage` to live `/api/tasks/execute` orchestration and SSE progress streams |
| **Backend & Multi-Agent Engine** | Architecture & module design documented in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Build Port `8000` API, Playwright `BrowserContext` pool, Tri-Agent loop (OpenRouter / Llama 3.3), local `safeStorage` vault, SSRF guardrails, Skill fast-replay, and embedded SQLite schemas |

---

## Development & Scripts

```bash
# Install dependencies
npm install

# Run Vite + Electron desktop dev environment
npm run dev

# Type-check and build client + Electron production bundles
npm run build

# Launch compiled Electron desktop app (strips ELECTRON_RUN_AS_NODE automatically)
npm start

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
