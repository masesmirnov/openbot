### Fixed

- A GitHub Copilot custom agent answers again after its saved chat did not open completely, for example when Copilot could not set the model. Before, each new message in that chat could fail with "Session … is already loaded" until you restarted OpenBot. Each open Copilot chat now runs in a Copilot process of its own. On a joined server, the server must also be on this version.
