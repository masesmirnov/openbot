### Fixed

- A Gemini (Antigravity) agent that used subagents or a timer no longer keeps its process open, and
  its memory in use, for 30 minutes after the reply when all of them have ended. On a joined server,
  the server must also be on this version.
