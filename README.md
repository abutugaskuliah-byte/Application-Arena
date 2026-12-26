# FigCraft — web run in Arena

**Interface design, rebuilt in pure Rust** — frames, auto layout, components and
variants, vector networks, styles, variables and prototypes.

This repository runs FigCraft **here in your browser preview**: open the app
served by `server.js` and you get a working design editor — canvas with
pan/zoom, a layers tree, pages, auto layout, components with variants,
Light/Dark variable modes, prototype presenting, Dev Mode code generation,
SVG export and autosave. It opens with the **Ridgeline** demo file (three
phone screens, a Button component set and a TrailCard component), like the
screenshots on <https://getartcraft.com/apps/figcraft>.

```bash
npm start          # or: node server.js   →  http://localhost:8080
```

No dependencies to install — the server and the app are plain Node + vanilla
JS/HTML/CSS, so it runs anywhere Node ≥ 18 does.

## Try this first

1. Switch the **Theme** variable mode (top bar) between Light and Dark —
   every Ridgeline screen recolours instantly.
2. Click the featured trail card, switch to **Prototype**, press **▶** and
   click through to the Trail Detail screen.
3. Select any layer and switch to **Dev Mode** to copy generated CSS/React.
4. Press **F** and drag on the canvas to draw a frame, **R** a rectangle,
   **T** for text. Select a frame and enable **Auto layout** in the right
   panel, then drag its children to reorder them.
5. Open **Assets** (left panel tab) to insert Button / TrailCard instances,
   apply theme variables or text styles.
6. **File → Download .figcraft.json** to take your file anywhere; everything
   also autosaves to this browser automatically.

Keyboard: `V H F R O L P T C` tools · `Ctrl/⌘+Z` undo · `Ctrl/⌘+D` duplicate ·
`Ctrl/⌘+G` group · arrows nudge · `Shift+1` zoom to fit · `?` all shortcuts.

## On Android (and other touch devices)

FigCraft upstream ships native builds for macOS/Windows/Linux/FreeBSD and a
WebAssembly web build — there is no native Android build. **This web version
is the way to use FigCraft on Android**: open the served page in Chrome (or
any modern mobile browser) and the editor runs full-screen under touch:

- **Pinch with two fingers** to zoom around your fingertips, one-finger drag
  to move layers (or pan with the Hand tool, hold to move between frames).
- Double-tap a text layer to edit it; resize handles grow on touch devices.
- On phone-width screens the left panel (Pages/Layers/Assets) becomes a
  drawer behind the layers icon in the top-left, and the properties panel
  becomes a drawer behind the **Panel** button (bottom-right).
- It is an **installable PWA**: in Chrome's ⋮ menu choose *Install app* /
  *Add to Home screen* — FigCraft then launches standalone from its own icon
  and keeps working **offline** (service worker; the native app is offline
  too), with your file autosaved on the device.

For precise layout work a tablet or desktop is still nicer, but tweaking,
presenting prototypes and handing off Dev Mode code all work fine from a
phone.

## About the upstream FigCraft app

FigCraft upstream is a native Rust application (workspace at
<https://github.com/storytold/figcraft>, needs Rust 1.95+). Its **Web build**
is a WebAssembly bundle you can host yourself:

- Web (self-host): <https://github.com/storytold/figcraft/releases/download/v0.21.0/figcraft-web-0.21.0.zip>
- All platforms (macOS / Windows / Linux / FreeBSD): <https://getartcraft.com/apps/figcraft>
- Build from source:

```bash
git clone https://github.com/storytold/figcraft.git
cd figcraft
cargo run --release -p figcraft
```

The upstream binary/Wasm bundle could not be downloaded or built inside the
Arena sandbox this repo was created in: outbound network there is limited to
`github.com` / `codeload.github.com` / `api.github.com` / npm / PyPI, while
GitHub release assets are served from `objects.githubusercontent.com`
(blocked), the Rust toolchain comes from `static.rust-lang.org` (blocked),
dependencies from crates.io (blocked), and no `rustc` is installed. So this
repo instead runs a complete web implementation of the FigCraft editing
experience (same concepts and demo content) that works in the preview above.
On your own machine, the links above give you the original app.

## Files

| File | What it is |
|---|---|
| `server.js` | Zero-dependency static server (binds `0.0.0.0:$PORT`, default 8080) |
| `index.html` | Editor shell: top bar, panels, canvas, toolbar |
| `styles.css` | Dark (or light) editor chrome + canvas styling |
| `seed.js` | Document model factories + the Ridgeline demo document |
| `render.js` | Variable resolution, auto-layout engine, canvas/layers/assets rendering, prototype arcs, presenting, SVG export, CSS/React/SwiftUI codegen |
| `panels.js` | Right-hand Design / Prototype / Dev Mode panels, modals |
| `app.js` | State, undo history, canvas pointer/touch tools (incl. pinch), keyboard, menus, autosave |
| `manifest.webmanifest`, `sw.js`, `assets/` | PWA install (Android home screen) + offline support |

Documents are plain JSON (`.figcraft.json`): pages, a node tree
(frame / rectangle / ellipse / text / line / vector path / instances),
variables with Light/Dark modes, text styles, components, interactions and
comments. Use **File → Import** to open one.

Free and open source upstream under MIT / Apache-2.0 — see the upstream repo.
This web run is provided as-is for use in Arena.
