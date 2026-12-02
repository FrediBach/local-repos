# Local Repos

A local project library with README introductions, package search, vulnerability audits, React Doctor scores and findings, Lighthouse frontend audits, unused-package scans with Knip, outdated-package scans and bounded updates, monorepo workspaces, disk usage and dependency cleanup, technology filters, Git activity, and development previews. Built as a proof of concept with a restrained interface inspired by Dieter Rams, in light and dark themes.

## Run locally

Requires **Node.js 22.12 or newer** and npm. Git must be on your `PATH` for the helper's Git metadata.

```sh
npm ci
npm run build
npm run app
```

Open **http://127.0.0.1:5180**. This serves the built app and starts its local helper together, without source-file watching or hot reload. The helper listens on `127.0.0.1:4318`; the app server proxies `/api` requests to it. Both ports must be available. Press **Ctrl+C** to stop both.

For later daily use, run only `npm run app`. It requires an existing build and tells you to run `npm run build` if one is missing. After updating Local Repos, stop the app, run `npm ci` and `npm run build`, then start `npm run app` again. The helper runs from the current source; rebuilding refreshes the browser app. Automatic repository scans still follow **Settings → Watcher**.

For development, use `npm run dev` for frontend file watching and hot reload; restart it after helper code changes. Both commands use the same browser address, keeping your saved workspace and preferences. Run one mode at a time. See the [development guide](docs/development.md) for commands and checks.

Screenshot capture also needs Playwright's Chromium browser, installed once from this directory:

```sh
npx playwright install chromium
```

On startup, the app restores your saved directory before showing projects. Labeled sample projects and illustrative previews appear only when no directory is saved. Connect your own directory to replace them.

## Appearance and keyboard navigation

After syncing projects with the local helper or loading commit history, a small **global commit activity heatmap** appears in the header between the local-status badge and **Change directory**. It shows the last 13 weeks of cached daily counts (UTC), summed across the current workspace’s cached repositories, with monorepo history counted once. Connecting, manually syncing, and watcher syncs refresh this cache automatically, reading local history for up to three repositories at a time. Failed reads preserve previous cached counts. Under **Settings → Interface → Global commit heatmap**, optionally enter an exact **author email**; leave it blank for all authors. Saving a changed author refreshes activity when connected to the helper. Counts for different author selections are never mixed, and the heatmap tooltip identifies the selection. You can also refresh counts by opening project history with all branches and the matching author filter. Reopening the app only restores the cache; browser-only syncing does not run Git commands. Hover a square for its date and cached count; focus or hover the heatmap for cache coverage and age. Missing days are outlined, and partial or shallow coverage is muted. The cache survives reloads and offline use; forgetting the workspace clears it.

Project previews show a minimal commit-activity skyline along the bottom, in grid view, list view, and the project overview. Thin, square-topped bars sit flush with the image's bottom edge and match the card background in every theme, with a transparent background between them. A crisp 1-pixel contrasting border follows each bar's left, top, and right edges: dark in light mode and light in dark mode. The bottom stays open to merge into the card. Each bar represents one of the last 90 UTC days, with the newest day on the right; heights are scaled to that project's busiest day. The graphs reuse the header heatmap's cache and author filter, so syncing or loading matching project history refreshes both without extra requests. Monorepo packages share their repository's activity. Hover a bar for its date and count. Days with zero commits are left blank, preserving their place in the timeline; hollow marks indicate missing cached coverage, and shallow history is labeled in the tooltip. Projects without cached history have no graph.

The sidebar footer links to the project's GitHub repository and displays the current version, v0.5.

Use the **System / Light / Dark** selector in the top bar to choose a theme. System follows your operating system and updates when it changes. The preference is saved locally and applied before the first paint; if browser storage is blocked, changes still work for the current session.

Choose **Settings → Interface → Color scheme** to personalize the palette: **Forest** (the original soft greens), **Ocean** (cool blues), **Plum** (muted violet), or **Sand** (warm stone). Each option previews both light and dark mode and follows the top-bar mode selector. **Save settings** applies the scheme and stores it alongside your other settings, including across reloads and open tabs. Cancel discards the draft; saving Reset defaults restores Forest. Text, controls, and focus indicators use contrast-checked colors, while vulnerability and update status colors keep their meaning across schemes.

The interface uses larger, scalable text, higher-contrast colors, visible focus indicators, and reduced-motion support. Press **Tab** to reach **Skip to projects**. In a project dialog, use **Left / Right** to switch tabs, **Home / End** to reach the first or last tab, and **Escape** to close and return focus to the project. Tabs stay in a single horizontally scrolling row with readable labels and arrows when more tabs are available; the selected tab scrolls into view. Dialog summaries and content can be scrolled with the keyboard.

## Connect your projects

Choose **Connect directory**, then use either connection method:

| Method | Available features | Requirements |
| --- | --- | --- |
| Choose a local directory | Read-only scanning, metadata, basic Git details, favorites, cached browsing | Desktop browser with `showDirectoryPicker`, such as Chrome or Edge; permission to read the selected folder |
| Connect with the local helper | Scanning, full Git CLI metadata, disk usage, dependency cleanup, package audits, outdated scans and minor/patch updates, dev servers, screenshots, VS Code, Sourcetree, system file browser | Running helper and an absolute directory path, such as `/Users/you/Projects` |

The browser cannot reveal an absolute path or launch local processes. To enable local actions for a folder selected through the browser, reconnect it by entering its path in the helper form.

- Search names, descriptions, technologies, folder names, branches, and package names. Choose **Package name & version** beside search to find only projects that declare a matching dependency. Use `next@16.2.1` for an exact version or `next@16.*.*` for a wildcard range. Matching declared versions appear on the project cards. Use `⌘K` or `Ctrl+K` to focus search.
- Switch between grid and list views. Grid cards show report badges below the project title, aligned to the right. Combine quick filters for starred projects, vulnerabilities, outdated packages, uncommitted changes, and running servers, or open **All filters** for the full set.
- Open a project for its README, package metadata, current branch, latest commit, and origin link.
- Use each project’s **Actions** menu in grid or list view to rerun vulnerability, outdated-package, unused-package, React Doctor, Lighthouse, and disk-usage scans individually. Package, React, and frontend checks appear only for eligible projects. **Capture preview** offers **Automatic**, **Local project**, and **Project URL**, even when a preview already exists. You can also start or stop the project’s development server. Local actions require the helper and are disabled while another operation is busy; failed checks preserve previous successful reports and previews.
- Use **Add tags** on a project, or **Edit tags** in its actions menu or details, to organize projects with labels such as **work**, **private**, and **contributing**. Choose a suggestion or type a custom tag, then **Save tags**. Tags appear in both grid and list views; click one to filter, or use the **Tags** menu to select several or find **Untagged** projects. Tags also appear in **All filters** and general search.
- Use **Run checks** beside the directory path for workspace-wide issue/PR, outdated-package, vulnerability, React Doctor, and Lighthouse scans. **Capture previews** stays beside it. These actions include projects hidden by search or filters.
- Use **Synced …** to rescan, or configure automatic rescans in **Settings → Watcher**. The default is manual only; reopening the app restores cached projects without rescanning. After a helper restart, opening project history or invoking a helper action reconnects the workspace on demand.
- Browser folder permissions can expire; resync may request read permission again.
- Use **How it works → Forget this directory** to remove the saved workspace. This does not delete project files.

Only one workspace is displayed at a time. Metadata, captured previews, favorites, project tags, and the browser directory handle are stored in IndexedDB for this browser and app origin. Tags are saved independently of scanned metadata and survive rescans, helper restarts, and reconnecting the same directory using the same connection method. They belong to individual projects, including workspace members; repository files are never edited. Switching between `localhost` and `127.0.0.1`, or between development and preview ports, creates separate browser storage.

### Read project documentation

The **Overview** tab shows the README below the latest commit and above disk
usage. Its first heading and first prose paragraph appear immediately; choose
**Read more** to expand the document or **Show less** to collapse it.

When a project has Markdown files (`.md`, `.mdx`, or `.markdown`) inside its root
`doc`, `docs`, or `documentation` folder, a document dropdown lists them with
their folder structure. Choose a file to read it in full; **README** stays first
in the dropdown for returning to the project introduction. Embedded HTML and MDX
components are not executed.

Fenced code blocks marked `mermaid` render as diagrams in both README and docs.
Diagrams follow light/dark mode, and **Diagram source** reveals their original
text. Invalid or oversized diagrams show the source with a message. Rendering
happens locally in the browser; diagram links and scripts are disabled.

Both connection methods cache documentation for offline reading. Resync to
discover files after upgrading or changing project docs. Discovery skips hidden
and generated folders and helper symlinks, with limits of 200 files, 100 folders,
2,000 entries, and eight levels per project. Content reads are limited to 128 KiB
per file and 512 KiB per project; incomplete discovery and unavailable files are
labeled in the documentation section.

## Search and launch actions

Focus search or press **⌘K / Ctrl+K** to discover projects, actions, scripts,
filters, and workspace shortcuts. Suggestions include projects hidden by the
current filters. Choose a project to browse its available actions, or choose an
action first and then its project. You can also combine terms, such as
`finder my-app`, `my-app vulnerability check`, or `build my-app`.

- Open a project folder in Finder / your system file manager, your preferred
  editor, or your Git client.
- Rerun vulnerability, outdated-package, unused-package, React Doctor, and disk
  checks; start or stop development servers; view logs; or capture a preview.
- Choose **Run a script** to discover named scripts across projects, including
  custom scripts. Each suggestion shows its project, directory, and command.
  Selecting it launches the existing script in your terminal, where you can
  follow its output and stop it.
- Choose **Add or edit tags** for existing tag suggestions and custom labels,
  toggle favorites, read documentation, or review project todos.
- Find filters by tag, technology, branch, maintenance status, and other scanned
  metadata. Package suggestions complete dependency names and declared versions;
  **Package name & version** restricts suggestions and filtering to dependencies.
- Open settings, daily summaries, todos, resync, or scans across the workspace.
  Package updates and dependency cleanup open their existing review controls.

