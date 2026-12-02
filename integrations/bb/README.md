# Local Repos for bb

A [bb](https://getbb.app/) plugin that adds a **Local Repos** tab to the side
panel of each bb thread. When the thread's checkout belongs to a project that
Local Repos knows, the tab shows:

- project metadata and stack
- findings that need attention
- Git branch, working-tree and push state, and recent commits
- dev-server status
- every report's age and result
- the project's scripts

It links to the project in Local Repos. The tab stays hidden on machines where
the Local Repos helper is not running.

The plugin reads Local Repos only through its authenticated MCP endpoint. It
never uses the browser's REST API. Its reads cannot run checks, install
packages, start servers, or fetch from Git remotes. Actions are planned in
[phase 3](../../docs/plan/bb-plugin.md#12-phases).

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

bb-managed Git worktrees outside your Local Repos folders fall back to their
main checkout. The panel says so. Helpers without `resolve_path` can only match
a folder that is exactly a project root.

## Set up

1. **Enable MCP in Local Repos** with a dedicated `bb` client. Generate a token:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

   Add the client to your owner-only Local Repos MCP configuration, for
   example `~/.config/local-repos/mcp.json` (see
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

2. **Create the credential file** on each machine where bb runs threads:

   ```sh
   mkdir -p ~/.config/local-repos
   printf '{"url":"http://127.0.0.1:4318/mcp","token":"%s"}\n' '<the token>' > ~/.config/local-repos/mcp-client.json
   chmod 600 ~/.config/local-repos/mcp-client.json
   ```

   The file uses the same format as the Local Repos stdio bridge. The plugin
   rejects it if it is a symlink, readable by others, or points anywhere other
   than `127.0.0.1`.

3. **Start Local Repos** with MCP enabled, then scan or connect your projects
   folder in the Local Repos UI:

   ```sh
   LOCAL_REPOS_MCP_CONFIG="$HOME/.config/local-repos/mcp.json" npm run app
   ```

4. **Install the plugin** in bb from this directory:

   ```sh
   cd integrations/bb
   npm ci
   bb plugin install .
   ```

   Use `bb plugin dev` to rebuild and reload while editing.

Open **Settings → Plugins → Local Repos** for the connection check. It shows,
for each machine, whether the helper, MCP, and credential work, and which grants
the `bb` client has.

## Settings

| Setting | Default | Purpose |
| --- | --- | --- |
| Helper URL | `http://127.0.0.1:4318` | Loopback address of the helper on each machine. |
| Local Repos URL | `http://127.0.0.1:5180` | Opened by **Open in Local Repos** (`/?project=<id>`). |
| Credential file | `~/.config/local-repos/mcp-client.json` | Read on the machine that owns the checkout. |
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
