# bb plugin plan

Status: phases 0–3 implemented on 2026-12-02. Phase 3 adds actions, code metrics, documentation, worktrees, Git history,
`check_remote_activity`, and access levels in setup. Phases 0–2: `resolve_path`, `/?project=<id>` links,
and the read-only tab with detection, the connection check, worktree fallback, and
Local Repos styling. They are not yet verified in a running bb. Actions (phase 3)
and later phases remain planned. One-click setup from **Settings → Integrations** replaces
the manual credential steps in §5 and §10, which remain as a fallback. The plugin ships without a `skills/` entry
because it has no CLI commands for agents. See the
[plugin README](../../integrations/bb/README.md) for current behavior.
It was written against bb's `main` branch at `1db0e6e` and `@get-bb/plugin-sdk`
0.6.216. bb's plugin APIs are mostly `experimental_`, so check them again
against the installed SDK before each phase.

## 1. Recommended direction

Build a bb plugin, `bb-plugin-local-repos` (plugin id `local-repos`), in this
repository under `integrations/bb/`. The plugin adds a
**Local Repos** tab to the side panel of every bb thread whose environment is a
local checkout. The tab shows Local Repos stats and actions for that checkout:
Git state, dev server, report freshness, findings, and checks. It appears only
when a Local Repos helper is reachable on the environment's machine.

The plugin is another client of the Local Repos helper's existing
**authenticated MCP endpoint** (`http://127.0.0.1:4318/mcp`). It does not use
the browser's private REST API. MCP already has per-client credentials, root
grants, capability grants, bounded output, operation admission, and
generation-safe dev-server control. These are the guarantees an external tool
needs, and the [MCP server plan](mcp-server.md) built them for this kind of
client.

The plugin has three parts, following bb's bundled Git plugin:

| Part | bb entry | Runs on | Responsibility |
| --- | --- | --- | --- |
| Frontend | `bb.app` → `app.tsx` | bb app window | Side-panel tab, Info section, context segment, Local Repos styling. |
| Server | `bb.server` → `server.ts` | bb server | Typed RPC for the frontend. Resolves thread → environment → host and path, caches results, publishes realtime invalidations. |
| Host worker | `bb.host` → `host.ts` | The environment's host daemon | Detects the helper, reads the local MCP credential, canonicalizes the path, and calls MCP over loopback. |

The host worker matters because the helper listens on loopback of the machine
that owns the repository, and that machine is not always the bb server's
machine. bb's host RPC docs prescribe this pattern: resolve the environment with
`bb.sdk`, then pass the host ID and absolute path to the plugin's own host entry.

## 2. Goals and non-goals

Goals:

- Detect whether Local Repos is running for the checkout behind the current bb
  thread, and show nothing intrusive when it is not.
- Show the most useful project facts at a glance, in Local Repos' visual
  language.
- Offer the actions Local Repos can already perform safely through MCP, limited
  to what the user granted to the bb client.
- Keep missing, stale, partial, and failed data distinguishable, as Local Repos
  does everywhere else.

Non-goals for the first release:

- Replacing the Local Repos UI. The tab links to it for anything deeper.
- New mutation paths. Dependency maintenance stays on Local Repos' reviewed
  plan/apply flow and comes last (phase 5).
- Starting the Local Repos helper from bb. The plugin detects it and explains
  how to start it.
- Exposing the helper beyond loopback, or calling the REST API.
- Publishing to the public bb marketplace. Path or Git installs come first.

## 3. Relevant bb concepts

Taken from bb's `docs/` and the built-in `bb-plugin-authoring` skill
(`plugins/bb-guide/skills/bb-plugin-authoring` in the bb repository):

- **Projects, environments, hosts.** A bb thread runs in an *environment*: a
  workspace directory on a *host*. `bb.sdk.environments.get({ environmentId })`
  returns `hostId`, `path` (nullable), `isGitRepo`, `isWorktree`, and
  `branchName`. Managed environments are often bb-created Git worktrees
  (`environment-git-worktree`). A project's local sources also carry
  `{ hostId, path }`.