Use **↑ / ↓** to browse, **Enter** to select, and **Tab** to complete a project,
action category, or package. Tab never launches a script or helper operation.
**Escape** dismisses suggestions without clearing search; **Backspace** in an
empty scoped search returns to all commands. Ordinary typing continues to filter
the project library. Local actions show when a helper connection is required and
open the connection flow; running operations disable further helper actions.
Script names and displayed commands are checked against the current manifest by
the helper before launch. Search text itself is never executed.

## Custom filters

Choose filters, enter an optional search, and select a sort order, then click
**Save filter** above the project list. Name the shortcut to add it directly below
**Todos** in the sidebar's workspace list, marked with a filter icon. Selecting it restores
the saved filter combination, search text, search scope, and sort order against
the current workspace. Later changes to the live filters do not change the saved
shortcut; selected tags and technologies remain restrictive even when no current
project matches them.

Under **Settings → Custom filters**, edit a name to rename its shortcut, use the
up/down arrows to reorder shortcuts, or the remove button to delete them, then
choose **Save settings**. Names must contain 1–80 characters. **Cancel**
discards those edits. Custom filters are saved in this browser, shared across
directories, and included in configuration exports and imports. Importing settings
replaces the saved filter list; older exports without custom filters restore an
empty list. Resetting settings to defaults also clears custom filters when saved.

## Daily summary

Choose **Daily summary** in the workspace sidebar to review a workday across all connected projects, including projects hidden by library filters. This feature needs a **local helper** connection. It opens on today; choose another date, use the previous/next arrows, or choose **Today** to return. **Refresh** reads new commits without a full workspace rescan.

The summary includes commit, project, and branch totals, a project-by-project list of commit subjects, and a chronological timeline with exact times, authors, short hashes, and containing branches. Filter by **Project** and **Author** to prepare your own report. **Copy summary** and **Download** export the selected view as plain text for status reports or booking notes; if clipboard access is unavailable, a selectable report is provided.

Dates and times use your browser’s local timezone, including daylight-saving changes, and the day is determined by the commit’s committer timestamp. First and last commit times are reference points, **not measured working or billable hours**. Uncommitted work is excluded. History includes locally available local branches, remote-tracking branches, and detached HEAD commits; no fetch or remote request is made. A commit shared by several branches appears once per repository, with all containing branches listed. Branch labels describe the current history, since Git does not record which branch originally created a commit. Branch totals count each containing local or remote-tracking ref per repository.

Monorepo packages are grouped under their outermost workspace root and their repository history is counted once. Shallow clones and repositories that fail to load are identified in both the view and the export; a failed project does not hide successful results. Use **Retry summary** after resolving a failure. Summaries are read on demand and are not saved to the offline cache.

## Automatic todos

Choose **Todos**, directly below **Daily summary**, for important tasks from your latest successful scans. Each project contributes at most three grouped tasks: high or critical vulnerabilities, high package lag under your configured outdated-package thresholds, and React Doctor errors. Lower-priority findings, React Doctor warnings, and unused packages do not create todos. Number badges show active task counts in the sidebar and on project cards in both views; a project badge opens that project's tasks, and **All todos** returns to the full list.

Search task text, types, priorities, project names, paths, technologies, or tags.
Filter by **Projects**, **Task type**, and **Priority**; multiple selections in one
menu match any selected value, while separate menus combine. Counts show matching
tasks with the other filters applied. Remove individual filter chips or use
**Clear filters** to reset search and filters within the current project scope.
Sort by priority (critical first), project name in either direction, or newest /
oldest scan date. Tasks stay grouped by project; date sorting orders both tasks
and groups by their first matching scan, with unavailable dates last. Overview
totals and scan coverage describe the full scope, and a separate result count
shows how many tasks match. Todo controls are independent of the main project
list, stay active during scans and dismissals, and reset when leaving Todos or
changing directories.

Use **Review scan** to open the relevant project report, or **Dismiss** to hide a task. Dismissals are saved locally for the directory and survive reloads and unchanged rescans. New important findings bring the task back; successful scans remove resolved tasks automatically, and an issue that returns after a clean scan appears again. Failed scans retain the last successful findings. A directory metadata refresh preserves existing reports; run the relevant maintenance scan to check whether an issue is resolved. Automatic maintenance scans also update the list.

## End-of-day push reminder

At **18:00 in your local timezone**, Local Repos checks connected helper repositories for commits that have not reached origin and for uncommitted changes. Choose **Settings → Interface → End-of-day push reminder** to change the time or turn it off. The app must be open; opening it or returning to it after the chosen time also runs the check. It waits for other workspace actions and rechecks every five minutes afterward.

A persistent warning lists affected projects, including those hidden by filters. Open a project from the warning, choose **Recheck** after committing or pushing, or **Dismiss for today**. Dismissal is saved per directory and local day and shared across tabs. A later day can show a new reminder. Browser-only connections and the demo do not run Git checks.

The check reads current local branches and detached HEAD, counting shared commits once and grouping monorepo packages under their repository. It compares against **locally known origin branches**, without fetching or pushing. Fetch origin yourself if its state may be stale. Repositories without origin are skipped; missing origin history and failed checks are shown as unknown, never as fully pushed. Shallow clones may have incomplete history. No files are committed or pushed automatically.

## Filter and prioritize projects

Use the quick filters below search, or open **All filters**, to combine:

- **Maintenance:** vulnerability severity, clean or unscanned audits; outdated packages, major/minor/patch updates, high package lag, complete up-to-date scans, skipped packages, or unscanned projects; measured disk usage and dependency folders.
- **Project:** tags or untagged projects, starred or unstarred projects, Git working-tree status, development servers and scripts, and recent or inactive projects.
- **Metadata:** every detected technology, package managers, workspace roots or members, captured previews, README availability, branch, and license.

Different filters narrow each other. Multiple tags, technologies, or package managers match **any** selected value within that group. Sidebar favorites, running servers, and technology shortcuts use the same filters and preserve your other selections and search. General search also includes paths, authors, licenses, package managers, Git origins, and parent workspace names; package-only search retains its name and version syntax.

**All filters** uses compact dropdowns. Tags, technologies, and package managers
stay open while you select multiple values and offer a per-group **Clear** action.
Long lists include search; selected values remain available while searching.
Selections appear in the closed control, and active controls are highlighted.
**Escape** closes a dropdown first, then the filter panel, returning focus to its
opener.

Option counts reflect your search and the other filter groups, ignoring the current group so you can compare alternatives. Active filter chips stay visible when the panel is closed: remove one chip to broaden the results, or use **Clear filters** / **All projects** to reset filters and search. Filters apply equally to grid and list views and remain active while project metadata or stars change. Filter selections last for the current session.

Sort by vulnerability severity (then count), package lag, project or node_modules size, starred projects, name, technology, or newest/oldest activity. Missing reports, measurements, and activity dates sort last. Maintenance filters use the last saved results; an unscanned audit is never clean, and an outdated scan with skipped packages is never labeled fully up to date. Git cleanliness and missing node_modules require explicit metadata. Activity uses the last project update or commit, never the scan time. Disk thresholds include partial measurements when their measured lower bound already exceeds the threshold.

## Settings

The cog beside the top-right help icon opens **Settings**:

- **Badges & scores:** assign red, orange, blue, or neutral to each vulnerability severity; set orange/red package-lag thresholds, the major-version requirement for red, and whether any major update is orange. Expand **Score weights** to adjust major, minor, patch, and prerelease points and per-package caps. A preview shows the resulting colors and scores.
- **Filter thresholds:** set recent/active/inactive windows in days and large-project/node_modules size thresholds.
- **Watcher:** choose manual-only, periodic, or package-change scans; set the interval and select vulnerability, outdated-package, disk-usage, React Doctor, and Lighthouse checks.
- **Interface:** choose a color scheme, sidebar technology, project tag, and package-match limits; configure the end-of-day push reminder, running-server polling, and success-notification duration. A notification duration of 0 keeps it visible until dismissed; errors always remain visible.
- **Applications:** choose your code editor and Git client. Project action menus and detail buttons use these choices; defaults remain VS Code and Sourcetree.

**Save settings** applies changes immediately to cached project badges, package details, package-lag sorting, filter labels/counts, and batch lag totals. No rescan or helper restart is required. **Cancel** discards the draft; **Reset defaults** fills in the original values and takes effect when saved. Invalid values are highlighted and cannot be saved.

Settings are stored in localStorage for this browser and app origin, independently of the connected directory, and changes synchronize between open tabs. If storage is unavailable, the dialog reports the failure and keeps the previously applied settings. Package lag measures version distance, not release age in days; vulnerability labels and counts reflect the package manager's report after matched project ignore rules.

The desktop sidebar shows up to 50 technologies by default. Only the technology list scrolls, keeping workspace navigation and directory/help controls visible. Adjust the limit in **Settings → Interface → Technologies in sidebar**. Saved preferences using the old seven-technology default expand to 50; other saved limits are preserved.

### Preferred editor and Git client

Open **Settings → Applications**, choose **Code editor** and **Git client**, then **Save settings**. Choices persist across reloads, synchronize between tabs, and are included in configuration exports. Older settings and backups retain VS Code and Sourcetree as defaults.

- **Editors:** VS Code, VS Code Insiders, VSCodium, Cursor, Windsurf, Zed, Sublime Text, WebStorm, IntelliJ IDEA, PyCharm, PhpStorm, Rider, GoLand, CLion, RubyMine, RustRover, Android Studio, Xcode, Nova, BBEdit, Notepad++, and Visual Studio.
- **Git clients:** Sourcetree, Fork, GitHub Desktop, GitKraken, Tower, Sublime Merge, SmartGit, Git Cola, Git Extensions, and TortoiseGit.

The list shows supported launcher platforms, not detected installations. Opening an application requires a helper-connected workspace and the application installed on that computer. On macOS, the helper uses the installed application name. On Linux, enable the application's command-line launcher on the helper's `PATH` (for example, `code`, `zed`, `webstorm`, or `smerge`). On Windows, add the folder containing the actual executable (for example, `Code.exe`, `Fork.exe`, or `GitHubDesktop.exe`) to the helper's `PATH`; `.cmd` wrappers are not used. Restart the helper after changing `PATH` or updating Local Repos. Missing applications and unsupported platforms show an error with setup guidance. Opened applications remain running independently of the helper.

