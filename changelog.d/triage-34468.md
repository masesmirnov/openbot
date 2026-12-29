### Fixed

- Show an agent's Vault keys when the agent asks for its saved keys and OpenBot cannot read the agent's
  older key folder, for example after a server restore that changed the file access. Before, the
  agent's key list failed with "OpenBot could not read the saved API keys." The server log still
  records the file error. The error stays when OpenBot cannot read its copies of the Vault keys either.
  Update the server too, when your agent runs on a joined server.
