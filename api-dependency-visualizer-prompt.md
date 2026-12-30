# Build Prompt: API Dependency Visualizer & Change Impact Analyzer

Copy everything below into Claude Code / Cursor as the initial task prompt.

---

## Project

Build a client-side web application called **API Dependency Visualizer & Change Impact Analyzer**. It reads a set of YAML files describing an enterprise service ecosystem (APIs/services, applications, databases, external systems, and their dependency/consumer relationships), renders it as an interactive graph, and lets a user run two kinds of analysis on any node:

1. **Outage simulation** — "if this fails, what breaks?" (downstream blast radius)
2. **Change impact analysis** — "if I modify this, what do I need to test?" (direct + indirect downstream impact with a suggested validation scope)

**No backend, no database.** Everything runs client-side: YAML is loaded from local files (or pasted/uploaded at runtime), parsed into an in-memory graph, and all traversal/analysis happens in the browser.

**This must be data-driven and extensible.** Do not hardcode the sample services (Auth Service, Order Service, etc.) anywhere in the logic or UI. The app must work unmodified for *any* YAML dataset that follows the schema below — 9 services or 200 services, any node types, any naming.

## Tech stack

- React (Vite) + TypeScript
- **React Flow (`@xyflow/react`)** for the graph canvas
- `dagre` (or `elkjs`) for auto-layout of the graph (don't hand-position nodes)
- `js-yaml` for parsing YAML
- Zustand or plain React context for app state (keep it simple — no Redux needed)
- Tailwind CSS for styling
- No server, no database, no auth. Static site, deployable as-is.

## Data model / YAML schema

Each component is described by one YAML document (one file per component, or all combined into one multi-document/array YAML file — support **both**):

```yaml
service: Auth Service        # unique display name / id
type: API                    # API | Application | Database | External System (extensible — treat as free-form string, don't enum-lock it)
dependencies:                # things this component depends on (upstream) — list of names, or []
  - Auth Service
  - Payment Gateway
consumers:                   # things that depend on this component (downstream) — list of names, or []
  - Customer Portal
  - Order Service
```

Notes on the schema:
- `dependencies` and `consumers` are somewhat redundant (an edge could be inferred from either side) — **build the graph from `dependencies` edges as the source of truth**, and use `consumers` only as a cross-check/validation (warn in the console or a "data validation" panel if a `consumers` entry doesn't have a matching `dependencies` entry pointing back, but don't hard-fail).
- `type` should be **not hardcoded** — read whatever string is present and derive the type list dynamically for filtering/legend/coloring. If a new type like `"Message Queue"` shows up in a future dataset, it should just work (get an auto-assigned color and show up in the legend and filters).
- A component may be referenced as a `dependency`/`consumer` by others without ever appearing as its own top-level YAML entry (e.g., an external system another team owns). Treat these as normal graph nodes too — infer a minimal node for them (type unknown/"External" default) rather than crashing.

## Data loading

Support all of these input paths (pick whichever is fastest to build first, but the app shouldn't assume only one):
1. A `/data` folder of `.yaml` files bundled at build time and loaded on load (this covers the hackathon's "20-30 service" dataset).
2. A **file upload / drag-and-drop** control in the UI so a user can load their own YAML file(s) at runtime without rebuilding the app — this is the key extensibility requirement.
3. Optionally, a "paste YAML" textarea as a fallback.

Parsing should merge all loaded documents into a single graph, dedupe nodes by `service` name, and surface clear errors for malformed YAML (missing `service` field, YAML syntax errors, etc.) in a non-blocking way (toast/banner), not a crash screen.

## Graph engine (core algorithms — implement these as pure, framework-agnostic functions, unit-testable, separate from any React/UI code)

Represent the parsed data as a directed graph: edge `A -> B` means "A depends on B" (A's `dependencies` includes B). Node types are irrelevant to the algorithms below — they operate on generic graph structure.

- **Downstream traversal** (`getDownstream(nodeId)`): BFS/DFS in the *consumers* direction (who depends on me, and who depends on them, recursively) — answers "what breaks if this fails." Must return both the impacted node set **and** the impacted edges, and ideally the path(s)/chain from the source node to each impacted node (needed for the "expected impact chain" style output in the outage scenario).
- **Upstream traversal** (`getUpstream(nodeId)`): BFS/DFS in the *dependencies* direction (what do I depend on, recursively) — answers "what does this depend on."
- **Blast radius**: `count(getDownstream(nodeId).nodes)` — total distinct downstream nodes reachable.
- **Direct vs indirect impact split**: for change-impact analysis, direct impact = immediate consumers (depth 1 downstream); indirect impact = everything else in the downstream set (depth ≥ 2).
- **Criticality score**: per the dataset's own convention, this is the blast radius (downstream count) — expose it as a named function `getCriticalityScore(nodeId)` even though today it's just an alias, so scoring logic can evolve independently later (e.g. weighting by node type) without touching call sites.
- **Most-connected score**: `inDegree(nodeId) + outDegree(nodeId)` across the whole graph — used to compute "Most Connected Service" for the dashboard.
- **Multi-node outage traversal** (`getCombinedImpact(nodeIds: string[])`): union of `getDownstream` across all given node ids, deduped, with a per-impacted-node list of which source(s) it's reachable from (`Map<impactedNodeId, sourceNodeId[]>`). This is what powers the "take down multiple services" feature — implement it as its own function (not just "call getDownstream in a loop in the UI layer") so it's tested and reusable.
- **Reachability / isolation check** (`isFullyIsolated(nodeId, downNodeIds: Set<string>)`): true if every one of `nodeId`'s upstream dependencies is either in `downNodeIds` or is itself fully isolated (recursive) — i.e. no healthy path to that node remains. This distinguishes "technically downstream of a failure" from "actually has no working path," which matters once more than one node is down.
- **Cycle safety**: all traversals must guard against cycles (visited-set) — don't assume the input is a DAG even though the sample data is.
- Handle disconnected nodes and self-references gracefully (0 impact, no crash).

Write these as standalone functions (e.g. `src/lib/graph.ts`) with types like `GraphNode`, `GraphEdge`, `ImpactResult { nodes, edges, chains }`. This separation is what makes it extensible/testable — the React Flow layer should just be a renderer of whatever these functions return.

## Features / UI

### 1. Graph view (main canvas — React Flow)
- Auto-layout with dagre (left-to-right or top-to-bottom dependency flow).
- Node styling by `type` (color/icon per type, generated dynamically from whatever types exist in the loaded data — build a small palette-assignment utility rather than a hardcoded switch statement).
- Search/select box (fuzzy match on name) that pans/zooms to and highlights a node.
- Click a node to open a **side panel** showing: its type, direct dependencies, direct consumers, and buttons to run "Simulate Outage" / "Analyze Change Impact" for that node.

### 2. Outage simulation ("what breaks if this fails") — supports single AND multiple simultaneous failures
- **Interactive "down" toggle, not just a one-shot lookup.** Every node gets a way to mark it as "down" directly from the graph (right-click → "Take down", a toggle in the detail panel, or a small status dot/button on the node itself that acts as a switch) — clicking again brings it back "up". The user should be able to take down **one or several nodes at once** and see the combined effect update live, not run one node at a time through a form.
- Maintain a `downNodes: Set<nodeId>` in app state. Recompute impact **every time this set changes**, not just on an explicit "run" button — this should feel like flipping switches on a live system, not submitting a query.
- **Combined blast radius**: with multiple down nodes, the impacted set is the **union** of `getDownstream(n)` for every `n` in `downNodes` (a node counts as impacted if it's reachable from *any* currently-down node). Don't just sum blast radii independently — that double-counts shared downstream nodes and is a common bug here. Also track, per impacted node, *which* down node(s) it's reachable from, so the panel can say "impacted via: Auth Service, Payment Gateway" when a node sits downstream of more than one failure.
- A node that is itself directly toggled down should be treated as impacted/failed too (not just its downstream), so counts and highlighting are consistent whether a node fails on its own or cascades from something else.
- **Isolation detection**: separately flag any node whose *every* upstream dependency is currently down (fully cut off) vs. one that still has at least one healthy path — this is a more useful "actually broken" signal than blast radius alone once you're combining multiple failures, since redundant paths can mean a node survives even with one dependency down.
- On the graph: give down nodes a distinct "failed" style (e.g. red fill/icon), impacted-but-not-down nodes a lighter warning style (distinguish direct vs indirect if easy), and dim/gray out everything unaffected. Update this live as nodes are toggled — no page reload, no re-running a form.
- Side panel / summary bar output: number of nodes currently down, total impacted component count (deduped union), impacted node list grouped by type, and the chain(s) showing how impact propagates from each down node (e.g. `Auth Service → Payment Service → Order Service → Invoice Service`). Include a one-click "Reset" to clear all down nodes and return to the healthy graph.
- Keep the single-node case as just `downNodes.size === 1` of this same mechanism — don't build it as a separate code path from the multi-node case.

### 3. Change impact analysis ("what do I need to test if I modify this")
- Given a selected node, compute Direct Impact (depth-1 consumers) and Indirect Impact (depth 2+ consumers) separately, shown as two distinct lists/sections and two distinct highlight styles on the graph.
- Generate a **suggested test/validation scope**: derive this generically rather than hardcoding scenario text — e.g., for each directly and indirectly impacted node, generate a line like `"Validate <Node> — <its type>"` or, where possible, phrase it action-style using the edge relationship (e.g. "Revalidate flows in <consumer> that depend on <modified node>"). Keep this rule-based and generic so it produces sensible output for *any* dataset, not just the sample one. (It's fine if the phrasing is simpler than the example doc's hand-written scope — the goal is a defensible, generated approximation, not matching exact wording.)

### 4. Dashboard / metrics panel
Compute and display, purely derived from the loaded graph (no hardcoded numbers):
- Total Services/APIs, Total Applications, Total Databases, Total External Systems (grouped dynamically by whatever `type` values exist), Total Components (sum)
- Most Connected Component (highest in+out degree) — show its score
- Critical Component Candidate — highest criticality score
- Largest Blast Radius Candidate — highest blast radius (may coincide with the above; show both explicitly since the source doc calls them out separately)
- A simple bar/list ranking top N components by blast radius, for quick eyeballing

### 5. Extensibility / dataset-agnostic requirements (important — treat as acceptance criteria, not nice-to-haves)
- No component names, type names, or counts anywhere in code (search for "Auth Service", "9", etc. before considering it done — none should appear outside the sample `/data` folder).
- Adding a new node type (e.g., "Message Queue") requires **zero code changes** — new color assigned automatically, appears in legend/filters automatically.
- Swapping in a completely different YAML dataset (different domain, different node count) via the upload control should immediately re-render the whole app correctly.
- Filtering: let the user toggle node types on/off in the graph (checkbox list built from the dynamic type list, not hardcoded).

## Suggested project structure

```
src/
  lib/
    yamlLoader.ts      # parse + merge YAML docs into GraphNode[]/GraphEdge[]
    graph.ts           # pure traversal/analysis algorithms (unit tested)
    layout.ts           # dagre layout helper
    palette.ts          # dynamic type -> color assignment
  components/
    GraphCanvas.tsx     # React Flow wrapper
    NodeDetailPanel.tsx
    OutageSimulationPanel.tsx
    ChangeImpactPanel.tsx
    Dashboard.tsx
    DataLoader.tsx      # upload/drag-drop/paste
    TypeFilterPanel.tsx
  data/                 # bundled sample YAML files (the hackathon dataset)
  App.tsx
tests/
  graph.test.ts         # unit tests for BFS/DFS, blast radius, criticality, degree calc — use small synthetic graphs plus a cycle test
```

## Build order (do this incrementally, verify each stage before moving on)

1. Scaffold Vite + React + TS + Tailwind + React Flow + js-yaml + dagre.
2. Build `yamlLoader.ts` + `graph.ts` with unit tests first (this is the core logic — get it right and framework-independent before touching UI).
3. Load the bundled sample dataset, render a static auto-laid-out graph with React Flow (no interactivity yet) — confirm layout looks right.
4. Add node click → detail panel, search/select.
5. Add outage simulation highlighting + impact panel.
6. Add change impact analysis (direct/indirect split + generated test scope).
7. Add dashboard metrics panel.
8. Add dynamic type filtering + legend + palette.
9. Add file upload/drag-drop for custom datasets; verify with a second, different synthetic dataset (make one up with different types/names) to prove extensibility.
10. Polish: loading states, malformed-YAML error handling, empty states, responsive layout.

## Sample dataset — source of truth

The full dataset has been extracted into individual YAML files (plus one combined multi-document `all-services.yaml`) in `/data`, attached alongside this prompt. **Use those files as-is — don't reconstruct the dataset from prose.** All 15 components: Auth Service, Customer Service, Payment Service, Product Catalog Service, Pricing Service, Inventory Service, Cart Service, Order Service, Invoice Service, Customer Portal, Admin Console, Operations Dashboard, Customer DB, Product DB, Payment Gateway.

Every file has been validated: all 15 parse cleanly under both `yaml.safe_load` (individual files) and `yaml.safe_load_all` (combined file), and every name referenced in any `dependencies`/`consumers` list resolves to an actual node — no dangling references.

**Two fields could not be read from the source photo and are marked `TODO` inside the files themselves rather than guessed:**
- `invoice-service.yaml` → `consumers` is left empty (illegible in the photo; likely candidate is Operations Dashboard, per the doc's narrative, but not confirmed).
- `operations-dashboard.yaml` → `dependencies` is left empty (no legible service in the source photo lists it as a consumer).

Before the demo, get the real hackathon-provided files (if/when distributed) and diff them against this reconstruction — treat these two fields as the main things to double check. Everything else was cross-validated bidirectionally (each service's `dependencies` matches up with the corresponding upstream node's `consumers` list) so it should be reliable.

**Do not hardcode any of this** in application logic — it exists purely as the bundled default dataset the app loads on startup; the acceptance criteria still require the app to work unmodified against a completely different dataset loaded via the upload control.

## Acceptance criteria checklist (verify before calling it done)

- [ ] Loads bundled sample dataset on startup with correct auto-layout
- [ ] Dashboard numbers match: 9 services, 3 applications, 2 databases, 1 external system, 15 total components (per the attached `/data` files; note the two flagged TODO fields above if not yet reconciled against real source files)
- [ ] Selecting Auth Service and running outage simulation highlights its full downstream chain and dims everything else
- [ ] Toggling two or more nodes "down" at once live-updates the graph and summary panel with a correctly deduped union of impacted nodes (no double-counting shared downstream nodes), and toggling one back "up" recomputes immediately
- [ ] A node downstream of two different down nodes shows both sources in its "impacted via" info
- [ ] Selecting Inventory Service and running change impact shows Cart Service + Order Service as direct impact, and their downstream as indirect impact
- [ ] Uploading a different, hand-made YAML dataset (different node names/types) works with no code changes and no visual bugs
- [ ] All graph algorithms have passing unit tests including a cycle case
- [ ] No hardcoded service/type names outside `/data`
