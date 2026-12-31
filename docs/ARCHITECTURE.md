# Carule Technical Architecture & Research Specification

> **Title:** *A Multi-Agent Architecture for Autonomous and Concurrent Web Task Execution in an Agentic Browser*

---

## 1. Problem Statement & Abstract

Carule is an agentic browser designed to understand high-level user goals, autonomously execute multi-step workflows across real web applications, verify outcomes, recover from failures, and preserve isolated task context across concurrent browser operations.

### Problem Statement
Current AI browser agents can interpret natural-language instructions and perform web-based tasks, but existing approaches frequently focus on individual tasks, single interaction surfaces, or isolated automation capabilities. As users expect an AI browser to handle multiple tasks concurrently—such as searching information, managing emails, navigating websites, generating documents, and interacting with external AI services—maintaining a single continuous reasoning context becomes difficult. Frequent task and context switching introduces cognitive overhead, execution delays, context interference, and loss of task state. Prior research also highlights challenges around dynamic web interfaces, unreliable execution, failure recovery, user control, privacy, permissions, and the computational cost of repeated reasoning.

To address these gaps, Carule proposes a multi-agent browser architecture in which a supervisory layer decomposes a user's compound goal into independent tasks and dispatches them to isolated task agents executing concurrently with task-specific context, execution verification, failure recovery, permission-aware actions, security guardrails, and human-in-the-loop oversight.

### Short Summary (Presentation / PPT)
> Existing AI browser agents face limitations in concurrent task execution, context management, reliability, and user control. A single reasoning context can cause task interference and delays when multiple browser tasks are performed simultaneously. This project proposes a multi-agent agentic browser in which a supervisor decomposes user goals into independent tasks and delegates them to isolated agents that execute concurrently while maintaining task-specific context, verification, recovery, security, and human oversight.

---

## 2. Target Multi-Layer Architecture

```mermaid
flowchart TD
    subgraph UI_Layer["Client & Interface Layer (Carule Electron + React)"]
        DesktopUI["Carule Desktop UI (Tabs, Split View, Copilot Drawer)"]
        Overlay["overlay.js - Floating Voice & Chat Dock"]
        HITLModal["guardrails.service.js - HITL Approval Modal"]
    end

    subgraph API_Layer["API & Controller Layer (Port 8000)"]
        Server["server.js - Express API Server"]
        TaskRoutes["task.routes.js"]
        TaskController["task.controller.js"]
        SessionRoutes["session.routes.js"]
    end

    subgraph Orchestration_Layer["Core Orchestration Engine"]
        Orchestrator["orchestrator.service.js - Supervisor"]
        TaskContext["task-context.js - Isolated Task State"]
        SessionState["session.state.js"]
        TokenManager["token.manager.js"]
    end

    subgraph Reasoning_Layer["Reasoning & Planning Agents (OpenRouter / Llama 3.3)"]
        IntentService["intent.service.js"]
        DestService["destination.service.js"]
        PlannerAgent["planner.agent.js"]
        BrowserAgent["browser.agent.js"]
        CritiqueAgent["critique.agent.js"]
        RecoveryEngine["recovery.js"]
        GoalReview["goal-review.js"]
    end

    subgraph Execution_Layer["Execution & DOM Skills"]
        BrowserService["browser.service.js - Playwright Context Pool"]
        DOMSkill["dom.skill.js - Compact DOM & mmid Tagging"]
        ActionsSkill["actions.skill.js - Bezier & Typing"]
        MediaSkill["media.skill.js - Media Macros"]
        Tools["21 Automation & Workspace Tools"]
    end

    subgraph Security_Layer["Safety, Vault & Guardrails"]
        UrlPolicy["url-policy.js - SSRF & Loopback Block"]
        Guardrails["guardrails.service.js - Sensitive Intercept"]
        Obstacle["obstacle.service.js - Popups & CAPTCHA"]
        LocalVault["Local safeStorage Credential Vault"]
    end

    subgraph Persistence_Layer["Local Persistence Layer (SQLite + Skill Cache)"]
        SQLite["db.js - Embedded SQLite"]
        SessionModel["session.model.js"]
        InteractionModel["interaction.model.js"]
        TaskStepModel["task-step.model.js"]
        SkillCache["skill-replay.js - Fast-Replay Cache"]
    end

    DesktopUI --> Server
    Overlay -->|"POST /api/tasks/execute"| Server
    Server --> TaskRoutes --> TaskController --> Orchestrator
    Orchestrator --> IntentService
    IntentService -->|"Bare Name"| DestService
    Orchestrator --> PlannerAgent
    Orchestrator --> BrowserAgent
    Orchestrator --> TaskContext
    Orchestrator --> SessionState
    Orchestrator --> TokenManager
    BrowserAgent --> Tools --> ActionsSkill --> BrowserService
    BrowserService --> DOMSkill
    BrowserService --> MediaSkill
    Orchestrator --> CritiqueAgent
    CritiqueAgent --> RecoveryEngine
    CritiqueAgent --> Obstacle
    Orchestrator --> UrlPolicy
    Orchestrator --> Guardrails --> HITLModal
    ActionsSkill --> LocalVault
    Orchestrator --> GoalReview
    Orchestrator --> SQLite
    SQLite --> SessionModel & InteractionModel & TaskStepModel & SkillCache
    BrowserService -.->|"Injected In-Page"| Overlay
```

