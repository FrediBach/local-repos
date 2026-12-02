# Implementation plans

These documents describe proposed work, not currently available behavior. The
[architecture overview](../architecture.md) and other guides in the
[documentation index](../README.md) describe the implementation.

- [MCP server](mcp-server.md): scope, transport, data ownership, tool and resource
  contracts, operation lifecycle, permissions, and phased delivery.
- [Git worktrees](git-worktrees.md): discovery and identity, library and detail UI,
  checkout navigation, operation scopes, persistence, and phased management support.
- [bb plugin](bb-plugin.md): a bb thread side-panel tab that detects the local
  helper, matches the thread's checkout to a project over MCP, and shows stats
  and granted actions in Local Repos styling.
