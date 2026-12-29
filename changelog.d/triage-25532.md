### Fixed

- A custom agent that runs Hermes Agent now shows and saves its answer one time, also when you start
  Hermes with a different command, such as a script. Before, when Hermes added a note about a failed
  file edit, the chat could show the answer two times. Then a reply to that message gave the agent
  the text two times. An answer that is already saved two times does not change. A joined server
  must also be on the new version.
- When you select a whole agent message and send an instruction about it, the agent now gets that
  message only one time. Before, the agent got the message two times: as the message that you reply
  to, and again as the quote. This occurred mostly in the phone app, when you use "Select text" and
  do not select a part of the text.