- **Thread side-panel tabs.** `app.slots.experimental_tab({ context: { kind:
  "thread" }, availability: "fixed", ..., useVisible })` adds a pinned tab
  beside the conversation. Components receive the thread props, including
  `environment: { id } | null`. `useVisible` is a React hook, so it can own an
  RPC query; the Git plugin hides its Diff tab this way. This is the "sidebar".
- **Thread Info and context segments.** `experimental_threadInfoSection` adds a
  compact section to the Info tab. `experimental_threadContextSegment` adds a
  chip above the composer. Both are optional, compact entry points to the tab.
- **Backend.** `bb.rpc.register(contract, handlers)` with Zod schemas is the
  frontend data plane. `bb.realtime.publish` sends ephemeral invalidations.
  `bb.background.service` runs supervised loops. `bb.settings` holds non-secret
  and secret settings.
- **Host entry.** `experimental_defineHostEntry` defines typed handlers that run
  in a lazy worker on a chosen host, with Node APIs and `fetch`. The worker
  starts on demand and stops after five idle minutes. Calls default to a
  30-second timeout and support `experimental_retryable` for reads.
- **Styling.** Plugin Tailwind compiles against bb's live theme variables
  (`bg-card`, `text-muted-foreground`, …). bb asks plugins not to define
  `@theme` colors or hard-code palette literals in utilities. Plugin `app.css`
  is active while the plugin's UI is mounted. UI primitives are vendored from
  bb's shadcn registry (`npx shadcn add @bb/...`).
- **Tooling.** `bb plugin new`, `bb plugin install .`, `bb plugin dev` (rebuild
  and reload on save), `bb plugin build`, and the test harnesses
  `@get-bb/plugin-sdk/testing` (backend) and `@get-bb/plugin-sdk/testing/app`
  (`renderSlot`).

## 4. Architecture

```mermaid
flowchart LR
  subgraph bbApp[bb app window]
    Tab[Local Repos thread tab]
    Info[Info section / context chip]
  end
  subgraph bbServer[bb server]
    Srv[plugin server.ts<br/>RPC, cache, realtime]
    SDK[bb.sdk environments]
  end
  subgraph Host[Environment's host]
    Worker[plugin host.ts worker]
    Cred[~/.config/local-repos/mcp-client.json]
    Helper[Local Repos helper<br/>127.0.0.1:4318]
  end
  Tab -->|useRpc| Srv
  Info -->|useRpc| Srv
  Srv --> SDK
  Srv -->|host RPC, hostId + path| Worker
  Worker --> Cred
  Worker -->|GET /api/health| Helper
  Worker -->|MCP over HTTP, Bearer token| Helper
  Srv -->|realtime invalidate| Tab
```

Request flow for the tab:

1. The tab calls `rpc.call("projectView", { threadId })`, or
   `{ environmentId }` when the props have one.
2. The server resolves the environment with `bb.sdk.environments.get` and gets
   `hostId` and `path`. With no environment or no path, it returns
   `{ state: "no-workspace" }`.
3. The server calls the host worker's `resolveAndRead({ path, include })` with
   `{ hostId }`.
4. The worker detects the helper, loads the credential, resolves the project,
   and reads the requested MCP data in parallel (bounded; see §8).
5. The server caches the result per `(hostId, canonicalPath)` for a short TTL,
   returns it, and publishes `project-changed` when a later read differs.

### Package layout

```
integrations/bb/
  package.json          # bb manifest, own lockfile; not part of the root build
  README.md             # install, configure, troubleshoot
  contract.ts           # shared Zod schemas: frontend RPC + host RPC + view model
  server.ts             # factory: settings, RPC, host client, cache, realtime
  host.ts               # experimental_defineHostEntry: detect, credential, MCP
  host/
    detect.ts           # health probe and state classification
    credential.ts       # owner-only client file reader (mirrors readProtectedJson)
    mcp-client.ts       # thin MCP client over @modelcontextprotocol/client
    resolve.ts          # canonical path → project id (see §6)
  app.tsx               # definePluginApp: tab, info section, context segment
  ui/                   # tab sections, badges, action buttons
  app.css               # Local Repos token layer (see §9)
  components/ui/        # vendored bb registry primitives
  skills/local-repos/SKILL.md   # agent-facing notes for bb threads
  *.test.ts(x)
```

