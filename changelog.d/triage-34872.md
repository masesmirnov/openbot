### Fixed

- When an OpenCode agent continues by itself after a background task, and a step such as a file
  write stops moving, the turn no longer shows as completed after 5 minutes. OpenBot now waits up to
  30 minutes, as for a message that you send. Then it stops the step and marks the turn and the step
  as failed, so you can see that the work did not finish. Update the server too, when your agent runs
  on a joined server.
