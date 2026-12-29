### Fixed

- Keep an added provider account in the usage list when OpenBot cannot check it at the start. Before, the account
  went away from the usage list and from an agent's usage answer with no message, until you restarted OpenBot.
  Now it says "Could not read usage". **Refresh usage** and a wake of the computer check the account again, so it
  comes back when the provider can be reached. On a joined server, the server must also have this version (#43799).
