### Fixed

- Stop the "request not finished" continuations in the main chat while one of the agent's own threads
  still works on the request. Before, the main chat continued several times and then showed "The agent
  stopped before the request was done", although the thread answered later. Update the server too,
  when your agent runs on a joined server.