Launchers pass the selected project's registered local directory. GitHub Desktop uses its [local repository opening interface](https://github.com/desktop/desktop/blob/development/app/src/main-process/main.ts); SmartGit and Sublime Merge use their documented [SmartGit](https://docs.syntevo.com/SmartGit/Latest/Manual/GUI/Command-Line-Options) and [Sublime Merge](https://www.sublimemerge.com/docs/command_line) launch options. No custom executable or shell command can be entered through settings.

### Export and import configuration

Open **Settings → Backup → Export JSON** to download your saved settings (including watcher rules and color scheme), System/Light/Dark preference, favorites, and project tags. Save pending settings edits before exporting. The versioned JSON contains project identifiers, relative paths, and Git remotes for matching; it excludes remote credentials, absolute workspace paths, directory permissions, project files, previews, and scan results.

On the destination, connect your projects directory, then choose **Settings → Backup → Import JSON**. Settings and theme apply immediately. Favorites and tags merge with existing preferences, so importing never removes a local favorite or tag and additional repositories keep their preferences. The connected directory and scanned project metadata are preserved.

Matching uses compatible local IDs, Git remotes (including renamed or moved checkouts), and relative paths. Monorepo members are matched separately by their package paths. A different Git remote at the same location is skipped; multiple possible matches are skipped unless an ID or relative path resolves them. The result reports matched, missing, different, and ambiguous projects. Repositories without a remote need a matching ID or relative path; display names alone are never used.

Missing repositories do not prevent import. Add them and import the same file again to restore their preferences; skipped preferences are not automatically applied later. Importing without a connected directory restores global settings and theme only. Preferences retained from previously connected directories are also exported, but have only their saved IDs available for matching. Malformed or unsupported backups are rejected before saving, and failed saves keep the prior preferences. Files must be smaller than 5 MB.

## Automatic scans

Configure **Settings → Watcher**. End-of-day push reminders have separate controls under **Interface** and also run in manual watcher mode. After a helper restart, a due reminder may scan metadata to register the saved workspace again; it does not run package checks.

Watcher modes:

| Mode | Behavior |
| --- | --- |
| Only when I initiate a scan | Default. No automatic metadata or maintenance rescans, including on app startup. Use the existing sync and scan buttons. |
| Periodically | Refresh all projects after the chosen interval (1 minute to 7 days; default 60 minutes), then repeat that interval after each run finishes. Includes projects hidden by filters. |
| When a package changes | With the local helper, check known projects for package input changes every 5–300 seconds (default 15). Refresh metadata and run selected checks for affected repositories and their workspace members. |

Automatic runs always refresh project metadata and package declarations. Under **Include in automatic scans**, **Vulnerabilities** and **Outdated packages** are selected by default when automation is enabled; **Disk usage**, **React Doctor**, and **Lighthouse** are optional and off by default. Existing settings and older configuration backups keep the new checks off until selected. Package checks run only for projects with a package.json; React Doctor scans React projects, and Lighthouse scans eligible frontend projects using the same eligibility rules as their manual scans. Checks run sequentially, save each successful report, and continue after individual failures while retaining the last successful report. Failures appear in a notification. Automatic scans never install packages or apply updates.

Enabling automatic Lighthouse scans allows the helper to temporarily start eligible frontend development servers when no explicit `localRepos.previewUrl` is configured. Lighthouse loads the page in Chromium and uses the same server cleanup and report behavior as a manual scan. Chromium must be installed. React Doctor uses its existing source-analysis and scoring behavior. In package-change mode these checks run for affected or newly discovered projects; source-only changes do not trigger that mode, so use periodic or manual scans to refresh quality reports after source edits. Changing either option cancels the remaining automatic checks after the current request finishes.

A successful vulnerability scan that finds a **new critical issue** opens an alert dialog immediately. This applies to automatic scans, workspace audit batches, and individual project audits, including the first audit. The dialog groups affected projects, lists new critical package findings, and offers **Review audit** to open a project's **Vulnerabilities** tab. Scanning continues while the alert is open. Dismiss it explicitly or press Escape; clicking outside does not dismiss it.

Critical findings are compared with the last successful report, including the saved report after reloading the app. Unchanged findings do not alert again; new findings or escalations to critical do, even if the overall count stays the same. Summary-only increases also trigger an alert. Failed scans and loading cached projects never trigger one. A critical issue that disappears in a successful scan and later returns alerts again. Alerts use reported severity regardless of configured badge colors; if browser storage fails, repeat suppression lasts for the current session.

The browser tab's favicon marks **unread updates** received while the tab is hidden
or its window is unfocused. A red exclamation marks new high or critical
vulnerabilities; an amber dot marks other new vulnerabilities. A blue dot marks
newly open issues or pull/merge requests, new high-priority dependency updates,
or new React Doctor errors. Vulnerabilities take precedence, and the tab title
describes the unread updates. Returning to the visible, focused tab restores the
original icon and title without dismissing critical alerts or todos.

This uses results from existing checks, including synchronized helper reports;
it does not schedule additional checks. Cached findings do not alert on startup,
the first issue/PR report establishes a baseline, and ignored projects are
excluded. Unread indicators last for the current tab session and reset when you
change or disconnect the workspace. The installed app icon stays unchanged.

Package-change detection reads file metadata for package.json, npm/pnpm/Yarn/Bun lockfiles, pnpm-workspace.yaml, .npmrc, and .yarnrc.yml. A shared workspace input change also affects its member packages. It does not traverse node_modules or follow symlink targets. New projects outside the known project directories need a manual or periodic rescan. Enabling change watching after a helper restart first refreshes the workspace and runs the selected checks to establish a baseline.

The watcher runs while the app is open and online, waits for existing app actions, and avoids overlapping runs in the same tab. Browser background throttling or computer sleep can delay scans; this is not a system background service. Changing to manual mode stops queued checks after the current request finishes. Changing or forgetting the connected directory clears its schedule. The workspace watcher status beside the directory sync status shows activity and failures; hover it for the next scheduled scan or change check. Use a single tab for automatic scans.

Browser directory connections support periodic metadata scans only. They never request folder permission automatically: use **Synced …** to restore expired permission. Vulnerabilities, outdated packages, disk usage, React Doctor, Lighthouse, and package-change watching require the local helper. Rebuild with `npm run build` and rebuild with `npm run build` and restart `npm run app` after updating Local Repos to load the helper's watcher endpoint.

## Commit history

The project's **History** tab shows a daily commit heatmap for the last 365 days and a paginated, all-time commit log. Choose **All branches** and **All authors**, or combine a specific branch and author. The calendar and log use the same filters; the calendar counts all matching commits in its date range, including commits on other log pages. Dates in the calendar are grouped in UTC. The log shows commit subjects, short hashes, authors, and relative timestamps; hover a hash or timestamp for its full value.

History requires the local helper and Git, loads when the **History** tab opens, and can be refreshed independently. All branches includes local branches, locally available remote-tracking branches, and detached HEAD commits, deduplicated by commit. It does not fetch remotes. A specific branch includes all commits reachable from its tip. Monorepo packages show the repository's history, and shallow clones display only locally downloaded commits. Empty repositories, projects without Git, and helper failures have explicit states.

