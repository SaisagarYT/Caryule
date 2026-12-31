# Canvas & SVG Editor Automation Plan (Google Slides, Docs, Canvas Apps)

> **Problem:** Apps like **Google Slides** and **Google Docs** render slide text boxes inside `<svg>` / `<canvas>` surfaces rather than standard HTML `<input>` / `<textarea>` elements. As a result, `Accessibility.getFullAXTree` (`[ref=eN]`) exposes toolbar buttons and sidebars, but misses individual slide text boxes—causing the agent to stop and ask the user to type manually.

---

## 1. Root Cause Analysis
1. **No `[ref=eN]` for Canvas/SVG Shapes**: Google Slides renders slide elements inside `.punch-viewer-content` / `<svg>` groups without individual `AXNode` interactive roles.
2. **Missing Canvas-Editing Strategy in `planNextBrowserAction`**: The planner prompt doesn't instruct the agent to use **Keyboard Canvas Traversal** (`Escape` -> `Tab` -> `Enter` -> `Ctrl+A` -> `paste`) or **Coordinate Actions** (`clickAt` / `dblclick` at `(x, y)`).
3. **No Visual / Geometry Fallback**: When a page has a large `<canvas>` or `<svg>` editor with few `[ref=eN]` elements inside the main viewport, `neoPrimitives.ts` does not surface clickable `(x, y)` element centers or a vision-annotated screenshot.

---

## 2. Three-Layer Fix (Scalable Across All Canvas Apps)

### Layer A — SVG / Canvas Text-Box Target Extraction (`electron/neoPrimitives.ts`)
- During `takeSnapshot(wc)`, if the page is a canvas/SVG editor (e.g., `docs.google.com/presentation`, `docs.google.com/document`, `figma.com`, `canva.com`):
  - Run a lightweight `DOM` / `Runtime.evaluate` pass to find visible text-bearing `<svg>` / canvas-overlay blocks (e.g., `.sketchy-text-content-wrapper`, `[role="textbox"]`, `[aria-roledescription="slide"]`, or grouped `<text>` nodes) and compute their viewport center `(x, y)` + preview text.
  - Emit synthetic coordinate lines in `snapshotTree`, e.g.:
    `- canvasText "Science Presentation" [at x=420, y=310]`
  - The planner can immediately target them with `dblclick` / `clickAt(x, y)` + `hotkey(["Control", "a"])` + `paste`!

### Layer B — Keyboard Canvas Traversal & `dblclickAt` Primitive (`electron/neoPrimitives.ts` + `src/services/agentApi.ts`)
- Add `dblclickAt(x, y)` (two fast CDP mouse clicks at `(x, y)`) so the agent can double-click directly into any slide text box or shape to enter edit mode.
- Update `planNextBrowserAction` system prompt in `server/services/orchestratorService.mjs` with a dedicated **Canvas / Google Slides Editing Rule**:
  1. Focus the slide canvas (`clickAt` on empty slide area or press `Escape`).
  2. Cycle shapes/text boxes with `press("Tab")`, enter edit mode with `press("Enter")`, select all placeholder text with `hotkey(["Control", "a"])`, and replace it with `paste` (or `type`).
  3. Switch slides via the filmstrip thumbnails or `PageDown` / `ArrowDown` when the filmstrip has focus.
  4. Raise `maxSteps` for multi-slide/document creation tasks (e.g. `30` steps instead of `15`/`18`) so 5 slides can be populated in one continuous run.

### Layer C — Optional Vision-Annotated Screenshot Fallback (`capturePage`)
- For pure `<canvas>` apps (like Google Docs canvas mode or Figma where even `<svg>` text isn't in the DOM), capture a compressed JPEG of the active `BrowserView` with a coordinate grid overlay and pass it to multimodal providers when `snapshotTree` has no main-content `[ref=eN]` targets.

---

## 3. Implementation Order
1. **Step 1**: Add `dblclickAt(x, y)` and SVG/canvas text-box `(x, y)` extraction in `electron/neoPrimitives.ts`, `electron/main.ts`, `electron/preload.ts`, and `src/types/electron.d.ts`.
2. **Step 2**: Update `executePlannedNeoAction()` in `src/services/agentApi.ts` to support `dblclickAt` and raise `maxSteps` to `30` for document/slide creation goals.
3. **Step 3**: Add the **Canvas / Google Slides Editing Rule** to `planNextBrowserAction()` in `server/services/orchestratorService.mjs`.
4. **Step 4**: Build (`npm run build`), run `node --test server/tests/server.test.mjs`, and verify on Google Slides (`Global Warming` 5-slide deck).
