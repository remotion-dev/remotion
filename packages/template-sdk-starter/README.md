# SDK Starter – a browser-based motion graphics editor

A Remotion template that turns the browser into a motion graphics editor: write React code, watch it compile instantly, and edit the result on the canvas, in the timeline and in the inspector — no backend, no bundler process.

- **Live compilation** – the project is compiled in a Web Worker with [`@remotion/browser-bundler`](https://www.remotion.dev/docs/browser-bundler) and hot-swapped with Fast Refresh, so component state survives edits.
- **Canvas** – [`@remotion/sdk`](https://www.remotion.dev/docs/sdk/api) renders the composition with selection outlines. Click a layer on the canvas or in the timeline to select it, drag it to move it (it snaps to the edges and center of the composition, Shift locks the axis, ⌘ disables snapping) or nudge it with the arrow keys. Switch to “Interact” mode to use the composition’s own buttons and inputs.
- **Timeline** – every mounted sequence shows up as a track. Drag a track bar to move it and the other selected layers, together with their keyframes (it snaps to the start of the composition, Escape cancels), drag its edges to trim `durationInFrames`, or drag a track label to reorder selected sibling layers together. Split, duplicate, wrap and delete layers. In/out points, zoomable ruler, scrubbing.
- **Keyframes** – props animated with `interpolate()` get a keyframe row under their track. Drag keyframes to retime them, click to select them (Shift and ⌘ extend the selection), double-click to jump to them, press ⌫ to delete them. In the inspector, a diamond next to each animatable prop adds or removes a keyframe at the playhead and the arrows jump to the neighboring keyframes.
- **Easing** – click the line between two keyframes to edit the easing of that segment: pick a preset (ease in/out, hold, springs), tweak the bezier handles or the spring parameters with live preview, or right-click the line for a preset. The same inspector edits the `interpolate()` options of the prop: extrapolation, `output` mode and `posterize`. ⌫ resets a selected easing to linear.
- **Inspector** – edits props of the selected element directly in the source using [`@remotion/codemods`](https://www.remotion.dev/docs/codemods): position, scale, rotation, opacity, colors, typography, text content, timing and more. Animated props show their value at the playhead; editing one writes a keyframe there. A prop that differs from its default has a button that resets it, which also removes its keyframes. Values computed in code are shown as such. Composition metadata (size, fps, duration) and `defaultProps` are editable too.
- **Copy, cut and paste** – select effects in the inspector and press ⌘C or ⌘X, then select another layer and press ⌘V. Right-click a prop of a layer or the name of an effect to copy a single value together with its keyframes, and paste it onto other layers or effects. ⌘C also copies selected keyframes of one prop, which ⌘V pastes at the playhead onto the selected layer or the prop of the selected keyframe, and a selected easing, which ⌘V pastes onto other selected easings. The [clipboard content](https://www.remotion.dev/docs/sdk/copying-and-pasting) is the same as in Remotion Studio, so it can also be pasted there.
- **Media** – drag an image, a video or audio from another page onto the canvas or the timeline, or enter its URL in the “Add layer” menu, which also accepts a `data:` URL. On the canvas it is centered on the pointer, in the timeline it is centered in the composition and starts at the frame under the pointer. The type is read from the file with [`getAssetType()`](https://www.remotion.dev/docs/sdk/get-asset-type). There is no storage for media, so files from the computer are refused with a message, see `src/features/layers/dropped-media.ts`.
- **Code editor** – Monaco with multiple files, tabs, compiler diagnostics and “Reveal in code” from any layer.
- **Render** – export MP4/WebM videos and PNG/JPEG stills in the browser with [`@remotion/web-renderer`](https://www.remotion.dev/docs/web-renderer).
- **Studio-like shortcuts** – Space, ←/→, J/K/L, I/O/X, ⌘Z, ⌘C, ⌘X, ⌘V, ⌘D, ⌘⇧D, ⌫ and more. Press `?` for the full list.
- **Your files, your store** – the editor does not own the project. A small host adapter hands it the files and receives every change: the storage of the browser, a store on a server or just memory. Changes that something else makes to the files show up in the editor while it is open.
- **Works with agents** – an agent asks the editor what is selected, which errors it shows and what a frame looks like, and changes the files through the editor. See [Agent tools](#agent-tools).
- **Agent in the page** – the web app has an agent panel: paste an OpenRouter API key, ask for a change, and the agent edits the project with the same tools. It runs in the browser tab, and the server only adds the key to its requests. See [The agent panel](#the-agent-panel).

## Getting started

Install dependencies and start the dev server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The initial state of a new project lives in `src/features/project/initial-state`. It is a regular Remotion project:

```bash
npx remotion studio      # open the initial state in Remotion Studio
npx remotion render      # render it with the CLI
```

A new project in the editor starts as a copy of these files, placed below `src/remotion` of the project, and is then kept in the storage of the browser, see [Where the files live](#where-the-files-live). Edits made in the editor are not written back to `src/features/project/initial-state`, and later changes to it only reach projects that are created afterwards. `?host=memory` loads the initial state on every reload.

## How it works

```
┌─────────────────────────── Next.js app (production React) ───────────────────────────┐
│ Code editor · Timeline · Inspector · Transport · Renders                            │
│                                                                                     │
│   files ──▶ @remotion/browser-bundler (Web Worker, Rspack WASM) ──▶ bundle          │
│   codemods (@remotion/codemods) rewrite the files when you edit visually            │
│                                       │ applyBundle()                               │
│ ┌─────────────────────────────────────▼────── iframe (development React) ─────────┐ │
│ │ @remotion/browser-bundler/runtime  ──▶  <Canvas> from @remotion/sdk  │ │
│ │ Fast Refresh · EditorController (timeline / selection / hover) · web-renderer  │ │
│ └───────────────────────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

- `src/app` – the Next.js App Router page, which picks the host.
- `src/features` – one folder per feature, each with its components, state, actions and tests: `project`, `preview`, `layers`, `timeline`, `inspector`, `compositions`, `code-editor`, `playback`, `render`, `shortcuts` and `agent`. `editor` is the shell: layout, top bar, notices, and the store and actions that the features plug into. It takes a `document` and has no Next.js imports.
- `src/features/project` – the project document (the files as the editor sees them, the undo history of the session and the queue of writes to the host), the host adapters and the initial state of a new project, see [Where the files live](#where-the-files-live).
- `src/features/preview` – the code that runs inside the preview iframe. It is bundled separately by `scripts/build-preview.mjs` (esbuild) because Fast Refresh needs a development build of React, which Next.js does not ship to the browser. `bridge.ts` defines the messages that the editor and the iframe exchange, see [Isolated preview](#isolated-preview). The same script copies the compiler worker and WebAssembly files to `public/compiler`.
- `src/features/agent` – the tools that coding agents can call, their registration, and the agent panel of the web app.
- `src/components` and `src/lib` – what several features share.

### Why an iframe?

Fast Refresh requires the React Refresh runtime to be installed before React DOM loads, and it only works with development builds of React. Isolating the preview in an iframe with its own React keeps the editor fast and the preview hot-reloadable.

### Isolated preview

The preview runs the code of the project, which may come from a shared project, a template or an AI agent. It runs in an iframe that the editor cannot be reached from, so this code cannot read the other projects, the API key of the agent panel or anything else of the editor.

- By default the iframe is sandboxed (`sandbox="allow-scripts"`). The browser gives it an origin of its own, although it is served from the same app. No second domain is needed. Project code has no `localStorage`, cookies or IndexedDB, and media hosts have to send `Access-Control-Allow-Origin: *` because requests come from the origin `null`.
- With `PREVIEW_ORIGIN`, the iframe loads the preview from another origin, see [Preview on another origin](#preview-on-another-origin). Project code gets working storage there.

The two documents only talk over a `MessageChannel`:

- `connectEditorController()` of `@remotion/sdk` keeps the timeline, the selection and the hover in sync.
- `src/features/preview/bridge.ts` defines the rest: the compiled bundle, playback, source versions, renders, key presses, clipboard events and dropped media. `remote-host.ts` is the editor side, `runtime.tsx` the preview side.
- The editor checks the shape of every message from the preview and ignores malformed ones.

`src/proxy.ts` sends `Content-Security-Policy: sandbox allow-scripts` for the preview document on the host of the editor, so it stays sandboxed when it is opened directly or embedded by another site. Do not add `allow-same-origin` to the sandbox of a preview on the origin of the editor.

Keys that the editor handles are listed in `isEditorShortcut()` in `src/features/shortcuts/shortcuts.ts`. The preview uses the list to prevent the default of the browser, because the editor would answer too late. Keep it in sync with `useEditorShortcuts()`.

Copy, cut and paste use the events of the browser instead. If the preview has the focus, it gets these events and forwards them to the editor together with the pasted content. The editor writes to the clipboard, because the browser blocks `navigator.clipboard` in a sandboxed preview. `readClipboardEvent()` in `src/features/shortcuts/clipboard-events.ts` leaves copying and pasting text to the browser.

### Cross-origin isolation

The browser bundler compiles with WebAssembly and shared memory, which requires the page to be [cross-origin isolated](https://web.dev/articles/coop-coep). `next.config.mjs` sets the `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers. The preview document is embedded from another origin and also sends `Cross-Origin-Resource-Policy: cross-origin`. Every cross-origin resource you load (fonts, images, scripts) needs to either support CORS or send a `Cross-Origin-Resource-Policy` header.

### How layers are linked to code

The browser bundler records where every JSX element was written, and the `<Canvas>` exposes that location for each mounted sequence through [`getEditorSequenceSourceLocation()`](https://www.remotion.dev/docs/sdk/get-editor-sequence-source-location). The editor looks the location up in the compiled files with `getNodes()` and registers the resulting node paths with [`controller.setSequenceNodePaths()`](https://www.remotion.dev/docs/sdk/create-editor-controller#setsequencenodepaths), so selection, the timeline and the inspector all refer to the same source node — also for elements rendered in a `.map()` loop. Elements created by dependencies have no source location and are shown but not editable.

The preview is always a moment behind the files: an edit is written right away, but the canvas shows it only after the project was compiled again. `createSourceVersionTracker()` in `src/features/preview/source-versions.ts` bridges that gap on top of the editor controller. The editor gives every state of the files a version name (`getSourceVersion()` in `src/features/project/project-files.ts`) and reports each change with `sourceVersions.queueChange()`: a codemod passes its `nodePathRemappings`, while typing, undo and changes made outside the editor name the files they rewrote. When a compiled bundle is applied, `sourceVersions.setMounted()` says which version the preview now shows, and the tracker applies the remappings up to it to the `<Canvas>`. In between, `sourceVersions.getCurrentNode()` translates a layer of the preview to its node in the current files, so a second edit can follow before the first one is compiled. The tracker also remembers the selection of every version, which is why undo and redo bring the selection back.

### Live previews

Dragging a value in the inspector or a track in the timeline does not rewrite the source on every pointer move. The editor previews the value on the canvas with [`controller.optimisticValues`](https://www.remotion.dev/docs/sdk/create-editor-controller#optimisticvalues) and writes it with a codemod once the gesture ends. The preview stays in place until the recompiled project is running (`sourceVersions.optimisticValues.clearAtSourceVersion()`), so the canvas never flashes the old value.

Moving an outline on the canvas works the same way, but the `<Canvas>` owns the gesture: it previews `style.translate` while dragging and reports the final values through the [`onChangeCommitted`](https://www.remotion.dev/docs/sdk/canvas#onchangecommitted) prop. Before a move starts, the `<Canvas>` asks the editor through [`getSequencePropStatuses`](https://www.remotion.dev/docs/sdk/canvas#getsequencepropstatuses) how the position is written: a position animated with `interpolate()` gets a keyframe at the playhead via `updateNodeKeyframes()`, and a position computed in code cannot be moved.

The callback reports static and keyframed changes together. The editor applies `updateMultipleNodeProps()` and `updateNodeKeyframes()` to the same project before committing the resulting files in one undoable step. One undo or redo restores or reapplies the entire mixed selection. The previews are released once the new bundle runs.

### Keyframes

The keyframe rows of the timeline read the `interpolate()` calls of each layer with `getNodeProps()` and place them on the composition timeline with [`getEditorKeyframes()`](https://www.remotion.dev/docs/sdk/get-editor-keyframes), which accounts for nested sequences and playback rates. Parameters of effects have a row as soon as they have keyframes. Pressing a keyframe or the line between two keyframes runs [`startTimelineKeyframeDrag()`](https://www.remotion.dev/docs/sdk/start-timeline-keyframe-drag) from `@remotion/sdk`: it selects the keyframe, previews the moved keyframes through `controller.optimisticValues`, keeps them inside the composition, and reports the move when the pointer is released. Escape cancels it. The diamond buttons of the timeline and the inspector are described by [`getEditorKeyframeToggle()`](https://www.remotion.dev/docs/sdk/get-editor-keyframe-toggle), and the Delete key uses [`getTimelineKeyframeDeletions()`](https://www.remotion.dev/docs/sdk/get-timeline-keyframe-deletions). Every keyframe edit is a `EditorKeyframeChange`, which the editor passes to `updateNodeKeyframes()`, or to `updateEffectKeyframes()` if it belongs to an effect.

The lines between keyframes come from [`getEditorKeyframeEasingSegments()`](https://www.remotion.dev/docs/sdk/get-editor-keyframe-easing-segments), which skips props whose easing cannot be edited, such as booleans. Picking a preset or dragging a parameter in the easing inspector builds a change with [`getEditorKeyframeEasingChange()`](https://www.remotion.dev/docs/sdk/get-editor-keyframe-easing-change) and the interpolation section uses [`getEditorKeyframeSettings()`](https://www.remotion.dev/docs/sdk/get-editor-keyframe-settings) and [`getEditorKeyframeSettingsChange()`](https://www.remotion.dev/docs/sdk/get-editor-keyframe-settings-change). Before a change is written, [`getEditorKeyframeChangeOptimisticValue()`](https://www.remotion.dev/docs/sdk/get-editor-keyframe-change-optimistic-value) turns it into an optimistic value so the canvas shows the new curve immediately.

## Where the files live

The editor is controlled: it renders the files of a `ProjectDocument` (`src/features/project/project-document.ts`) and commits every edit to it. The document writes each change to a host and applies what the host reports back. A host is three functions (`src/features/project/hosts/types.ts`):

```ts
type ProjectHost = {
  load(): Promise<SourceFiles>;
  write(changes: readonly SourceFileChange[]): Promise<void>;
  subscribe(
    listener: (changes: readonly IncomingSourceFileChange[]) => void,
  ): () => void;
};
```

Every write carries a revision per file. A host reports all changes of the files, including the echoes of the editor's own writes, and `reconcileSourceChanges()` in `src/features/project/source-files.ts` tells the two apart. An echo that arrives late, after a newer edit, does not bring the older contents back, also if another program changed the file in between. A change made by something else is applied without becoming an undo step, and the undo steps that touched the same file are dropped, so ⌘Z never reverts the edit of an agent.

`src/features/project/source-files.ts` holds the pure functions for this (`diffSourceFiles()`, `applySourceFileChanges()`, `recordSourceWrites()` and `reconcileSourceChanges()`). Together with the files, the undo history and the list of pending writes they are part of the template, where you can replace them.

| Host            | File                                                  | How to open it                                                                                                                                                                                                                   |
| --------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser storage | `src/features/project/hosts/folder.ts` + `io-opfs.ts` | The default of the web app. `?project=demo` picks the project, without it the project is called `default`. One folder per project in the origin private file system. Survives a reload; other tabs with the same project follow. |
| Memory          | `src/features/project/hosts/memory.ts`                | `?host=memory` – edits are lost on reload.                                                                                                                                                                                       |

### Projects in the browser

Every visitor of the web app works on projects of their own, kept in the storage of their browser. Nothing is sent to a server. The menu next to the logo shows the open project and lists the others. “New project…” creates one from the initial state, and “Delete…” removes the open one after a confirmation. The project is part of the link (`?project=demo`), so a bookmark opens it again, in the same browser.

If the browser does not offer the storage, as some do in private windows, the page says so and offers to continue with `?host=memory`.

A project has to contain `src/remotion/index.ts`. Only the files below `src/remotion` are read and written.

To connect your own store, write a `ProjectHost` and pass `createProjectDocument(host, await host.load())` to `<Editor>`. A store that can return the revision of a write should do so. A change made by something else has to be reported in the order the store applied it relative to the echoes, otherwise nothing tells which contents the store holds.

## Agent tools

The editor offers tools that let an agent see what you see and change the files of the project. They are defined once in `src/features/agent/tools.ts`. The agent panel uses them, and in browsers that implement [WebMCP](https://github.com/webmachinelearning/webmcp) they are also registered on `document.modelContext`.

| Tool              | Does                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `get_selection`   | Returns the current frame, the composition and the selected layers with file, line and column of their JSX element |
| `get_errors`      | Returns compile errors with file, line and column, and the runtime error of the preview                            |
| `get_sequences`   | Returns the layers of the composition with their timing and source location                                        |
| `get_frame_image` | Returns a JPEG of a frame of the composition. A change that is still compiling is waited for                        |
| `get_project`     | Returns the entry point and the list of files                                                                      |
| `read_file`       | Returns the contents of a file as the editor has it                                                                |
| `write_file`      | Creates a file or replaces all of its contents                                                                     |
| `edit_file`       | Replaces a piece of text that occurs exactly once in a file                                                        |
| `delete_file`     | Deletes a file                                                                                                     |

The first six are marked as read-only. The three that write only accept paths below `src/remotion`. They hand the change to the host like another program would (`writeOutside` in `src/features/project/hosts`), so it takes the same way as a change made by another program: the preview follows, the selection stays and the change is not an undo step. They answer once the editor has compiled the new files, with the compile and runtime errors, so an agent learns at once that it broke something.

## The agent panel

The “Agent” button in the top bar of the web app opens a panel with an agent that runs inside the page. It is built on [pi](https://github.com/earendil-works/pi): `@earendil-works/pi-durable` runs the conversation and the tool calls, `@earendil-works/pi-ai` talks to the model provider. Both are loaded when the panel is opened first.

1. Paste an [OpenRouter](https://openrouter.ai) API key and press “Connect”. The panel reconnects after a reload, and “End conversation and forget the key” deletes the key. The requests are billed to the account of the key. Where the key is kept depends on the build, see [Where the API key is kept](#where-the-api-key-is-kept).
2. Pick a model. The list is the OpenRouter catalog that `@earendil-works/pi-ai` ships, with the Claude models first; not every account can use every model. The default is `openai/gpt-6.2-sol`, see `DEFAULT_AGENT_MODEL` in `src/features/agent/pi-session.ts`.
3. Ask for a change. The agent calls the tools of `src/features/agent/tools.ts`, the same definitions that WebMCP offers, so its edits behave like the edits of any other agent: the preview follows, the selection stays and ⌘Z does not revert them. Tool calls show up as rows in the conversation. “Stop” ends the run.

The agent also has pi's `codemode` tool: the model can write a JavaScript script that calls several of the tools above and returns only what it needs. The script runs in a QuickJS sandbox (WebAssembly) in the page, without access to the page, the network or the storage. `scripts/build-preview.mjs` copies the sandbox binary to `public/compiler/quickjs.wasm`.

Every request to the model carries the whole conversation. To keep requests small, `get_frame_image` returns a JPEG of at most 1568 pixels on its longer side, and only the three most recent frame images are sent (`FRAME_IMAGES_SENT` in `pi-session.ts`); older ones are replaced with a note that the agent can render the frame again. This matters for the Next.js app on a host that limits the size of a request body. Vercel Functions answer a body above 4.5 MB with HTTP 413, and [accept up to 20 MiB](https://vercel.com/docs/functions/limitations) if you opt in.

The conversation of each project is stored in IndexedDB, so a reload continues it, including a run that was going. A second tab on the same project keeps its conversation in memory. Everything the model writes is rendered as text, never as HTML.

### Where the API key is kept

The preview runs the code of the project on the origin of the editor, so that code can read everything a script of the page can read. The two builds therefore treat the key differently:

- **Next.js app.** The page sends the key once to `src/app/api/agent/key`, which puts it in an `HttpOnly`, `SameSite=Strict` cookie. The agent sends its requests to `src/app/api/agent/chat/completions`, and that route adds the key and forwards them to OpenRouter. No script can read the key. A script of the page can still make the route send a completion request while the cookie exists, which costs credits, and no other endpoint of OpenRouter is forwarded. Both routes reject requests from other sites.
- **[Static export](#static-export).** There is no server. The key is saved in the `localStorage` of the browser and sent to OpenRouter as a header of the requests the browser makes. Every script of the same origin can read it, including the project code that the preview runs.

`AGENT_USES_PROXY` in `src/features/agent/proxy.ts` selects between the two, from `NEXT_PUBLIC_AGENT_PROXY` in `next.config.mjs`. Set it to `""` there to let the Next.js app call OpenRouter from the browser as well. `openAgentSession()` takes `apiKey: null` for the proxy and a key for direct requests.

All models are called through OpenRouter's chat completions endpoint (`https://openrouter.ai/api/v1/chat/completions`), which accepts requests from a browser. pi would call the Claude models through OpenRouter's Anthropic-compatible endpoint instead, but that client sends headers that OpenRouter does not allow from another origin, so `pi-session.ts` moves those models to the chat completions endpoint.

`src/features/agent/pi-session.ts` sets up the harness and turns its state into the rows of the conversation, and `src/features/agent/agent-panel.tsx` is the panel. `<Editor>` gets the panel as the `agentPanel` prop, so that only a shell that wants the agent bundles pi. To use another provider, for example `anthropicProvider()` for the Anthropic API, change the provider in `pi-session.ts`; to let visitors use the agent without a key of their own, read the key from an environment variable in `src/app/api/agent/chat/completions/route.ts` and put your own authentication in front of it.

## Known limits

- When a layer is edited visually, `@remotion/codemods` prints the JSX attribute it changed again, as Remotion Studio does. The first edit of a `style` object can therefore remove trailing commas and add blank lines inside that object. The rest of the file is not touched. Run your formatter on the file if that matters to you.
- A store that cannot return the revision of a write has to report all changes of a file in the order it applied them once another program writes to the same file. Without revisions, a late echo that arrives after such a change cannot be told from a new change. The hosts of this template return revisions.
- If another program inserts an element before the selected layer or wraps it, the layer is deselected. The same goes for a change that makes the composition throw while it renders.
- The tools that write answer after at most 30 seconds. If the compiler takes longer, the answer is an error although the file was written.
- The agent panel sends the conversation, the files it reads and the frames it renders to the model provider. In a static export, the API key can be read by every script of the page, so only deploy the editor with scripts you trust.
- Projects in the storage of the browser stay in that browser: they are not synced, a link to one does not work for somebody else, and clearing the site data deletes them. A project that is deleted while another tab has it open is not closed there; the next edit in that tab fails to write.

## Commands

**Start the editor**

```bash
npm run dev
```

**Rebuild the preview iframe bundle** (also runs as part of `dev` and `build`)

```bash
npm run build-preview
```

**Render a video with the CLI**

```bash
npx remotion render
```

**Upgrade Remotion**

```bash
npx remotion upgrade
```

## Deploying

`npm run build` creates a production build. Projects are kept in the storage of the visitor's browser.

The compiler's Web Worker and WebAssembly binary are copied to `public/compiler` by `scripts/build-preview.mjs` and loaded from there (see `workerUrl` in `src/features/preview/use-compiler.ts`), so they do not go through the Next.js bundler and both Turbopack and webpack work. Turbopack still emits a second copy of them into `.next/static/media` because `@remotion/browser-bundler` references them as a fallback; `scripts/prune-compiler-duplicates.mjs` removes those 32 MB after `next build`.

### Preview on another origin

Set `PREVIEW_ORIGIN` to load the preview from a second origin that points at the same deployment. A subdomain is enough:

```bash
PREVIEW_ORIGIN=https://preview.example.com
```

The variable is read on every request, so the same build and the same Docker image work for any domain. On the preview host, the app serves only `preview.html` and `preview.js` and answers everything else with 404: the editor must not run where project code can read its storage.

- **Development:** open `http://localhost:3000` and run `PREVIEW_ORIGIN=http://127.0.0.1:3000 npm run dev`. The two are different origins on the same dev server.
- **Vercel:** add the second domain to the project and set the variable. Preview deployments have one URL each; leave the variable unset for them to use the sandbox.
- **Docker or your own server:** let the reverse proxy route both hostnames to the app and pass the `Host` or `X-Forwarded-Host` header on.

All projects share the storage of the preview origin. If the editor uses cookies, give them the `__Host-` prefix, because a subdomain can set cookies for the parent domain.

### Static export

Set `STATIC_EXPORT_BASE_PATH` to export the editor as static files into `out/`, for example to host it on a static file server or under a path of an existing site:

```bash
STATIC_EXPORT_BASE_PATH=/ npm run build          # served at the root
STATIC_EXPORT_BASE_PATH=/editor npm run build    # served under /editor
```

The initial state is embedded at build time, and projects are kept in the storage of the browser like in the Next.js app. Only the `*.static.tsx` route files in `src/app` are part of the export, so the page that reads the initial state from disk on every request is left out. A static export has no server for `next.config.mjs` and `src/proxy.ts`, so the build writes the response headers to `out/_headers`, which Cloudflare and Netlify apply. On other hosts, set the headers of that file yourself. `PREVIEW_ORIGIN` is read at build time here, the rule for it uses Cloudflare syntax, and the preview host also serves the editor, which refuses to start there. This is how [sdk-demo.remotion.dev](https://sdk-demo.remotion.dev) is deployed.

## Docs

Get started with Remotion by reading the [fundamentals page](https://www.remotion.dev/docs/the-fundamentals).

## Help

We provide help on our [Discord server](https://discord.gg/6VzzNDwUwV).

## Issues

Found an issue with Remotion? [File an issue here](https://github.com/remotion-dev/remotion/issues/new).

## License

Note that for some entities a company license is needed. [Read the terms here](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md).