Keep the plugin out of the root app:

- Root `vitest.config.ts` includes only `src/`, `server/`, and `config/`, and
  `tsconfig.*.json` include `src`, `server`, and `config`. A top-level
  `integrations/` folder is already outside both. Leave it that way rather than
  adding exclusions.
- The plugin has its own `package.json`, `package-lock.json`, `tsconfig.json`,
  and `vitest.config.ts`, and installs with `npm ci` inside `integrations/bb`.
  Root `npm ci` must not install bb tooling.
- Do not import from `../../src` or `../../server` at runtime. bb builds the
  plugin from its own directory, and Git installs run only
  `npm install --omit=dev`. Copy the few schemas the plugin needs into
  `contract.ts`, validate at the boundary, and add a contract test (§11) that
  checks the copies against `server/mcp/schemas.ts`.
- Add `integrations/bb/dist/` and `integrations/bb/node_modules/` to
  `.gitignore`.

## 5. Detection and connection states

The host worker classifies each request into exactly one state. The UI renders
each state differently. None of them is an error toast.

| State | How it is detected | Tab visible? | UI |
| --- | --- | --- | --- |
| `helper-offline` | `GET http://127.0.0.1:4318/api/health` fails or times out (750 ms) | No, unless "Always show tab" is on | Short how-to-start note (`npm run app`) |
| `not-local-repos` | Something answers on 4318 but not with `{ ok: true, platform }` | No | — |
| `mcp-disabled` | Health OK; `/mcp` returns 404 | Yes | Setup card: enable MCP with `LOCAL_REPOS_MCP_CONFIG` and add a `bb` client |
| `no-credential` | Credential file missing, unreadable, or not owner-only | Yes | Setup card with the expected path and `chmod 600` |
| `unauthorized` | MCP returns 401 or 403 | Yes | "Token rejected. Restart the helper after editing the config." |
| `outside-roots` | Path is not inside any root granted to this client | Yes | "This checkout is outside the folders shared with bb." |
| `not-scanned` | Inside a granted root that is unscanned, or the project is not observed | Yes | "Scan folder" action (needs `discovery`) |
| `ready` | Project resolved | Yes | Full panel |

Notes:

- The health probe needs no credential. It only shows that a helper is
  listening, so the tab can stay hidden for users who never run Local Repos.
- A Node `fetch` from the worker sends no `Origin` or `Sec-Fetch-Site` and uses
  a loopback `Host`, so it passes the helper's existing request-boundary checks
  without changes.
- Cache `helper-offline` per host for 10 s so hidden tabs do not probe in a
  loop. `useVisible` calls a cheap `detect` RPC that never touches MCP.
- Call `get_server_info` once per `helperInstanceId`. It returns the granted
  `capabilities`, `supportedChecks`, and limits that drive which actions render.
  A new `helperInstanceId` (helper restart) clears every cache for that host.

### Credentials

Reuse Local Repos' existing client-file convention. The stdio bridge already
reads an owner-only `{ "url": "http://127.0.0.1:4318/mcp", "token": "…" }`
file. The worker reads it on the environment's host:

- Default path `~/.config/local-repos/mcp-client.json`, overridable through the
  plugin setting `credentialFile` (non-secret, a path).
- The worker enforces the stdio bridge's checks: absolute path, regular file,
  `O_NOFOLLOW`, owner-only mode, at most 64 KiB, and a literal `127.0.0.1` URL.
- No token is stored in bb, so the token never crosses the bb server ↔ host
  boundary or lands in bb settings, and each machine uses its own credential.

The README documents the matching `mcp.json` client entry:

