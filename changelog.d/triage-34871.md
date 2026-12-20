### Fixed

- A Claude chat no longer sends the agent's instructions, memories, settings and teammates again
  when a message arrives after a pause of 10 minutes or more. Before, OpenBot stopped the idle Claude
  process, and the next message sent this unchanged context again. The chat filled up faster and
  compacted more often, so the agent forgot recent work. Update the server too, when your agent runs
  on a joined server.
