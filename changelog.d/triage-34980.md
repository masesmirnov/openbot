### Fixed

- Keep compacting an OpenCode chat after long turns. Before, OpenBot could show "Compaction does not
  make this chat smaller" and stop compacting, although each compaction worked: OpenCode reports the
  chat size only at the end of a turn, so OpenBot measured the size after the next turn's work. Update
  the server too, when your agent runs on a joined server.