```json
{
  "id": "bb",
  "token": "<random 43+ chars>",
  "roots": ["/absolute/path/to/projects"],
  "capabilities": ["read", "discovery", "git"],
  "disclosePaths": false,
  "discloseContent": false
}
```

Users add `analysis`, `network`, `project-execution`, `preview`, or
`development` only for the actions they want (§8). The plugin never asks for
more than it uses and degrades per capability.

## 6. Matching a bb environment to a Local Repos project

This is the riskiest part of the design. bb gives an absolute workspace path.
Local Repos identifies projects by `sha256(canonicalDirectory)[0..20]` (see
[helper architecture](../local-helper.md#entry-points-and-request-flow)).
MCP hides absolute paths unless `disclosePaths` is on, and that should stay off.

Recommended: add one read-only MCP tool to Local Repos, **`resolve_path`**
(phase 0).

- Input: `{ path: string }` (absolute, at most 4096 characters).
- Behavior: `realpath` the input, require containment in one of the caller's
  granted roots (otherwise `PATH_OUTSIDE_ROOTS`, without saying which roots
  exist), then find the **deepest** currently observed project whose canonical
  directory equals or contains the path.
- Output: `{ status: "matched", projectId, rootId, relativePath, exact: boolean,
  gitContext? } | { status: "not-scanned", rootId } | { status:
  "not-found", rootId }`.
- Grant: `read`. It reveals nothing the caller did not supply, beyond whether
  a project exists there. Apply the existing rate and output limits.
- Tests: worktrees, monorepo members (deepest match wins), symlinked input,
  paths outside roots, an unscanned root, a helper restart.

`resolve_path` covers cases that plain ID hashing gets wrong:

- **Subdirectories.** A bb environment rooted inside a package of a monorepo
  should resolve to the nearest project, not to "not found".
- **bb-managed worktrees.** bb's Git-worktree environments usually live under
  bb's data directory, outside the user's Local Repos roots. The tool returns
  `outside-roots`, and the panel falls back to the **repository view**. The
  worker asks the environment's Git for its common directory
  (`git rev-parse --path-format=absolute --git-common-dir`, using the same
  hardened Git environment as Local Repos: no hooks, fsmonitor, or prompts),
  then resolves that main checkout's directory. A match is labelled
  "Main checkout in Local Repos". Branch-specific facts (dirty state, branch,
  dev server) come from bb's own Git plugin for the worktree, not from Local
  Repos.
- **Symlinked roots.** Canonicalization happens on the helper side, the same way
  the scanner canonicalizes.

Fallback for helpers without `resolve_path` (detected from the tool list): the
worker `realpath`s the path, computes the documented ID, and calls
`get_project`. `PROJECT_NOT_FOUND` maps to `not-scanned` or `outside-roots`. This
handles exact project roots only, and the panel says so.

## 7. UI surfaces

### 7.1 Thread side-panel tab (primary)

```ts
app.slots.experimental_tab({
  context: { kind: "thread" },
  availability: "fixed",
  id: "local-repos",
  title: "Local Repos",
  icon: "./assets/icon.svg",   // the brand glyph, as a currentColor mask
  layout: "flush",
  component: LocalReposTab,
  useVisible: useLocalReposTabVisible,   // environment !== null && detect !== offline
});
```

Panel layout, top to bottom, mirroring the Local Repos project card and
detail dialog:

1. **Header.** Project name, stack chips, package manager, and a
   main/linked worktree badge. An **Open in Local Repos** button opens
   `http://127.0.0.1:5180/?project=<id>` (needs the small Local Repos change in
   §10). A refresh button and a "Read at 14:02" timestamp.
2. **Git.** Branch, dirty state, unpushed commit count with origin coverage
   (`get_push_status`), and the five most recent commits (`get_git_history`,
   `section: "commits"`). Requires `git`.
3. **Dev server.** Status pill (`stopped` / `starting` / `running` / `error`),
   URL link, and Start/Stop buttons. Start passes the selected script, and Stop
   passes the exact `processGeneration` token. A log tail sits behind a
   disclosure and needs `discloseContent`. Requires `development`.
4. **Health.** One row per report kind (audit, outdated, unused, React Doctor,
   Lighthouse, storage). Each row shows the score or counts, the `measuredAt`
   age, and a freshness badge. Missing reports, `changed` freshness,
   invalidations, and failed last attempts show as such, never as clean
   (AGENTS.md "Contracts to preserve"). Each row has a **Run** button when
   `run_check` is granted and the check is in `supportedChecks`.
5. **Findings.** The top actionable items from `list_findings` (critical and
   high vulnerabilities, major outdated packages), capped at 5, with "N more in
   Local Repos".
6. **Scripts.** The `list_scripts` list. Read-only in phase 1, because MCP has
   no script launching. "Insert into chat" places `npm run <name>` in the thread
   composer so the agent can run it.
7. **Agent hand-off.** "Ask the agent to fix" on a finding inserts a structured
   prompt into the composer with the package, version range, and advisory ID.
   bb's composer and permission flow then apply. This links Local Repos insight
   to the agent working in the same checkout, and it is the main reason a bb
   plugin is worth more than a browser tab.

Long-running actions (`run_check`, `capture_preview`, `scan_root`,
`start_dev_server`) return an MCP operation. The server polls `get_operation`
every second while the operation is active (a `bb.background.service` keyed by
operation, cancelled on dispose) and publishes `operation-progress` realtime
signals. The tab shows the phase or detail text from MCP progress, with a
Cancel button (`cancel_operation`, stop-after-current semantics).

### 7.2 Compact entry points (phase 3)

- `experimental_threadInfoSection`: a three-line summary (Git, dev server,
  worst report) that opens the tab with `panel.openTab`.
- `experimental_threadContextSegment`: a chip above the composer that shows
  only when something needs attention: a running dev server with its URL,
  critical vulnerabilities, or unpushed commits. A setting turns it off.
- `homepageSection` with `{ projectId }` on bb's compose screen: the same
  summary for the project's default local source (`bb.sdk.projects` sources
  give `{ hostId, path }`).

### 7.3 Settings

Declarative `bb.settings`, all non-secret:

| Setting | Default | Purpose |
| --- | --- | --- |
| `helperUrl` | `http://127.0.0.1:4318` | Must parse as loopback `127.0.0.1` or `localhost`. Rejected otherwise. |
| `uiUrl` | `http://127.0.0.1:5180` | Target for "Open in Local Repos". Loopback only. |
| `credentialFile` | `~/.config/local-repos/mcp-client.json` | Expanded on the host. |
| `appearance` | `local-repos` | `local-repos` or `bb` (§9). |
| `alwaysShowTab` | `false` | Show the tab even when the helper is offline. |
| `showComposerChip` | `true` | Phase 3 context segment. |

A `settingsSection` shows a live **Connection check** per enrolled host: health,
MCP, credential, granted capabilities, and helper version. It also has a
copyable `mcp.json` client snippet with a freshly generated token. The plugin
never writes either file.

## 8. Actions and required grants

| Action | MCP tool | Required capabilities | Notes |
| --- | --- | --- | --- |
| Read stats | `get_project`, `get_report`, `list_findings` | `read` | Always on. |
| Git summary | `get_git_history`, `get_push_status` | `git` | Local refs only, no fetch. |
| Scan folder | `scan_root` | `discovery` | Shown for `not-scanned`. Async operation. |
| Run check | `run_check` | `analysis` + `network`; `project-execution` for unused, React Doctor, Lighthouse | Storage needs only `analysis`. Dedupes with Local Repos' own runs. |
| Capture preview | `capture_preview` | `preview` + `network` + `project-execution` | Thumbnail through the `preview` resource. |
| Start / stop dev server | `start_dev_server`, `stop_dev_server` | `development` (+ `network`, `project-execution` to start) | Stop requires the exact generation token. |
| Dev logs | `read_dev_logs` | `read` or `development`, plus `discloseContent` | Collapsed by default. |
| Dependency updates | prepare/apply maintenance tools | `maintenance` plus local automation grant | Phase 5 only, behind an explicit confirm dialog showing the plan. |

Unavailable actions are hidden by default. A "Why can't I…?" disclosure lists
the missing grants. The plugin never retries a refused action with different
parameters.

Bounds: at most 4 MCP requests in flight per worker, under the helper's limit
of four concurrent requests per principal. The tab issues reads in two waves
(project + reports, then Git + findings). Each MCP request has a 10 s timeout,
and host RPC keeps its 30 s ceiling.

## 9. Styling: matching Local Repos

The user asked for the Local Repos look. bb asks for host theme tokens so
custom bb palettes keep working. Both are possible:

- **Structure and components match Local Repos exactly.** Card radii, spacing,
  section headings, badge shapes, status pills, the report freshness chips, the
  Lucide icon set (bb's icon component also accepts Lucide names), and type
  scale are ported from [`src/theme.css`](../../src/theme.css), `index.css`,
  and the feature stylesheets (`project-audit.css`, `dependency-updates.css`,
  `project-branch.css`, …). Copy them as plain CSS classes prefixed `lr-`. Do
  not reuse Local Repos components directly, because they depend on the app's
  providers.
- **Palette: `appearance: "local-repos"` (default).** `app.css` defines the
  Local Repos Forest tokens (`--lr-background`, `--lr-surface`, `--lr-primary`,
  `--lr-danger`, `--lr-warning`, `--lr-info`, …) as plain CSS custom properties
  on the plugin root `.lr-root`. A dark variant applies when the bb app is
  dark. Detect this from the mode in `experimental_useCodeTheme()` or the host
  `dark` class, and confirm which one during phase 1. These are scoped
  variables in plugin CSS, not Tailwind `@theme` colors, so they follow bb's
  rule about not overriding host theme utilities.
- **Palette: `appearance: "bb"`.** The same `lr-` classes map their variables
  onto bb's tokens (`--lr-surface: var(--card)`, …) for users on a custom bb
  palette.
- Status colors (danger, warning, info, success) keep Local Repos' semantics in
  both modes. Text and badge contrast must reach WCAG AA in light and dark.
  Test both appearances in both modes.
- Preserve Local Repos' accessibility conventions: accessible names on icon
  buttons, visible focus with the `--lr-focus` ring, `prefers-reduced-motion`
  for the progress shimmer, and no colour-only status.

Keep the token source of truth in one place. A small script,
`integrations/bb/scripts/sync-tokens.mjs`, regenerates the `--lr-*` block from
`src/theme.css`, and a test fails when they drift. Do not hand-edit the
generated block.

## 10. Changes in Local Repos itself

All small, all optional to the plugin's basic function:

1. **`resolve_path` MCP tool** (§6) in `server/mcp/server.ts`, `schemas.ts`,
   and `project-index.ts`, with tests in `mcp.test.ts`. Update
   [local-helper.md](../local-helper.md#optional-mcp-read-service) and the
   README MCP section.
2. **Deep link `/?project=<id>`** in the browser app: select and open that
   project's detail dialog when it exists in the current workspace, then strip
   the parameter with `history.replaceState`. It is a query on `/`, so PWA
   navigation fallback and hosted routing do not change. Helper and browser IDs
   differ (see [frontend.md](../frontend.md)): only helper workspaces honor the
   link, and others show a toast.
3. **README section "Use with bb"** and a docs index entry. Generating a token
   and editing `mcp.json` stay manual and documented. The plugin does not write
   Local Repos config.

No REST, origin, or security-boundary changes are needed.

## 11. Testing and verification

Plugin (inside `integrations/bb`, `npm test`):

- **Host worker.** Detection state classification with a loopback fake server
  (health OK and 404 `/mcp`, 401, a non-Local Repos responder, timeouts);
  credential reader (mode 644 rejected, symlink rejected, non-loopback URL
  rejected); resolve fallback hashing.
- **Server.** `createFakePluginHost` with a stubbed host client: environment
  with no path, cache TTL and invalidation on a new `helperInstanceId`,
  operation polling disposal, refusal mapping.
- **Frontend.** `renderSlot` for every §5 state and every capability
  combination in §8. Missing and invalidated reports render as missing, not
  clean. Keyboard access and accessible names.
- **Contract drift.** Copied Zod schemas parse fixtures generated from Local
  Repos' `server/mcp/schemas.ts`, and the token sync check from §9.
- **Integration (opt-in, skipped when absent).** Start a real helper with a
  temporary owner-only MCP config and a fixture Git repository (patterned on
  existing `server/mcp/mcp.test.ts` fixtures), then drive the worker end to end.

Local Repos: `resolve_path` and deep-link tests, then `npm test` and
`npm run build` at the root.

Live check: `bb plugin install ./integrations/bb`, then `bb plugin dev`. Open a
thread on a scanned repo, a bb-managed worktree of one, a monorepo package, and
an unrelated folder. Stop the helper and confirm the tab hides. Restart it and
confirm the caches reset. Check light and dark mode in both appearances.

bb is not installed on this machine yet (`bb` is not on `PATH`). Phase 1 starts
with `npx bb-app@latest` or the desktop app.

## 12. Phases

| Phase | Scope | Exit criteria |
| --- | --- | --- |
| 0. Local Repos prep | `resolve_path` tool, deep link, README "Use with bb" draft | Root `npm test` and `npm run build` pass; docs updated |
| 1. Skeleton + detection | `bb plugin new local-repos` in `integrations/bb`, trimmed to tab + server + host; detection states, credential reader, settings, connection check | Tab hides and shows correctly on a live bb with the helper started and stopped |
| 2. Read-only panel | Header, Git, Health, Findings, Scripts sections; Local Repos styling in both appearances; realtime refresh; open in Local Repos | All §5 states and missing/stale report states verified live and in `renderSlot` tests |
| 3. Actions + entry points | Scan folder, Run check, Capture preview, dev start/stop, logs, operation progress and cancel; Info section, composer chip, homepage section; agent hand-off prompts | Every action gated by grants; operations survive tab close and reopen |
| 4. Worktrees and remote hosts | Repository fallback for bb-managed worktrees; multi-host connection check; per-host caches | Verified on a bb worktree environment and, if available, a second enrolled host |
| 5. Reviewed maintenance (optional) | Prepare/apply dependency plans with explicit confirmation | Reports invalidated after apply, including failures, as Local Repos requires |
| 6. Distribution (optional) | `bb plugin build`, Git install from this repo's subdirectory or a mirrored repo; `bb plugin publish --check` | Clean install on a fresh bb without dev dependencies |

## 13. Risks and open questions

- **Experimental bb APIs.** `experimental_tab`, host entries, Info sections, and
  context segments can change. Pin `engines.bbPluginSdk` to the version used,
  run `bb plugin types --check` in the plugin's test script, and keep the UI
  layer thin.
- **Git installs from a subdirectory.** It is not confirmed that bb's Git
  installer accepts a path inside a repository. If it does not, distribute
  through npm (prebuilt `dist/`) or a small mirrored repository. Decide in
  phase 6.
- **Dark-mode signal.** Pick the supported way to read bb's light/dark mode
  for the scoped palette in phase 1, without polling DOM classes.
- **Fixed helper port.** `HELPER_PORT` is 4318 and not configurable. The
  `helperUrl` setting is future-proofing only. Do not add port configuration to
  Local Repos for this plugin.
- **Helper restarts lose state.** Registrations and reports live only for the
  helper process. After a restart the panel shows `not-scanned` until Local
  Repos (or the Scan folder action) rescans. That is correct, and the panel says
  so.
- **One active MCP operation per principal.** If the user also uses the same
  credential from another assistant, operations block each other. Recommend a
  dedicated `bb` client ID in the docs.
- **Content disclosure.** README and log content stay off unless the user
  enables `discloseContent` for the bb client. Repository text shown in bb is
  untrusted and must be rendered as text, never as HTML.
