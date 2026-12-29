### Fixed

- A routine of a Claude agent no longer loses the tools of a connected app (MCP server), such as Notion or Composio, when the app does not answer or its sign-in cannot be renewed for a short time at the start of the run. OpenBot now connects the app again before the run starts, for up to 30 seconds. Before, the run started without the tools, while the same tools worked in the chat. When an app stays down, later runs try it only once more and then start without it. On a joined server, the server must also be on the new version.