---

## 3. Core Platform Capabilities & Technology Stack

### Target Full-System Feature Modules
1. **Browser Automation Core**: Launch and manage dedicated Chromium instances via Playwright with persistent local session storage (`./browser_storage`), complemented in the desktop app by a unified Electron `BrowserView` for zero-reload live card previews and full-screen Watch mode, plus CDP `Page.startScreencast` and `Emulation.setFocusEmulationEnabled` for real-time streaming.
2. **Concurrent Multitasking & Context Pool**: Isolated Playwright `BrowserContext` pool supervised by `orchestrator.service.js` and `task-context.js` so multiple task agents execute independent subtasks in parallel without context cross-contamination.
3. **LLM Client & Tool-Calling Engine**: OpenRouter integration configured for structured tool calling and schema-validated tool execution with **Llama 3.3**.
4. **Tri-Agent Orchestrator Loop**: State machine coordinating the **Planner Agent** (goal decomposition), **Browser Agent** (step execution via `Tools`), and **Critique Agent** (post-action verification, `RecoveryEngine`, `ObstacleService`, and `GoalReview`).
5. **DOM Tagging & Basic Action Skills**: Unique `mmid` element tagging (`dom.skill.js`), compact semantic DOM snapshots, and essential primitives (click, type, inspect, navigate).
6. **Human-Like Input Dynamics**: Smooth Bézier-curve pointer trajectories and inertial scrolling (`actions.skill.js`) for reliable interaction on dynamic web apps.
7. **Local Credential Vault & Auto-Login**: OS-backed `safeStorage` local credential vault inside the browser, gated by user-configured domain/action permissions, filling auth forms without exposing plaintext secrets to the LLM context.
8. **Workspace & Document Automation**: 21 specialized tools covering web navigation plus Google Docs, Sheets, Slides, Office 365, and PDF extraction/generation.
9. **In-Browser Web Speech Voice Widget**: On-page `overlay.js` + client Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) for hands-free task triggers and verbal feedback.
10. **Security Guardrails, Token Optimization & Local Persistence**: SSRF/loopback IP blocking (`url-policy.js`), sensitive-action HITL modal confirmation (`guardrails.service.js`), obstacle handling (popups/CAPTCHAs), Skill fast-replay to minimize token usage on repetitive workflows, and embedded SQLite local persistence (`Session`, `Interaction`, `TaskStep`, and `Skill` records) with no external database.

