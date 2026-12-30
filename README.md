# API Dependency Visualizer & Change Impact Analyzer

A client-side app that reads YAML descriptions of a service ecosystem, renders them as an
interactive dependency graph, and answers two questions about any component:

- **If this fails, what breaks?** — live outage simulation, one or many components at a time
- **If I modify this, what do I need to test?** — direct vs. indirect impact plus a generated
  validation scope

No backend, no database, no auth. Everything — parsing, traversal, scoring — runs in the browser.

## Running it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 93 unit + DOM tests
npm run build    # static bundle in dist/, deployable as-is
```

## Using it

| Action | How |
| --- | --- |
| Take a component down | Click the ⏻ switch on the node, right-click the node, or use the detail panel |
| Take several down | Just flip more switches — impact recomputes on every change |
| Bring one back up | Flip it again, or clear everything with **Reset** |
| Analyse a change | Select a component, then **Analyze change impact** (or the Change mode toggle) |
| Load your own data | Drag YAML onto the left panel, pick files, or paste YAML |
| Filter the canvas | Untick any type in **Types & legend** |
| Switch light / dark | The ☀/☾ button in the header — follows your OS setting on first visit, then remembers your choice |
| Find a component | Search box in the header — fuzzy match, pans and zooms to the node |

Arrows point the way impact travels: from a dependency to the components that rely on it.

## Data format

One component per YAML document; a file may hold one document, several `---`-separated
documents, or an array.

```yaml
service: Some Component     # unique name, required
type: API                   # any string you like
dependencies:               # what this component needs
  - Another Component
consumers:                  # what needs this component
  - Some Application
```

- **Edges come from `dependencies` only.** `consumers` is cross-checked both ways and any
  mismatch is reported in the **Data validation** panel — nothing is inferred silently and
  nothing hard-fails.
- `type` is free-form. A type the code has never seen gets a colour, a legend entry and a
  filter row automatically.
- A component that is only ever referenced (someone else's system) becomes an inferred node
  rather than an error.

## Theming

Light and dark both come from one neutral ramp defined in `src/styles.css`: components use the
slate scale by role (page, panel, border, muted text, body text), and light mode re-points that
scale instead of every component carrying a second set of class names. Accent colours that live
in JS — the type palette and the analysis statuses — have per-theme values, checked by tests to
clear a 4.5:1 contrast ratio.

## Analysis model

| Term | Meaning |
| --- | --- |
| Blast radius | Distinct components reachable downstream (`getDownstream`) |
| Criticality | Same value today, exposed separately so scoring can evolve |
| Connectivity | in-degree + out-degree, used for "most connected" |
| Direct / indirect | Depth-1 consumers vs. depth ≥ 2 |
| Combined impact | **Union** of the downstream sets of every down node, deduped, each impacted node keeping the list of failures it is reachable from |
| Cut off | Every dependency path into the component is down — stricter, and more useful, than "downstream of a failure" when redundancy exists |

All traversals carry a visited set, so cyclic data, self-references and disconnected nodes are
handled rather than assumed away.

## Layout

```
src/
  lib/            pure, framework-free logic (no React, no DOM)
    types.ts        GraphNode / GraphEdge model
    graph.ts        traversal, blast radius, combined impact, isolation, metrics
    yamlLoader.ts   parse + merge + validate YAML into a graph
    layout.ts       dagre auto-layout
    palette.ts      dynamic type -> colour assignment, per theme
    view.ts         analysis state -> per-node status (pure)
    fuzzy.ts        search matching
  components/     React Flow canvas, panels, dashboard, loaders
  state/store.ts  Zustand app state
  data/
    services/     bundled dataset, one file per component
    examples/     alternative datasets loadable with one click
tests/            unit tests for the algorithms and loader, DOM tests for the app
```

The React layer only renders what `lib/` returns, which is why the algorithms are testable on
their own and why swapping datasets needs no code change.

## Changing the data

Nothing about the ecosystem lives in code, so all three of these work with no code change:

- **Edit a bundled file** in `src/data/services/` — `npm run dev` re-reads it and the graph,
  dashboard, legend and filters all update.
- **Add or delete a file** in that folder — the folder is globbed, not listed, so a new
  component appears on the next reload. (A deployed build needs `npm run build` again;
  the dev server picks it up live.)
- **Upload at runtime** — drag YAML onto the left panel of a running build. Nothing is
  rebuilt and nothing is hardcoded, so a completely different domain with type names the
  code has never seen renders correctly, including new colours in the legend and filters.

What the app does *not* do is guess: a name you reference but never declare becomes an
inferred component, a `consumers` entry with no matching `dependencies` entry is reported
rather than turned into an edge, and a malformed file is flagged while every other file still
loads.

## Datasets included

- `src/data/services/*.yaml` — the bundled dataset, loaded on startup.
- `src/data/examples/all-services.yaml` — the same dataset as a single multi-document file,
  useful for checking that both input shapes produce an identical graph.

Two fields in the bundled dataset are deliberately empty and flagged with `TODO` comments in
the YAML (an illegible `consumers` list and an unknown set of `dependencies` in the source
material). They are data gaps, not bugs: the affected component simply shows up with no
connections until the real values are filled in.
