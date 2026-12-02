# Local Repos for bb

A [bb](https://getbb.app/) plugin that adds a **Local Repos** tab to the side
panel of each bb thread. When the thread's checkout belongs to a project that
Local Repos knows, the tab works on that project. The tab stays hidden on
machines where the Local Repos helper is not running.

What you can do depends on the access chosen in Local Repos setup:

| In the tab | Read only | Full control |
| --- | --- | --- |
| Project metadata, Git state, recent commits and branches, findings, scripts, and every report's age and result | ✓ | ✓ |
| Report details (vulnerabilities, outdated and unused packages, React Doctor, Lighthouse) and the package list | ✓ | ✓ |
| Author, license, homepage, related packages, AI instruction files, and worktrees | ✓ | ✓ |
| Git activity chart for 12 weeks, all commits (paged), contributors, and branches | ✓ | ✓ |
| Code metrics: lines, files, languages, and largest files | ✓ | ✓ |
| Documentation files from `docs/` | ✓ (open in bb) | ✓ |
| Run any check, including issue and pull request counts | | ✓ |
| Start and stop the dev server; read its logs | | ✓ |
| Capture the preview from the chosen source and view it; read the README | | ✓ |
| Patch or minor updates, vulnerability fixes, deleting `node_modules` (review the plan, then apply) | | ✓ |
| Run a script in a bb terminal in the thread's workspace | ✓ | ✓ |
| Hand a finding or vulnerability to the thread's agent | ✓ | ✓ |

The plugin reads and acts only through the Local Repos authenticated MCP
endpoint, never the browser's REST API. Each action is one MCP operation.
Local Repos runs one operation at a time per client, so the tab shows its
progress, offers **Cancel** (which stops after the current step), and refreshes
when it ends. Package changes always prepare a plan first: nothing is
installed or deleted until you choose **Apply** in the tab. Tags, favorites,
and other browser-only data stay in Local Repos; use **Open in Local Repos**.

## How it works

| Part | File | Runs on |
| --- | --- | --- |
| Tab and settings check | [`app.tsx`](app.tsx), [`ui/`](ui) | bb app |
| RPC, settings, machine lookup | [`server.ts`](server.ts) | bb server |
| Helper detection and MCP reads | [`host.ts`](host.ts), [`host/`](host) | The machine that owns the thread's checkout |

The host worker:

1. Probes `GET /api/health`.
2. Reads the credential file on that machine.
3. Calls `local_repos_resolve_path` with the thread's workspace path, then
   reads the project in parallel, at most three requests at a time.

When the bb workspace is the project, or a worktree of it, file paths open in
bb's own file preview: AI instruction files, the largest files, and documents.
Otherwise the tab reads documents through Local Repos, which needs full
control.

Actions use the host worker's `tool` method, which accepts only the MCP tools
listed in `allowedTools` in [`contract.ts`](contract.ts). The server maps each
panel intent to one tool call and generates request IDs itself. Panel buttons
appear only for tools registered for this client, so they follow the grants.

bb-managed Git worktrees outside your Local Repos folders fall back to their
main checkout. The panel says so. Helpers without `resolve_path` can only match
a folder that is exactly a project root.

## Set up

### From Local Repos (recommended)

1. Start bb (0.51 or newer) on this computer.
2. Start Local Repos with `npm run app` and connect your projects folder.
3. Open **Settings → Integrations** and choose **Set up bb**.

Setup gives a read-only `bb` MCP client access to that folder, saves its
credential, enables MCP in the running helper, and installs this plugin through
bb. Run it again to share another folder. The steps are listed in the
[main README](../../README.md#use-with-bb).

### Manually

Use these steps when bb threads run on another machine, or to choose your own
grants.

1. Generate a token:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

   Add a `bb` client to the owner-only Local Repos MCP configuration,
   `~/.config/local-repos/mcp.json` (see
   [Optional MCP access](../../README.md#optional-mcp-access)):

   ```json
   {
     "id": "bb",
     "token": "<the token>",
     "roots": ["/absolute/path/to/projects"],
     "capabilities": ["read", "git"]
   }
   ```

   `read` is required. `git` adds branch, push state, and commits. Use a
   separate client ID: each client can run only one MCP operation at a time.

2. Create the credential file on each machine where bb runs threads:

   ```sh
   mkdir -p ~/.config/local-repos
   printf '{"url":"http://127.0.0.1:4318/mcp","token":"%s"}\n' '<the token>' > ~/.config/local-repos/bb-client.json
   chmod 600 ~/.config/local-repos/bb-client.json
   ```

   The plugin rejects the file if it is a symlink, readable by others, or points
   anywhere other than `127.0.0.1`.

3. Restart Local Repos, then scan or connect your projects folder.

4. Install the plugin from this directory:

   ```sh
   cd integrations/bb
   npm ci
   bb plugin install .
   ```

   Use `bb plugin dev` to rebuild and reload while editing.

Open **Settings → Plugins → Local Repos** in bb for the connection check. It
shows, for each machine, whether the helper, MCP, and credential work, and which
grants the `bb` client has.

## Settings

| Setting | Default | Purpose |
| --- | --- | --- |
| Helper URL | `http://127.0.0.1:4318` | Loopback address of the helper on each machine. |
| Local Repos URL | `http://127.0.0.1:5180` | Opened by **Open in Local Repos** (`/?project=<id>`). |
| Credential file | `~/.config/local-repos/bb-client.json` | Read on the machine that owns the checkout. |
| Appearance | Local Repos palette | Or **Match bb theme** for custom bb palettes. |
| Always show the tab | Off | Show setup guidance even when the helper is not running. |

## Develop

```sh
npm ci
npm test          # unit, UI, and real-helper integration tests
npm run typecheck
npm run build     # bb's own builder through bb-app, writes dist/
```

[`host/view.test.ts`](host/view.test.ts) starts a real Local Repos helper from
this repository against temporary Git repositories. It is skipped when the root
dependencies are not installed. It also checks the plugin's copies of the MCP
output schemas in [`host/mcp-schemas.ts`](host/mcp-schemas.ts) against real
helper output.

[`ui/tokens.css`](ui/tokens.css) is generated from the Local Repos Forest
palette in [`src/theme.css`](../../src/theme.css). After changing that palette,
run `npm run sync-tokens`. A test fails when the generated file is out of date.
All panel styles are plain CSS scoped under `.lr-root`.
