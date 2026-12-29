### Fixed

- The low-memory warning in a chat ("Your message waits in the queue and starts when memory is
  free") now goes away when the waiting message starts. Before, it stayed while the agent worked,
  and after a turn that failed or was stopped, so it showed when the computer had free memory. It
  now also goes away when the message starts in a side thread or a channel. A waiting message from a
  connected chat app (Slack, Discord, Telegram, WhatsApp) no longer shows this warning in the
  agent's chat, because that chat does not have the message. Desktop app and web client. On a joined
  server, the server must also be on this version.