### Active Frontend & Desktop Tech Stack (Implemented in Repo)
| Layer | Technology | Role in Current Workspace |
| :--- | :--- | :--- |
| Desktop Shell | Electron 45.2+ | Native `BrowserWindow`, per-tab `BrowserView` pool, `contextBridge` preload, OS top-hover titlebar IPC |
| UI Runtime | React 19 + TypeScript 5 | Component architecture with strict typing across store, search results, and Electron IPC |
| State Store | Zustand 5 | Unified state in [src/store/useBrowserStore.ts](../src/store/useBrowserStore.ts) (`tabs`, `theme`, `searchEngine`, `selectedModel`) |
| Motion & Primitives | Framer Motion 14 + Radix UI Select | Reduced-motion-aware drawer/tab transitions and keyboard-accessible select portals |
| Icons & Styling | Lucide React + Tailwind CSS v4 + CSS Tokens | Monochrome dark/light graphite theme tokens ([src/styles/variables.css](../src/styles/variables.css)) |
| Build Pipeline | Vite 8 + `vite-plugin-electron` | Parallel ESM client bundling and CommonJS Electron main/preload compilation |

---

## 4. Literature Review & Novelty Positioning

### Analysis of 10 Referenced Research Papers

1. **The Agentic Web: Rethinking Web Infrastructure for Machine Consumption**
   - *Contribution*: Proposes Semantic Object Model (SOM) and Agent Web Protocol (AWP) to cut token overhead and standardize agent-readable web surfaces.
   - *Limitation*: Targets web-protocol infrastructure rather than desktop browser task scheduling and concurrent multi-task orchestration.
2. **Enterprise-Ready Web Automation: A Framework for Democratizing the AI Agent**
   - *Contribution*: Provides an RPA Agent UX with natural-language prompting, Generate/Replay modes, and reusable automation macros.
   - *Limitation*: Focuses on repeatable single-workflow automation rather than concurrent multi-agent orchestration.
3. **IntentWeave: A Progressive Entry Ladder for Multi-Surface Browser Agents in Cloud Portals**
   - *Contribution*: Evaluates ten spatial paradigms (micro-interventions, embedded surfaces, workspace modes) for user control in browser agents.
   - *Limitation*: UI interaction study; does not address parallel execution of independent browser tasks.
4. **FP-Agent: Towards Fingerprinting AI Browsing Agents**
   - *Contribution*: Analyzes behavioral/browser fingerprints (typing, scroll, mouse patterns) distinguishing automated agents from human users.
   - *Limitation*: Detection/security study rather than task orchestration or concurrent execution.
5. **In-Browser Agents for Search Assistance**
   - *Contribution*: Uses an in-browser Small Language Model and adaptive probabilistic modeling for private client-side search assistance.
   - *Limitation*: Scoped to search personalization rather than multi-agent workflow coordination.
6. **Beyond Browser Agents: Distilling Experience for Accessible Web Automation**
   - *Contribution*: Introduces a Pathfinder / Compiler / Executor / Exception Handler pipeline that distills traces into deterministic Playwright scripts with targeted failure recovery.
   - *Limitation*: Focuses on single-workflow replay and recovery, not multi-agent concurrent scheduling.
7. **WAB: Overcoming Memory, Network, and Security Walls in Native Agentic Browsers with WebAssembly**
   - *Contribution*: Proposes WebAssembly-based sandboxing, batched actions, context management, and capability-based authority to lower runtime overhead.
   - *Limitation*: Concentrates on runtime execution efficiency rather than concurrent task decomposition and result aggregation.
8. **Agentic AI: User Empowerment or Foreclosure?** (`2608.06510v2`)
   - *Contribution*: Examines governance, control, and user agency in agentic web systems relative to ad blockers and algorithmic intermediaries.
   - *Limitation*: Conceptual/comparative analysis without a concurrent multi-agent execution engine.