The heatmap, commit log, and grouped outdated-package cards are local adaptations of the public shadcn.io [commit frequency heatmap](https://www.shadcn.io/blocks/changelog-commit-frequency-heatmap), [commit log](https://www.shadcn.io/blocks/changelog-commit-log), and [dependency updates](https://www.shadcn.io/blocks/changelog-dependency-updates) designs, styled for this app's light and dark themes. They do not include the site's licensed block source.

## Packages, disk usage, and maintenance

Project details are split into focused tabs: **Overview** shows the preview, metadata, and latest commit, with disk usage and dependency cleanup at the end; **History** contains the commit log; and **Development** holds the server, scripts, preview capture, and logs. **Packages** lists declared dependencies, while **Vulnerabilities** and **Updates** show their respective reports and actions. **Metrics** shows lines of code by type and unused-package results. **React Doctor** and **Lighthouse** appear for eligible projects, and **README** shows the project documentation.

Open a project’s **Packages** tab to inspect its runtime, development, peer, and optional dependencies. Package search works with either connection method and matches names case-insensitively, including scoped names. Versions are the ranges or other specifications declared in the selected project’s `package.json`, not resolved or installed versions. Resync existing workspaces to load the new dependency metadata. Monorepo subprojects appear as separate searchable projects. List view groups them under their repository; grid view shows individual cards with dashed borders and directory-path titles such as `needlescript/dist-lib`. Transitive dependencies are not included in package search.

Add `@version` or `@range` to a full package name to find declarations compatible with that version or overlapping that range. For example, `next@16.2.1` matches `16.2.1`, `^16.0.0`, and `>=15`; `next@16.*.*` matches `^16.2.1` and `>=15`, but not `^15.0.0`. Scoped names work too, such as `@types/react@19.*.*`. Version search supports npm semver syntax, including `16.*`, `16.x`, `^16.0.0`, and `>=16 <17`. Prereleases follow npm’s explicit opt-in rules. Tags, local paths, Git URLs, aliases, and workspace/catalog protocols remain searchable by name but are not resolved for version searches. The same syntax works in both search scopes and the **Packages** tab; name-only searches still match partial names.

In **Overview → Disk usage**, select **Measure disk usage** to measure the entire project and its root `node_modules`. This requires the local helper and runs on demand or when enabled in the watcher; ordinary metadata scans do not traverse dependency trees. Measurements include hidden files, Git data, and build output, use allocated disk blocks where available, count hard links once, and do not follow symlinks. Scans stop after 20 seconds, 250,000 entries, or 128 directory levels; incomplete results are explicitly shown as lower bounds. Measurements show their timestamp and also appear on project cards.

After measuring, **Delete node_modules** opens a confirmation for that project. It permanently removes only the root dependency directory, keeping source files, lockfiles, and nested workspace dependency directories outside that root `node_modules`. Linked or non-directory targets are rejected. The helper refuses cleanup while it is starting, running, or stopping that project’s development server, capturing a preview, measuring storage, auditing packages, or checking outdated versions. Stop other tools using the directory before deleting. Disk usage is measured again after deletion. Reinstall dependencies with the project’s package manager before running it again; Local Repos does not provide a general-purpose install action.

In **Vulnerabilities → Scan for vulnerabilities**, the helper runs the detected package manager’s audit against the existing lockfile, including development dependencies. It supports npm, pnpm, Yarn Classic (1.16+), modern Yarn (2.4+), and Bun (1.2.15+). Bun requires a text `bun.lock`; binary-only `bun.lockb` projects receive an explanatory error. The package manager must already be installed. See the audit documentation for [npm](https://docs.npmjs.com/cli/v11/commands/npm-audit/), [pnpm](https://pnpm.io/cli/audit), [Yarn Classic](https://classic.yarnpkg.com/lang/en/docs/cli/audit/), [modern Yarn](https://yarnpkg.com/cli/npm/audit), and [Bun](https://bun.com/docs/pm/cli/audit). Audits do not install dependencies, run lifecycle scripts, or apply fixes. Modern Yarn’s temporary install-state cache is redirected outside the project and removed afterward.

Audits contact the configured package registry and send dependency names and versions. Results show severity counts, affected packages, vulnerable ranges, available fix information, and advisory links where supplied. Counts follow each package manager’s reporting conventions and configured advisory exclusions. Network errors, unsupported output, missing lockfiles, and timeouts are reported as failures, never as clean scans. Audits are limited to 60 seconds per command and 8 MiB of output. Windows audits currently require Bun; npm, pnpm, and Yarn command shims are not supported by this helper’s shell-free execution.

Eligible active findings offer **Install compatible fix** in **Vulnerabilities**. This separate action requires the local helper and runs only when selected; scanning never installs fixes. It rechecks the finding with a fresh audit, then installs a supported stable minor or patch update within the dependency’s current major version. For a transitive finding, the button identifies the existing direct parent dependency when the audit supplies one. Peer dependencies, unsupported declarations, and transitive findings without a supported parent need manual updates. A reported fix may require a major upgrade; this action will not install that upgrade.

Compatible fixes pin the changed dependency to an exact version, update the lockfile and installed dependencies, and disable lifecycle scripts. Stop the project’s development server first. An install attempt clears related cached maintenance reports, including after a partial failure, and refreshes dependency metadata. A fresh audit afterward shows any remaining findings; an installed update does not imply that every vulnerability is resolved. Inspect project changes and run its checks after updating.

Project vulnerability exclusions are read from [Trivy-style `.trivyignore`](https://trivy.dev/docs/v0.56/configuration/filtering/) files (`.trivignore` is also accepted). Put one CVE or GHSA ID per line, optionally followed by `exp:YYYY-MM-DD` and an inline `# reason`. Blank lines and comments are accepted; expired rules stop applying at midnight UTC on the expiration date. YAML ignore files, path-scoped rules, and custom Trivy configuration are not supported.

```text
# This code path is not used by this project
CVE-2026-12345 exp:2026-12-31 # Not reachable in our deployment
GHSA-xxxx-yyyy-zzzz
```

Rules come from the audited lockfile directory: the project root for independent packages, or the declared workspace root for shared audits. A member's own ignore file does not suppress the whole workspace. Matching findings remain at the bottom of the list with neutral **Suppressed** labels and rule details, and are excluded from badges, severity filters, critical alerts, and security todos. Mixed packages retain their active advisories; npm dependency-only findings are suppressed only when all their reported causes are suppressed. Summary counts without matching advisory details remain active.

When a report supplies GHSA IDs but the ignore file uses CVEs, the helper may query the [public GitHub advisory API](https://docs.github.com/en/rest/security-advisories/global-advisories) to verify aliases. Only public advisory IDs are sent, without credentials or project paths. Lookups are bounded to 40 advisories, four concurrent requests, and ten seconds per audit. Failed or limited lookups leave unmatched findings active and show a warning. Invalid rules also produce warnings; unreadable, linked, or oversized ignore files fail the audit and preserve the previous successful report.

Run **Scan again** after changing ignore rules or to refresh expired suppressions. Package-change watching detects edits to both ignore filenames when vulnerability checks are enabled. Cached reports retain the suppression decisions from their scan time; ordinary metadata rescans do not reinterpret them.


Disk measurements and successful package scan results are cached with timestamps, including across helper restarts. They describe the last measurement or scan: refresh disk usage or scan again after project changes. Failed scans keep the previous successful result visible.

Use **Run checks → Scan vulnerabilities** to audit every project in the workspace, including projects hidden by filters. The local helper processes one project at a time and saves each successful result immediately. Progress shows the current project, completed scans, projects with vulnerabilities, and failures. A missing package manifest or supported lockfile is reported for that project and the queue continues. **Stop after current** finishes the active audit and then stops; keep the app open while scanning. Preview capture, resync, directory changes, and other project actions are disabled until the scan finishes or stops.

Projects with reported vulnerabilities show a shield icon and count in both grid and list views. The color represents the highest reported severity. Defaults are red for critical/high, orange for moderate, blue for low, and neutral for informational findings; change the mapping in **Settings → Badges & scores**. Hover for the severity breakdown and last scan time, or click to open **Vulnerabilities** and review the report. Clean and unscanned projects have no warning icon. A failed rescan keeps the previous result and its icon; a successful clean scan removes it.

Use **Updates → Scan for outdated packages** for one project, or **Run checks → Scan outdated packages** above the project list for the whole workspace, including projects hidden by filters. Scans run one project at a time, save results immediately, and support **Stop after current**. The global progress panel sums lag points from successful results in that scan; failed projects retain their previous saved reports and do not contribute to that run’s total. No dependencies are installed or updated.

Outdated scanning uses the detected, already installed package manager: [npm](https://docs.npmjs.com/cli/v11/commands/npm-outdated/), [pnpm](https://pnpm.io/cli/outdated), [Yarn Classic](https://classic.yarnpkg.com/lang/en/docs/cli/outdated/), Yarn 2.3+’s [resolved package info](https://yarnpkg.com/cli/info) and [registry info](https://yarnpkg.com/cli/npm/info), or [Bun 1.2+](https://bun.sh/docs/pm/cli/outdated). It checks direct dependencies in the selected project’s manifest, including development and optional packages, against the configured registry. A regular manifest and the manager’s lockfile are required; resolved versions must be available to the manager. npm also falls back to exact versions in `npm-shrinkwrap.json` or `package-lock.json` when dependencies have been removed (lockfile versions 1–3; up to 8 MiB). Peer-only requirements, local/workspace/catalog/Git/aliased dependencies, and uncomparable versions are listed as skipped. Workspace members use the shared lockfile and are scanned separately; transitive dependencies are outside this scan. Commands are limited to 60 seconds and 8 MiB of output, with a 120-second deadline for the whole project scan. Modern Yarn uses two info commands; npm verifies omitted packages with up to four registry lookups at a time so silent omissions cannot be mistaken for current packages. Missing tools, unsupported output and registry errors fail the scan. Windows currently requires Bun or running the helper in WSL.

Outdated results compare current versions with the registry’s latest version. By default, each package contributes points from its highest changed version component: **10 per major version**, **1 per minor version (up to 5)**, or **0.1 per patch version (up to 1)**. A prerelease-only gap contributes 0.1. Lower components are ignored when a higher component differs, and versions ahead of the latest release are not scored as outdated. The project’s lag score is the sum of those points; it indicates version distance, not release age or security risk.

Project cards show a package icon and lag score in both views. By default, small gaps use muted styling. Orange indicates a major upgrade or a score of 10 or more. **Red requires at least 100 points and at least one package two or more major versions behind.** With these defaults, numerous small updates alone never trigger red. Thresholds, weights, and the major-version requirement can be changed in **Settings → Badges & scores**. Click the icon to open **Updates** for current/latest versions, per-package points, scoring details, and the last successful scan time. Uncomparable packages are listed as skipped and excluded from the score, so partial results are never presented as fully up to date.

## Monorepos

Both connection methods discover workspace patterns from `package.json` (`workspaces` arrays or `workspaces.packages`) and `pnpm-workspace.yaml`, including glob patterns and `!` exclusions. Each package appears separately with its own scripts, dependencies, README, preview, and development server. Labels identify its parent repository and package path. Members inherit the root package manager and Git information. Resync to discover newly added members.

The helper uses the shared lockfile for package maintenance. Outdated scans and updates target the selected member; vulnerability audits cover the shared workspace lockfile and may report findings from sibling packages. Updates and dependency cleanup are blocked while a related server, preview, or maintenance action is active. Dev servers for separate apps can run independently.

## Minor and patch updates

After an outdated scan, use **Updates → Update patches** or **Update minor versions** with the local helper:

- **Update patches** finds the highest stable release within the installed major and minor version (for example, 1.2.0 → 1.2.4).
- **Update minor versions** includes patches and finds the highest stable release within the installed major version (for example, 1.2.0 → 1.9.3).

Each action refreshes resolved versions and queries published releases, including compatible releases on older major lines. It updates direct runtime, development, and optional dependencies with simple numeric, caret, or tilde declarations. Peer-only requirements, duplicate declarations across dependency groups, complex ranges, prereleases, and local/workspace/catalog/Git/aliased dependencies are skipped and reported.

Updated dependencies are **pinned to exact versions** in package.json. The installed package manager updates its lockfile and dependency tree; a workspace member uses the shared lockfile. Lifecycle scripts are disabled. Other dependencies may be resolved by the package manager as part of installation. An installation failure can leave partial changes, so inspect the files before retrying. Outdated, audit, and storage reports are cleared for the related repository after an update attempt, and project metadata is refreshed. Scan again for fresh reports.

Commands use [npm install](https://docs.npmjs.com/cli/install/), [pnpm add](https://pnpm.io/cli/add), [Yarn add](https://yarnpkg.com/cli/add), or [Bun add](https://bun.sh/docs/pm/cli/add), depending on the project. No major version updates, forced peer-dependency overrides, or automatic updates are performed. Following the initial outdated scan, registry lookups and installs have a combined four-minute deadline, a two-minute per-command timeout, and an 8 MiB output limit.

### React Doctor

Use **Run checks → Scan React projects** above the project list to scan every React project in the connected workspace, including projects hidden by filters. Other projects are skipped. Open a React project's **React Doctor** tab to scan it individually. Global scans run sequentially, save each result immediately, and support **Stop after current**. These actions require the local helper; rebuild with `npm run build` and restart `npm run app` after updating Local Repos to load the endpoint.

Scanned React projects display a score badge on their cards, including healthy scores. Click the badge to open the findings tab. The tab shows the score out of 100, errors and warnings, affected files, and the last scan time. Search findings or filter by severity and category; expand a rule to read guidance and file locations. Reports remain available after rescans, helper restarts, and browser reloads. Failed scans retain the previous saved report. Scan again after changing source or configuration; package update attempts clear reports for the affected repository.

The helper runs its installed [React Doctor](https://github.com/millionco/react-doctor) against the selected project's full source, including a single selected workspace member. It does not install tools into the repository or apply fixes. Project configuration and ignore rules apply. Each scan has a two-minute deadline and an 8 MiB output limit. React Doctor's supply-chain check is disabled here; use **Scan vulnerabilities** for package audits.

Source analysis runs locally. React Doctor sends diagnostic details to its scoring service to calculate the official score. When scoring is disabled or unavailable, findings are still shown and the score is labeled unavailable. Incomplete scans and scans with no supported source files also show an unavailable score and explain the limitation; they are never presented as a clean bill of health.

### Lighthouse

Use **Run checks → Scan frontends with Lighthouse** above the project list to run [Lighthouse](https://github.com/GoogleChrome/lighthouse) on eligible frontend projects, including those hidden by filters. Scan one project from its **Actions** menu or **Lighthouse** tab. Workspace scans run sequentially, save each successful report, and offer **Stop after current**. Lighthouse requires the local helper and Playwright Chromium (`npx playwright install chromium`). Rebuild with `npm run build` and rebuild with `npm run build` and restart `npm run app` after updating Local Repos.

Eligibility uses the selected `dev`, `start`, or `serve` script, in that order. Recognized commands include Vite, Next.js, Astro, Nuxt, Angular, Vue CLI, webpack dev servers, Parcel, and Create React App. Build/watch commands, backend servers, native apps, and React libraries without a frontend server are skipped. Custom launchers and compound scripts can opt in by setting `localRepos.previewUrl` in `package.json` to the frontend's HTTP(S) URL. A dependency on React or a package homepage alone does not qualify. The helper rechecks the manifest and verifies that the page serves successful HTML before auditing it.

The configured preview URL takes precedence; otherwise Lighthouse reuses or temporarily starts the local development server. Temporary servers stop after the scan, while servers explicitly started by you stay running. Lighthouse opens a fresh desktop Chromium session without authentication and tests one page. Local development builds can score differently from production builds; a configured URL may reflect deployed code rather than your current checkout. The scan may execute the project's startup script and load the page's network resources.

The card badge shows the **performance** score, not an average. Click it for separate performance, accessibility, best practices, and SEO scores, load metrics, scan date, tested URL, and searchable audit details. Expand audits for guidance and affected resources; filter by category and status, including manual checks and unavailable results. Scores use Lighthouse's 90–100 / 50–89 / 0–49 bands. Missing scores remain unavailable, and partial results carry scan notes. Automated accessibility checks do not replace manual review.

Successful dated reports survive rescans and reloads. Failed scans retain the previous report; package update attempts invalidate reports for all affected workspace packages. Install target-project dependencies before starting local scans. Lighthouse runs with a two-minute analysis limit, in addition to bounded startup and page checks, and the helper releases browser resources on completion, failure, or shutdown. The bundled Lighthouse version is pinned for compatibility with this app's Node.js minimum.

### Code metrics

Open **Metrics** in a project overview to see the total nonblank source lines,
source-file count, and a chart of lines by code type. Both browser and helper
connections collect these metrics during directory scans; use **Synced …** to
resync after changing files or upgrading. Results are cached for offline use.

The **Lines per file** section shows file and line counts plus the average,
minimum, maximum, and median lines per file. Choose **All file types** or a
specific **File type** to change the statistics. Average and median display up to
one decimal place. Empty and blank-only source files count as zero lines; a scan
with no counted files shows dashes for statistics. Partial scans use only files
successfully read. Older cached results need a resync to collect these statistics.

The **File size distribution** bar graph follows the same file-type selector.
Its x axis shows inclusive ranges of nonblank lines per file and its y axis shows
the number of files in each range. Up to 100 equal-width ranges are chosen
automatically for the selected files, starting at zero; empty ranges remain
visible. Dense charts show fewer axis labels to keep them readable; hover a bar
for its exact range and count. **View file counts by range** also reveals all
counts in a table. Resync existing scans to use the finer ranges.
The chart scrolls horizontally on narrow screens. Resync older cached scans to
collect distribution data; partial distributions only include successfully read files.

**Largest files** lists up to ten files with at least **500 nonblank lines**, in
descending line-count order (path order breaks ties). It follows the same file-type
selector and shows each file's project-relative path, type, and line count. Each
type has its own top ten, so filtering can reveal files outside the overall top
ten. The scan's ignore rules and limits apply; partial scans only list files read
successfully. Resync older cached scans to collect this list.

Types are identified by extension or known filenames. Counts include comments,
markup, styles, and configuration (such as JSON and YAML); blank lines and
unrecognized types, including prose documents, are excluded. Root and nested
`.gitignore` rules apply, including negation. Workspace members inherit ancestor
rules within the selected directory; global Git excludes and `.git/info/exclude`
are not read. Rules apply to tracked and untracked files alike.
Dependency/build folders, lockfiles, binaries, and helper symlinks are skipped.
A parent project includes child packages, so totals across overlapping projects
should not be added together. Nested Git checkouts are counted separately.

Each project is limited to 20,000 directory entries, 2,000 folders, 20 levels,
1 MiB per source file, 64 KiB per ignore file, 32 MiB total reads, and a ten-second
scan budget. Incomplete or unreadable scans are labeled **partial** with notes;
unreadable ignore files cause their folders to be skipped. Older cached projects
show a resync prompt rather than a zero count.

### Unused packages with Knip

Open **Metrics → Scan for unused packages** on a helper-connected project. Local Repos includes a pinned version of [Knip](https://knip.dev/), so the target project does not need its own Knip installation. Rebuild with `npm run build` and rebuild with `npm run build` and restart `npm run app` after updating Local Repos to load the new endpoint.

The scan analyzes source files and tooling using the project's existing Knip configuration and reports potentially unused `dependencies` and `devDependencies`. Findings include the declared version, dependency type, and package.json line when available. Peer and optional dependencies are outside this report; Knip's referenced optional-peer findings are not unused packages.

Monorepos are analyzed from the workspace root, with only the selected project's package.json findings displayed. This preserves shared dependency usage across workspace members. Existing ignore rules and entry-point configuration apply. Review findings before removing packages: dynamic imports and custom entry points can require [Knip configuration](https://knip.dev/overview/configuration). Install the project's dependencies first so its tooling configuration can load. Knip may evaluate project configuration code, so use this action for projects you trust.

Scans run only when requested, with a two-minute timeout and an 8 MiB output limit. The helper runs its bundled CLI directly with JSON reporting; it does not install Knip into the project, apply fixes, or remove packages. Dependency updates and node_modules deletion in the same repository are blocked until the scan completes. No registry lookup is part of this action, though project configuration code runs with the helper's permissions.

Results and their timestamps are saved for cached browsing and survive metadata rescans and helper restarts. A failed scan retains the last successful report and displays the error; an unscanned project is never presented as having no unused packages. Scan again after source, configuration, or dependency changes. Package update attempts clear saved unused-package results for the related repository. Browser-only connections need the local helper for this feature.

## Following scan progress

Scan panels show the active project and the **current step**, with time spent in
that step and total elapsed time. This applies to workspace batches, individual
scans, automatic checks, directory connection and sync, and preview capture.
Progress is also visible inside an open project or connection dialog.
The current-step block keeps a consistent height as steps change; longer details
scroll within it, with extra vertical space in narrow panels.

Steps follow the work actually being performed: for example, registry queries,
React code analysis and score retrieval, Lighthouse page loading and audits,
development-server startup, and saving results. Some tools perform several
checks together; their combined stage remains visible until the next reported
step. The batch progress bar counts finished projects, including failures, and
does not estimate how far through the active project a tool is.

**Stop after current** lets the active project and its cleanup finish before
stopping the batch. Successful results and failure details remain available.
Restart the local helper after updating Local Repos to enable live step details;
an older helper can still return results without reporting intermediate steps.

Scan badges show styled tooltips on hover or keyboard focus, with result details
and readable ages such as **2 minutes ago**, **2½ hours ago**, **yesterday**, or
**last week**. This applies to vulnerabilities, package updates, React Doctor,
Lighthouse, and public issues/PRs. Press Escape to dismiss a tooltip.

## Frontend project scripts

The project action menu also offers a **Scripts** submenu with the same scripts as the Development tab. Select a script to run it in your configured terminal. The submenu is hidden when no additional scripts are available; the primary development server retains its separate start/stop action.

Open a project’s **Development** tab to find **Project scripts**, grouped into development, Storybook, tests, checks and formatting, builds, previews, scaffolding/code generation, and documentation. All variants remain available, such as `test:watch`, `test:e2e`, `lint:fix`, and `generate:component`. Unrecognized commands appear under **Other scripts**. The primary development server keeps its existing start, stop, and log controls.

The heuristic uses whole words in colon, dash, underscore, and camelCase script names, then recognizes commands for custom names. It understands common frontend tools and simple environment/package-runner wrappers. Task modifiers distinguish `build:storybook` from `storybook` and `test-storybook`. Empty scripts, npm’s placeholder test, lifecycle hooks, and pre/post hooks paired with another script are omitted. Discovery only reads metadata; it never runs scripts or installs tools.

**Run in terminal** uses the project’s detected npm, pnpm, Yarn, or Bun from that package’s directory, including individual monorepo members. Choose **Settings → Applications → Script terminal** to select Terminal, iTerm2, Ghostty, kitty, WezTerm, Alacritty, GNOME Terminal, Konsole, Xfce Terminal, Tilix, Terminator, MATE Terminal, or xterm. Options show their supported platforms (macOS and/or Linux). **Automatic**, the default for existing settings, opens macOS Terminal or an available Linux terminal. The choice is saved locally and included in configuration backups. Interactive generator prompts and test watch controls stay available. The helper checks that the displayed script still matches the current manifest; resync after editing scripts. Normal package-manager lifecycle behavior applies. **Copy command** also works when browsing without the helper or on platforms without terminal launching.

Install your selected terminal on the helper computer. macOS Terminal and iTerm2 may require permission in **System Settings → Privacy & Security → Automation**. Linux launchers must be on the helper’s PATH; restart the helper after changing it. An unavailable selection reports an error instead of switching terminals. Windows script launching is not supported. Warp is not currently included: its [URI scheme](https://docs.warp.dev/terminal/more-features/uri-scheme) cannot directly run script commands.

Terminal processes are independent of Local Repos: read their output and stop them in the terminal. They are not included in the running-server filter and do not stop when you disconnect the directory or shut down the helper. Finish terminal tasks before updating or removing their dependencies.

## Run a project and capture a preview

Connect through the helper, open a project’s **Development** tab, and select **Start server** or **Capture preview**. Lighthouse scans can also temporarily start an eligible frontend, including automatic Lighthouse scans when explicitly enabled in **Settings → Watcher**. Metadata discovery does not execute project scripts.

Use **Capture previews** in the workspace toolbar to capture every project in the workspace one at a time using the **Automatic** source. This includes projects hidden by the current filters. Progress shows the current project, completed count, successes, and failures; each successful preview updates the list and browser cache immediately. A failed capture keeps the previous image and continues to the next project. **Stop after current** finishes the active capture and its server cleanup before stopping the queue. Keep the app open while capturing; closing or reloading it discards the remaining queue.

Local startup uses the first available `dev`, `start`, or `serve` script in `package.json`. Projects need their dependencies already installed and their package manager available on the helper's `PATH`. npm, pnpm, Yarn, and Bun are detected from package metadata and lockfiles. Local Repos only installs dependencies when you explicitly choose a package update action.

Common Vite/SvelteKit, Next.js, Astro, Nuxt, Angular, Vue CLI, webpack, Parcel, and Create React App commands are recognized. Existing host and port settings are respected; supported commands receive a local hostname and free port when needed. Custom scripts can use the `PORT` environment variable or print a local HTTP(S) URL in their logs. The helper follows these announced URLs, including paths, instead of assuming every server runs on the assigned port. Use **Logs** to inspect startup failures.

Choose a preview source beside **Capture preview**:

- **Automatic** tries an explicit `localRepos.previewUrl` first, then the local app, then `package.json`'s `homepage`, and finally the public GitHub repository's About → Website setting, found through its Git origin. An unavailable or blank page allows the next source to be tried.
- **Local** tries the local app, then image assets in its repository, without looking up a deployed website.
- **Project URL** skips local startup and tries the configured preview URL, package homepage, and GitHub website. This also works for projects without a runnable development script.

Add these optional fields to a project's `package.json` to configure its deployed website or a specific preview route:

```json
{
  "homepage": "https://example.github.io/my-project/",
  "localRepos": {
    "previewUrl": "https://demo.example.com/my-project?theme=light#/gallery"
  }
}
```

URLs must be absolute HTTP(S) addresses without embedded credentials. Paths, query parameters, and hashes are preserved. Repository pages are not used as app previews. After updating Local Repos, rebuild with `npm run build` and restart `npm run app`; use **Synced …** to rescan your projects and load their URL metadata. Rescan after later changes to those package fields too.

Capture opens a fresh, unsigned-in Chromium page at 1440 × 900. It waits for visible content, fonts, images, and layout changes to settle, then retries nearly uniform images instead of caching a blank white preview.

If every eligible page fails, capture looks for an **Open Graph image**, then a **logo**, then a **favicon**. It checks website metadata and, in Automatic or Local mode, common image files in the repository. Project URL mode uses website assets only. Missing, corrupt, or unsupported images are skipped. Asset previews are converted to PNG and cached just like screenshots, so they work offline and survive helper restarts. Logos and icons are centered without stretching, and the project details identify the image kind and source webpage or repository path. This fallback also runs during **Capture previews** batches. If no usable image is found, the previous preview stays in place and the error includes available capture diagnostics. Capture can be repeated to refresh the preview.

A local capture starts the project's server if needed and stops it afterward only if capture started it. An already running server stays running. Starting a server or capturing locally runs the project's actual script with your local user permissions; use these actions for projects you trust. Changing or forgetting a workspace stops its running servers before disconnecting. The helper also terminates the servers it owns when it shuts down normally; closing the app tab alone does not stop them.

Fresh scans read local metadata only and make no website or GitHub requests. Capturing a website contacts that site; GitHub fallback may also query the public GitHub API. The lookup does not use GitHub tokens or your signed-in session, so private repositories, rate limits, and missing website settings can prevent discovery. A package homepage or explicit preview URL can supply the website directly.

## Production build and PWA

```sh
npm run build
npm run app
```

Open **http://127.0.0.1:5180**. The helper starts with the app. For a separate build preview, `npm run preview` serves the same build at **http://127.0.0.1:4173**; start `npm run helper` separately if you need local actions there. The preview address has separate browser storage.

The production build includes a web app manifest, icons, and a service worker that caches the app interface. Visit it online once, then use the browser's install action, or **Install Local Repos** when the browser exposes the installation prompt. PWA installation does not install or start the Node helper.

The cached interface, saved project metadata, and captured previews remain usable offline. Fresh scans need folder access or the helper, and local actions need the helper. API responses are not part of the service worker's offline cache; captured images are stored with workspace data in IndexedDB. Service worker behavior is enabled in the production build, not the Vite development server.

For a UI-only development session, use `npm run dev:browser`.

## Deploy to Vercel

Import this repository into Vercel with the repository root as the project directory. The checked-in `vercel.json` selects Vite, installs the lockfile with `npm ci`, runs `npm run build`, and publishes `dist/`. This deploys the browser app: demo projects, read-only directory access in supported browsers, and the installed PWA.

**The local helper is not deployed.** Vercel cannot access files or start development servers on a visitor's computer. To use helper features, run Local Repos locally and open `http://127.0.0.1:5180`, or use the local production preview described above. Starting the helper alone does not connect a Vercel-hosted page to it.

Vercel deployments automatically show a hosted-version dialog explaining browser features and local-only actions, with a link to the [GitHub installation instructions](https://github.com/FrediBach/local-repos#run-locally). Dismissal is remembered for the current tab session; **Hosted version** in the top bar reopens it. The connection dialog offers browser folder access and local installation guidance. Detection uses Vercel's build-time `VERCEL=1` flag for custom domains, with a `*.vercel.app` hostname fallback. Loopback addresses always keep the local experience.

Set the optional **`SITE_URL`** environment variable to your preferred public HTTPS origin, such as `https://your-domain.example`, then rebuild. It must not include a subdirectory, credentials, query, or fragment. Without it, the build uses `VERCEL_PROJECT_PRODUCTION_URL`, falling back to `VERCEL_URL`. Keep Vercel's **Enable access to System Environment Variables** setting enabled; see [Vercel's system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables). For another static host, copy `.env.example` to `.env.local` and set `SITE_URL` before building.

The production HTML includes a description, canonical URL, Open Graph and Twitter large-image cards, and WebApplication structured data. The same public origin is used for `/og-image.png` and the single-page `/sitemap.xml`. `/robots.txt` allows the public app and excludes `/api/`. Vercel preview, development, and custom nonproduction environments receive `noindex, nofollow` and disallow crawling, with no sitemap. Local builds without a public URL also omit canonical URLs and the sitemap and are marked noindex. Rebuild for the production environment when promoting a preview.

The app uses only `/`; projects and filters are local UI state. There is deliberately no catch-all rewrite, so missing assets, unknown paths, and `/api` requests remain 404s on Vercel. The service worker likewise only falls back to the app for root-page navigation. HTML, the manifest, service worker, and unversioned images revalidate; hashed `/assets/` files can be cached for a year. Response headers prevent framing and MIME sniffing, restrict referrer disclosure, and disable unused camera, microphone, and geolocation access. The configuration follows [Vercel's static configuration reference](https://vercel.com/docs/project-configuration/vercel-json).

The manifest includes a stable app ID, root scope, language, categories, theme colors, and install icons. The 192px and 512px icons have an opaque background, with the mark inside the maskable safe area; a separate 180px Apple touch icon and 32px ICO cover other launchers. To regenerate the checked-in images from `public/favicon.svg` and `design/og-image.svg`, run `npm run assets:generate`. The social image uses locally installed Helvetica Neue, Helvetica, or Arial fonts; regenerate it on a machine with one of those fonts. Ordinary builds use the committed PNGs and do not need a font or image-rendering step.

## Public issues and pull requests

Use **Run checks → Check issues & PRs** above the project list to scan all known public
GitHub.com and GitLab.com repositories. Each project's action menu also has
**Check issues and pull requests**. These checks require the local helper and
use the project's Git origin; GitLab subgroups and SSH origins are supported.
Private repositories, self-hosted servers and other providers are not supported.
No tokens, cookies or local Git/CLI credentials are used.

Public repositories still have API limits: GitHub allows **60 unauthenticated
requests per hour per public IP address**, shared with other apps and computers
using that IP. Each results page uses a request. A large workspace or frequent
rescans can exhaust this allowance. Rate-limit errors show the provider's reset
or retry time in UTC; the helper pauses further issue/PR requests to that provider
until then. GitLab checks can continue during a GitHub cooldown. Restarting the
helper clears its local cooldown but does not reset the provider's quota.
See [GitHub's rate-limit documentation](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).

Project cards show linked **issues** and **PRs** (or GitLab **MRs**) count badges,
including zero after a successful check. Hover or focus a badge to see a styled tooltip with the last
successful check expressed as a relative time. Failed or rate-limited checks keep previous counts and
report the failure. Repositories beyond the bounded scan limit (20 pages of 100
items per collection) keep their previous results instead of showing partial
counts. Packages sharing a repository are checked once in a workspace scan.

For automatic checks, enable **Settings → Watcher → Public issues and pull
requests** and choose a non-manual scan mode. Periodic mode uses its configured
interval. Package-change mode also checks remote activity at that interval, with
a five-minute minimum, even when local files have not changed. This requires the
app to remain open and online; the setting defaults off.

The first successful check establishes the baseline. Later checks show an in-app
notice for newly open issues or pull/merge requests, even when the total count
has not increased. Reopened items also qualify. Items opened and closed between
checks are not detected. The saved baseline survives app and helper restarts.

## Optional MCP access

The in-app Help dialog includes **Connect an AI assistant with MCP**, a step-by-step
guide to private configuration, helper startup, and HTTP or stdio client setup.

The local helper can expose project discovery, bounded project context, cached
reports, and local Git history to MCP clients without opening the browser UI.
MCP is **disabled by default**. Optional fresh checks and preview capture require
explicit capabilities. Development-server controls also require explicit grants.
Dependency maintenance uses explicit prepare/apply tools with separately configured
automation grants. There are no desktop-launch or script-launch MCP tools. Reports exist only if this helper
has them; MCP cannot read your browser cache, favorites, tags, or settings.

Create a JSON configuration outside all directories you intend to scan, for
example `~/.config/local-repos/mcp.json`. Restrict its directory to your account
and its file permissions to `600`. Generate a separate random token for each
client with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.
Replace both example paths and the token placeholder:

```json
{
  "enabled": true,
  "roots": ["/absolute/path/to/projects"],
  "clients": [{
    "id": "my-assistant",
    "token": "REPLACE_WITH_A_RANDOM_TOKEN",
    "roots": ["/absolute/path/to/projects"],
    "capabilities": ["read", "discovery", "git"],
    "disclosePaths": false,
    "discloseContent": true
  }]
}
```

`read` permits metadata/report reads, `discovery` permits explicit root scans,
and `git` permits local Git queries. `discloseContent` permits scanned README
chunks, existing preview images, and dev logs; it defaults to `false`. Absolute root paths
are omitted unless `disclosePaths` is enabled. Repository content remains
untrusted; URL credential stripping and terminal-control removal are best-effort
redaction, not a guarantee that content contains no secrets.

Start the helper with the configuration path in its environment:

```sh
LOCAL_REPOS_MCP_CONFIG="$HOME/.config/local-repos/mcp.json" npm run helper
```

Without the variable, the helper loads `~/.config/local-repos/mcp.json` when that
file exists. An invalid default file is ignored with a warning, while an invalid
file named by the variable stops the helper.

Use the same environment variable with `npm run app` to start the built UI too
(run `npm run build` first). The endpoint is `http://127.0.0.1:4318/mcp`, with an `Authorization: Bearer <token>`
header on every request. Credentials are loaded at startup; restart after changing
or revoking them. Keep configuration files out of repositories. The helper remains
local and the static hosted app has no MCP endpoint.

For command-based clients, create a separate owner-only client file containing
`{"url":"http://127.0.0.1:4318/mcp","token":"YOUR_TOKEN"}` outside scanned roots.
Run from this repository checkout:

```sh
LOCAL_REPOS_MCP_CLIENT_CONFIG="$HOME/.config/local-repos/mcp-client.json" npm run --silent mcp:stdio
```

The helper must already be running. The bridge does not start it, follows no
redirects, and prints diagnostics only on stderr. Keep `--silent` when invoking
through npm so its script banner does not corrupt protocol stdout. A host can
instead launch `node --import tsx server/mcp/stdio.ts` with this checkout as its
working directory and the client-file environment variable set.

Begin with `local_repos_list_roots`, then `local_repos_scan_root` using a returned
root ID and a unique `requestId`. Poll `local_repos_get_operation`, retrieve its
result, and use `local_repos_list_projects` / `local_repos_get_project` for context.
`local_repos_get_code_metrics` reads cached line counts per language and the
largest files. `local_repos_list_documents` lists the cached Markdown files from
`doc`, `docs`, and `documentation`. With `discloseContent`,
`local_repos_read_document` reads one of them in chunks. None of these touch
the filesystem.
`local_repos_get_remote_activity` reads cached public issue and pull request
counts, and `local_repos_check_remote_activity` (grants `analysis` and
`network`) refreshes them from GitHub.com or GitLab.com.
Tools that already know a local path can call `local_repos_resolve_path` with it
to get the project ID without enabling `disclosePaths`. Open a project in the UI
with `http://127.0.0.1:5180/?project=<id>`; this works for workspaces connected
through the helper.
Scanning is metadata-only. Cached report reads never trigger analysis. Daily Git
summaries accept explicit UTC start/end instants for a 22–26 hour calendar day;
Git inspection never fetches, commits, or pushes.

Pages default to 25 rows, with a maximum of 100 and additional byte limits.
Cursors expire when their snapshot changes. Each client has one active
operation (exact-generation stops may interrupt a pending operation), at most
100 admitted work items across the helper, and
bounded terminal-result retention (30 minutes, 200 records, 32 MiB). Daily roots
with more than 100 projects require a smaller configured scan root. Reusing a
request ID with identical arguments returns the admitted operation; changed
arguments conflict, and expired results never trigger a replay. Helper restart
loses operations, registrations, and reports. Rescan explicitly after restart.

The official SDK integration tests cover HTTP and stdio with protocol revisions
2026-07-28 and 2025-11-25. External host applications have not yet been verified;
HTTP clients must support configured bearer headers, and OAuth discovery is not
implemented. Single-project checks, preview capture, and browser reconciliation
are available; optional MCP batches remain deferred. See the
[helper architecture](docs/local-helper.md#optional-mcp-read-service) for details.

To enable fresh checks for a client, add `analysis` to its `capabilities` array.
`storage` needs only `analysis`; `audit` and `outdated` also need `network`.
`unused`, `reactDoctor`, and `lighthouse` additionally need `project-execution`:
these tools can execute repository configuration or project code. Preview capture
requires `preview`, `network`, and `project-execution`, for every source mode.
These grants permit effects; they do not sandbox project code or restrict its
network access. Keep `read` to retrieve report resources, and `discloseContent`
to retrieve preview images. For example, a client with
`["read", "discovery", "analysis", "network"]` can run storage, audit, and outdated
checks, but cannot execute project configuration or capture previews through MCP.

`local_repos_run_check` accepts `projectId`, `check`, and a unique `requestId`.
`local_repos_capture_preview` accepts `projectId`, `source` (`auto`, `local`, or
`website`), and `requestId`. Poll the returned operation, then read its result;
checks return dated report summaries and report resource URIs. Cancellation does
not abort shared work already running. Simultaneous preview requests for different
sources return a busy error.

`local_repos_get_dev_status` reads status, the helper-owned flag, and a stable
`processGeneration` token. `local_repos_read_dev_logs` requires content disclosure
and returns sanitized UTF-8 pages from a frozen tail snapshot (8 KiB by default,
16 KiB maximum per page). Start without a cursor to refresh output; pages do not
shift as output arrives. A changed generation resets the snapshot explicitly.
Log redaction is best-effort; logs remain untrusted and may contain secrets.

Grant `development`, `network`, and `project-execution` to enable
`local_repos_start_dev_server({ projectId, requestId })`. It revalidates the selected
`dev`, `start`, or `serve` script against the current manifest and shares an
existing helper-owned server when present. Grant `development` to enable
`local_repos_stop_dev_server({ projectId, processGeneration, requestId })`.
Obtain the generation from status; stale tokens cannot stop replacement processes.
Stops can interrupt the same client's pending start. Completion acknowledges
termination signals, while process-tree cleanup may still be running. Status,
logs, and stopping remain available for a known process after its directory moves;
starting code requires fresh filesystem and workspace validation.


Visible helper-connected browser tabs reconcile reports and externally active
work every three seconds and on focus. Development-server starts, stops, and
unexpected exits also update that shared revision. After a helper restart, the browser
re-registers its connected directory, including in manual watcher mode. Successful
cached reports remain visible with unknown freshness, with a compact **Cached reports**
disclosure beside the directory sync and watcher status (wrapping on narrow screens).
Open it for guidance, then use **Run checks** to refresh the relevant reports; explicit helper invalidations
remove stale reports from the browser cache. Browser-directory and hosted modes
are unaffected.

### Use with bb

[`integrations/bb`](integrations/bb) is a [bb](https://getbb.app/) plugin. It
adds a Local Repos tab beside each bb thread whose checkout Local Repos knows.
The tab shows Git, dev-server, report, finding, and script information for that
checkout.

To set it up, start bb (0.51 or newer), connect a folder through the local
helper, and open **Settings → Integrations → Set up bb**. Setup checks bb, then:

1. Adds a `bb` MCP client for the connected folder to
   `~/.config/local-repos/mcp.json`, or to the file named by
   `LOCAL_REPOS_MCP_CONFIG`. It creates the file if needed. Other clients are
   kept, and an existing `bb` token is reused. Choose the client's access:
   - **Full control** (default): checks, issue and pull request counts,
     previews, dev servers, server logs, the README, and package maintenance.
     Maintenance applies only a plan you review and confirm in bb.
   - **Read only**: metadata, cached reports, and local Git history.
2. Saves the matching credential to `~/.config/local-repos/bb-client.json`.
   Both files are owner-only.
3. Enables MCP in the running helper without a restart.
4. Installs the plugin's dependencies, then installs the plugin with bb's own
   CLI (`~/.bb/bin/bb plugin install`).

Run setup again to add another folder, change the access level, or repair the
installation. In bb, the tab offers only the actions the chosen access allows.
It runs project scripts in a bb terminal in the thread's workspace, and can
hand a finding to the thread's agent. Manual
steps and plugin settings are in the [plugin README](integrations/bb/README.md).

## Architecture

See the [architecture documentation](docs/README.md) for the runtime boundaries,
source map, frontend state and persistence, local helper services, and development
workflow. Agents working on this repository should read [AGENTS.md](AGENTS.md).

- **Interface:** React, TypeScript, Vite, Tailwind CSS, shadcn-style components built on Radix primitives, and Lucide icons.
- **Browser scanning:** `src/lib/filesystem.ts` reads a user-granted File System Access API directory handle. `src/lib/metadata.ts` parses package metadata and extracts the first README prose paragraph without evaluating project code.
- **Local cache:** `src/lib/storage.ts` stores a workspace, captured preview data, and favorites with IndexedDB.
- **Local helper:** `server/scanner.ts` reads bounded metadata files and invokes Git. `server/runtime.ts` manages dev processes, Playwright screenshots, and application opening. `server/app.ts` exposes the local API.
- **Maintenance:** `server/project-storage.ts` measures disk usage and removes root dependencies; `server/package-audit.ts` runs and normalizes package manager audits; `server/package-update.ts` resolves and installs bounded updates; `server/package-outdated.ts` checks available versions and `src/lib/outdated.ts` calculates conservative lag scores. Runtime guards coordinate these actions with server and preview work.
- **PWA:** `vite-plugin-pwa` generates the manifest and production service worker.

The helper binds only to loopback, checks the request host and origin, rejects cross-site requests, and requires `X-Local-Repos: 1` on mutating API requests. Project actions accept registered project IDs rather than arbitrary commands. It is intended to run locally alongside the app, not as a public network service.

Local Repos recognizes its own repository by its Git origin
(`github.com/FrediBach/local-repos`) and shows a “Thanks for contributing!” speech
bubble floating above its project name in grid and list views, even if the checkout
is renamed. The bubble does not add a row or push card details down.

Hover or keyboard-focus a project card’s branch name to see up to five recent
commits from the checked-out branch (or detached HEAD), with short hashes and
relative dates. The local helper refreshes this snapshot during directory sync;
no fetch is performed. Browser-only and older cached projects show the available
latest commit and indicate when recent history is unavailable.

## Git worktrees

The local helper discovers existing Git worktrees and shows which checkouts share
a repository. List view groups them by repository and checkout; grid view keeps
separate cards with branch and path context. Project counts include each
checkout's packages. Favorites, tags, ignored state, reports, and development
servers stay attached to each project.

Choose **Worktrees** on a card or in project details to see the cached inventory,
including main/linked roles, working changes, scan time, and availability.
**View package** opens the matching package in another checkout. If it does not
exist there, **View checkout** clearly offers the checkout overview instead.
Navigation does not switch branches, start processes, or alter library filters.
Search recognizes checkout context; the Worktree filter complements Branch.

Verified worktrees inside the connected folder can be discovered even in hidden
or deeper locations such as `.worktrees/`, within scan limits. Worktrees outside
the folder are informational: connect a folder containing them to use their
projects. Browser-only access cannot resolve Git pointer files and shows helper
guidance. Missing, locked, stale, partial, and unavailable inventory states are
shown explicitly; no automatic repair or removal occurs.

Daily summaries and commit activity count shared history once, including eligible
detached checkout tips. Push reminders retain each checkout's working changes.
Package installs, cleanup, and report invalidation remain within the selected
checkout's package workspace. Use different dev-server ports for simultaneous
checkouts. Sibling startup requests wait for earlier starts to finish becoming
ready so a late-announced fixed port cannot attach to the wrong checkout. Once
running, their servers stay independent; port conflicts are reported explicitly.

Use **Sync folder** after adding, moving, or removing worktrees externally.
Periodic metadata scans also refresh them; package-change watching may not notice
changes to worktree topology alone. This release supports existing worktrees.
Creation and removal from the interface remain a later phase of the
[worktree plan](docs/plan/git-worktrees.md).

## POC limits

- Both scanners look for repositories in the selected folder and up to two directory levels beneath it. Inside each detected repository, automatic discovery checks only its immediate subfolders for `package.json`, including repositories without a root package manifest. Declared workspaces continue to be searched up to eight levels beneath their root. Scans skip hidden folders, dependencies, and common build output. Browser scanning is limited to 500 folders and 250 projects; helper scanning is limited to 500 folders and 300 projects.
- Browser Git details come from readable `.git` files and reflogs. Commit messages may be unavailable after a clone, packed metadata can be incomplete, and linked worktrees need the helper. Uncommitted-change detection is available through the helper.
- README summaries and technology labels are heuristics. README content is rendered as Markdown with GitHub-style tables, task lists, and strikethrough; embedded HTML is ignored. Browser metadata reads are capped at 128 KiB; helper metadata files larger than 256 KiB are skipped.
- Monorepo roots and their subprojects are separate entries, grouped in list view and shown as individual cards in grid view. Grid subprojects have dashed borders and titles combining the parent directory with the package path. Every immediate subfolder containing `package.json` is included, even without workspace declarations. Only members declared in package.json or pnpm-workspace.yaml share their root’s package manager and lockfile; other subprojects retain their own package setup. Nested Git repositories stay separate. Project detection uses `.git`, `package.json`, or supported language markers such as `pyproject.toml`, `Cargo.toml`, and `go.mod`.
- Server logs belong to the current helper session. The helper's temporary screenshot files are removed on normal shutdown; successfully cached previews survive helper restarts in IndexedDB. Browser storage limits or clearing site data can remove cached content.
- Captures use a fresh browser session without authentication. Apps requiring login or interactive setup cannot be previewed automatically. Local startup has a 45-second readiness limit; each page capture has a 25-second rendering limit. A configured project URL can bypass local startup or select a custom route.
- GitHub website discovery supports public repositories on `github.com`. Other Git hosts need a package homepage or explicit preview URL. A deployed preview may differ from your local branch or uncommitted changes.
- Editor, Git-client, and file-browser opening depend on installed local applications and their supported platforms; configure them under **Settings → Applications**. Windows local dev-server startup and process-tree cleanup are not supported; **Project URL** capture does not require launching a local dev server and needs the helper and Chromium.
- Automatic rescans require an open app tab; there is no system background service or management of development servers launched outside Local Repos.

## Checks

```sh
npm run test
npm run typecheck
npm run build
```

Tests cover metadata parsing, browser scanning, helper scanning, and local API behavior. Build output is written to `dist/`.

React Doctor reports React and related code findings with file locations. `npm run doctor` scans the full project with scoring and telemetry disabled; it exits nonzero when error-level findings remain. Findings should be checked against the code before making changes.

### Reviewed dependency maintenance through MCP

Add `maintenance` to a client's `capabilities` to enable preparation. Package
updates and vulnerability fixes additionally require `network`; cleanup preparation
only needs `maintenance`. Keep `read` and `discovery` for project discovery and
report access. Preparation never installs or deletes dependencies.

Applying plans requires an explicit `maintenanceAutomation` array on that same
client in the protected helper configuration. It defaults to empty. For example,
these client fields authorize compatible updates within that client's configured
roots (retain its existing ID, token and roots):

```json
{
  "capabilities": ["read", "discovery", "git", "maintenance", "network"],
  "maintenanceAutomation": ["package-update", "vulnerability-fix"]
}
```

Add `"dependency-cleanup"` only if that client should also be allowed to delete
installed dependencies. This is an operator-granted automation policy for the
listed maintenance kinds and authorized package workspaces. It permits the client
to apply its prepared plans without a separate server-side approval prompt. A
plan ID or `confirm: true` is not proof of a human approval gesture. Clients
without this grant can prepare plans but have no apply tools. Restart the helper
after editing policy; MCP cannot grant its own permissions.

1. Call `local_repos_prepare_package_update` with `projectId`, `level` (`patch` or
   `minor`), and a unique `requestId`. For a compatible vulnerability fix, use
   `local_repos_prepare_vulnerability_fix` with the exact audit `finding`
   (`name`, `title`, and the reported `range` / `url`) instead. For disk cleanup,
   use `local_repos_prepare_dependency_cleanup` with `projectId` and `requestId`.
2. Poll the operation and read its result. Review the complete plan: exact direct
   package targets, skips, affected project IDs, checked files, impact, content
   preconditions, and expiry. Cleanup includes the real root-level `node_modules`
   identity, estimated allocated bytes, and whether measurement was partial.
3. Apply the corresponding plan with `local_repos_apply_package_update` or
   `local_repos_apply_vulnerability_fix`, passing only `planId` and a new
   `requestId`. Cleanup uses `local_repos_delete_node_modules` and additionally
   requires `confirm: true`.
4. Inspect both operation status and result, even on failure. Results distinguish
   attempted targets from install groups whose commands completed, list affected
   report invalidations, and state remaining unknowns. Run a fresh audit separately;
   an install does not establish a clean audit.

Plans expire after ten minutes, belong to their preparing client, and can be used
only once. Content or directory changes require a new plan. Applies never resolve
new direct target versions; package managers may change transitive dependencies
and shared lockfiles. Lifecycle scripts remain disabled. Cleanup removes only the
selected project's real root-level `node_modules`, without following symlinks.
Related projects must be authorized and idle. Preparation and apply share the
browser's runtime guards; attempted mutations invalidate related reports even
when they partially fail. There is no rollback guarantee.

Complete plans are capped at 12 KiB and 100 direct targets. The helper retains at
most ten plans per client, 100 overall, and 32 MiB of planning state. Package input
hashing is bounded to 8 MiB per file and 32 MiB per preparation/revalidation pass.
Oversized plans fail explicitly rather than omitting review details. Plans and
operations disappear on helper restart: reconcile repository state before
preparing another mutation, rather than automatically replaying a lost response.

## Ignored projects

Choose **Ignore project** in a project's action menu to move it to the compact
**Ignored projects** list below the active results. Its menu offers **Unignore
project**. The choice is saved in the browser workspace cache and survives
rescans and reloads; reports, favorites, and tags are retained.

Ignored projects are excluded from global checks and preview batches, automatic
checks, package-change triggers, push reminders, and daily summaries.
The Run checks menu also excludes ignored projects when deciding whether public
issues/PR, React Doctor, and Lighthouse checks are available.
Directory discovery still refreshes metadata so projects remain available to unignore.
Ignoring an individual package does not ignore its siblings or prevent a shared
workspace check from inspecting shared dependencies. It does not stop running
servers or change the independently configured MCP service.
