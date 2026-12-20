### Fixed

- Keep a Muse agent running while a helper agent that it started still works, and while Muse
  answers with the helper's result. Before, OpenBot stopped the idle Muse process during this work,
  so the helper was cancelled and its result never got back to the agent.
  Update the server too, when your agent runs on a joined server.