9. **How Agentic AI is Transforming Workflow Automation in 2025**
   - *Contribution*: Surveys task decomposition, autonomous decision-making, multi-agent patterns, memory, privacy, and human oversight across automation.
   - *Limitation*: High-level review; does not define or benchmark a browser-native concurrent execution architecture.
10. **Agentic AI for Productivity: A Framework for Prompt-Driven Email Automation and Workflow Orchestration**
    - *Contribution*: Presents a natural-language productivity assistant supporting email, documents, ticket workflows, progress tracking, and HITL checkpoints.
    - *Limitation*: Cross-app productivity focus rather than a concurrent isolated browser-context architecture.

### Novelty Decision Matrix

| Feature or Concept | Status in Prior Research | Carule Architecture Decision |
| :--- | :--- | :--- |
| Natural-language task understanding | Established | Use as standard input capability; do not claim novelty |
| Autonomous Playwright / DOM navigation | Established | Build on established `mmid` tagging & Playwright automation |
| Task decomposition | Established | Use as supervisory orchestrator step |
| Multi-agent collaboration patterns | Established | Apply Tri-Agent (`Planner` / `Browser` / `Critique`) pattern; do not claim standalone novelty |
| Browser Copilot & workspace UI | Established | Already implemented in Carule UI; frame as system interface, not research contribution |
| Workflow replay & distillation | Established | Exclude from novelty claims |
| Failure recovery & obstacle handling | Established | Include standard recovery (`recovery.js`, `obstacle.service.js`); do not claim novel recovery theory |
| Human-in-the-loop (HITL) approval | Established | Include for sensitive actions (`guardrails.service.js`) |
| Browser context isolation | Established | Apply isolated `BrowserContext` per task |
| **Concurrent execution of independent tasks within Carule** | **Requires implementation & comparative evaluation** | **Core Contribution #1** (benchmark parallel vs. sequential latency, interference rate, and completion rate) |
| **Unified task monitoring and result aggregation across concurrent browser sessions** | **Requires implementation & evaluation** | **Core Contribution #2** (supervisory state tracking, unified multi-task UI, and cross-session synthesis) |

---

## 5. Implementation Status Matrix (Repo vs. Spec)

| Component | Status | Notes |
| :--- | :--- | :--- |
| **Desktop & UI Shell** | Implemented | `electron/main.ts`, `electron/preload.ts`, `AppShell`, `SlidingTitleBar`, `TopTabsBar`, `TopNavBar`, `ZenCenter` (minimal 3-line search bar + Natural Earth `156×84` Mercator dot-matrix world map via `PixelWorldMapCanvas.tsx`), grouped Claude/OpenAI-style `ProfilePage` (inline rail search, `Workspace` / `Intelligence & Safety` / `Preferences`, live counts footer), matte-charcoal monochrome theme (`variables.css`) + film-grain overlay (`base.css`), animated rail icons (`NavGlobeIcon`, `NavOrchestratorIcon`, `PixelIcon` sparkle), unified `persist:carule-default` partition + Space isolation, WCAG accessibility & dark/light theming |
| **Local Speech-to-Text (`faster-whisper`)** | Implemented | Persistent warm Python worker (`server/scripts/whisper_transcribe.py`, `base.en` `int8` CPU, `vad_filter=True`) using `ffmpeg` PCM pipe (bypassing PyAV `metadata_errors`), `server/routes/stt.routes.mjs`, `useVoiceDictation.ts` live interim popover with animated waveform & word-wrapping |
| **Encyclopedic Search View** | Implemented | `SearchResultsView.tsx` + `searchEngine.ts` (live Wikipedia/Wikimedia API queries + `<dialog>` lightbox + filters + Knowledge Card) |
| **CDP Neo Execution Primitives** | Implemented | `electron/neoPrimitives.ts` (`snapshot` `[ref=eN]` across top frame + iframes, full mouse/pointer actions `click`, `dblclick`, `rightClick`, `middleClick`, `longPress`, `clickAt`, `drag`, 4-way `scroll`, keyboard/clipboard `type`, `fill`, `press`, `hotkey`, `paste`, `select`, `upload`, `media`, `goBack`/`goForward`/`reload`, `page.screenshot()`, native dialog handling, `waitForSettle`, `read`, `grep`, 30s sandboxed `run`, `attachTakeoverWatcher`, benign `ERR_ABORTED`/`-3` tolerance) |
| **Copilot & Split-View Dual-Mode Execution** | Implemented | `AIChatSidebar.tsx` (scoped to single-tab chats, session search/rename/delete, lifted 2-tier prompt bar with real text-file `Attach`, strict **`Ask \| Think \| Act`** routing blocking browser actions in `Ask`/`Think`, deduplicated `onRunStarted` updates, `<MarkdownView />` summaries, GPU-composited 60fps close transition), `MultiBrowserPage.tsx` (borderless header, clickable `Orchestrator` home breadcrumb, lifted split-pane `RunsDrawer` with `All \| Active \| Review \| Done` filter tabs, `AgentCard` dynamic actions & shimmer status, `PixelMatrix` equalizer & mode symbols, `EndSummaryCard` with synthetic metrics removed + `Save as Skill`, `BrowserWatchPanel` + `Take over`, `AntigravityPromptBar` with dynamic SQLite `+` skills, `@` mentions, `Strict / Guarded / Turbo` icons, and `Execute / Stop` orb with cancellation guard) |
| **Backend API (`Port 8000`) & Layered Orchestrator** | Implemented | Auto-started from `electron/main.ts`; modular `server/` (`config/`, `middleware/`, `routes/`, `services/`, `security/`, `providers/`, `db/`) with AI-driven `decomposeWithLLM`, strict `reasoningMode` / `thinking` handling in `tasks.routes.mjs` & `orchestratorService.mjs` (`isChatOnly` Mode 1 + deep-reasoning prompt), REST, `EventSource` SSE, and `POST /mcp` JSON-RPC 2.0 |
| **Multi-Provider Registry & Cross-Provider Routing** | Implemented | `server/providers/providerRegistry.mjs`, `llmProvider.mjs`, `agyAcpClient.mjs` (`agy acp --stdio` daemon `~2.85s`, `claude-cli`, `codex-cli`, `openrouter`, `anthropic`, `openai`), per-provider SQLite `provider_configs` + custom `baseUrl`, `GET /api/providers`, `POST /api/providers/:id/test`, `GET /api/models/all`, and cross-provider `ModelSelector` + `providerId:modelId` routing |
| **`safeStorage` Vault, SSRF Policy & HITL Guardrails** | Implemented | `electron/vault.ts` (OS-encrypted zero-exposure autofill + `tryVaultAutofillOnTab`), `server/security/urlPolicy.mjs` (SSRF & loopback gate), `server/services/hitlService.mjs` + `GuardrailModal.tsx` |
| **Embedded SQLite Persistence & Skill Replay** | Implemented | `server/db/` (`WAL` + `PRAGMA foreign_keys = ON` + migrations v1–v3 for `sessions`, `runs`, `subtasks`, `task_steps`, `hitl_events`, `skills`, `settings`, `provider_configs`), SQLite single source of truth (`hydrateFromBackend`), and `os.tmpdir()/carule-neo` temp snapshot pruning |
| **Automated Tests & Multi-Trial Benchmark** | Implemented | `npm test` (`13/13` `node --test` integration tests passing) and `npm run benchmark` (`docs/BENCHMARK_RESULTS.md`: `590 ms` seq vs `317 ms` conc, `1.86×` speedup across 3 warmup-isolated trials) |
| **Remaining Optional / Future Extensions** | Planned | Server-side headless Playwright `BrowserContext` pool (`S-37` Electron `will-download` handler + `M-41`/`M-44` invoice/export workflows) and extended Docs/Slides/PDF macros beyond Google Sheets TSV paste |
