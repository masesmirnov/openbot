import {
  AGENT_MEMORY_APP_NAMES,
  AGENT_MEMORY_CHOICES,
  AGENT_MEMORY_RECALL_BANK_LIMIT,
  type AgentMemoryApp,
  type AgentMemoryBanks,
  type AgentMemoryChoice,
  type AgentMemorySourceSettings,
  isAgentMemoryApp,
  isAgentMemoryBankId,
  type UpdateAgentMemorySourceInput,
} from "@openbot/contracts/ipc";
import {
  Brain,
  Button,
  ConfirmDialog,
  Field,
  Input,
  NativeSelect,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Server,
  Text,
  UserRound,
} from "@openbot/ui";
import { SettingsLinkRow } from "@openbot/ui/components/SettingsPanel";
import { createEffect, createSignal, createStore, For, Show } from "solid-js";
import { useText } from "../../text";
import {
  McpSignInPageNote,
  McpSignInRelayControls,
  type McpSignInRelaySource,
  relayDescriptionKey,
} from "../settings/McpSignInPage";

export interface AgentMemorySourceRelay {
  page: McpSignInRelaySource;
  open(): void | Promise<void>;
  paste(address: string): Promise<void>;
  cancel(): void;
}

export interface AgentMemorySourceApi {
  read(agentId: string): Promise<AgentMemorySourceSettings>;
  update(input: UpdateAgentMemorySourceInput): Promise<AgentMemorySourceSettings>;
  signIn(
    app: AgentMemoryApp,
    agentId: string,
    onRelay?: (relay: AgentMemorySourceRelay | null) => void,
  ): Promise<string>;
  cancelSignIn?(app: AgentMemoryApp, agentId: string): void;
  subscribe?(agentId: string, listener: () => void): () => void;
}

class SignInAbandoned extends Error {}

/** The server choice for the app's own per-agent sign-in, as opposed to a server the user added. */
const APP_SIGN_IN = "";

interface MemorySourceState {
  data: AgentMemorySourceSettings | null;
  busy: boolean;
  error: string | null;
  signingIn: AgentMemoryApp | null;
}

interface MemorySourceForm {
  server: string;
  bank: string;
  recall: string;
}

function bankList(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean))];
}

export function AgentMemorySourceRows(props: {
  agentId: string;
  agentName: string;
  hostName?: string | undefined;
  api: AgentMemorySourceApi;
}) {
  const { t, errorMessage } = useText();
  const [state, setState] = createStore<MemorySourceState>({ data: null, busy: false, error: null, signingIn: null });
  const [form, setForm] = createStore<MemorySourceForm>({ server: APP_SIGN_IN, bank: "", recall: "" });
  const [relay, setRelay] = createSignal<AgentMemorySourceRelay | null>(null);
  let generation = 0;
  let request = 0;
  let signInAttempt = 0;
  let waiting: AgentMemorySourceRelay | null = null;
  function showRelay(next: AgentMemorySourceRelay | null) {
    waiting = next;
    setRelay(next);
  }
  function stopRelay() {
    const current = waiting;
    if (!current) return;
    signInAttempt++;
    showRelay(null);
    current.cancel();
  }
  createEffect(
    () => [props.agentId, props.api] as const,
    ([agentId, api]) => {
      const current = ++generation;
      stopRelay();
      setState(() => ({ data: null, busy: false, error: null, signingIn: null }));
      const read = async () => {
        const latest = ++request;
        try {
          const data = await api.read(agentId);
          if (generation === current && request === latest)
            setState((s) => {
              s.data = data;
            });
        } catch (error) {
          if (generation === current && request === latest)
            setState((s) => {
              s.error = errorMessage(error, t("agentSettings.memorySource.readFailed"));
            });
        }
      };
      void read();
      const stop = api.subscribe?.(agentId, () => void read());
      return () => {
        generation++;
        stopRelay();
        stop?.();
      };
    },
  );
  const choiceName = (choice: AgentMemoryChoice) =>
    isAgentMemoryApp(choice)
      ? AGENT_MEMORY_APP_NAMES[choice]
      : choice === "off"
        ? t("agentSettings.memorySource.off")
        : t("agentSettings.memorySource.openbot");
  async function save(
    run: (api: AgentMemorySourceApi, agentId: string) => Promise<AgentMemorySourceSettings>,
    abandoned?: () => boolean,
  ): Promise<boolean> {
    const current = generation;
    const latest = ++request;
    setState((s) => {
      s.busy = true;
      s.error = null;
    });
    try {
      const data = await run(props.api, props.agentId);
      if (generation === current && request === latest)
        setState((s) => {
          s.data = data;
        });
      return true;
    } catch (error) {
      if (generation === current && !abandoned?.())
        setState((s) => {
          s.error = errorMessage(error, t("agentSettings.saveFailed"));
        });
      return false;
    } finally {
      if (generation === current)
        setState((s) => {
          s.busy = false;
        });
    }
  }
  function openSetup(app: AgentMemoryApp) {
    const data = state.data;
    const current = data?.memory === app ? data.account : null;
    const named = data?.servers?.find((server) => /hindsight/i.test(server.name));
    setForm(() => ({
      server: current ? (current.selfHosted ? current.mcpServerId : APP_SIGN_IN) : (named?.mcpServerId ?? APP_SIGN_IN),
      bank: current?.bankId ?? "",
      recall: (current?.recallBankIds ?? []).join(", "),
    }));
    setState((s) => {
      s.signingIn = app;
      s.error = null;
    });
  }
  function choose(next: AgentMemoryChoice) {
    if (state.busy || next === state.data?.memory) return;
    if (isAgentMemoryApp(next)) {
      openSetup(next);
      return;
    }
    void save((api, agentId) => api.update({ agentId, memory: next }));
  }
  /** Only Hindsight takes a server the user added and memory banks. */
  const configurable = () => state.signingIn === "hindsight";
  const selfHostedServer = () => (configurable() && form.server !== APP_SIGN_IN ? form.server : null);
  /** The app's own sign-in that is already in place, so saving needs no new sign-in. */
  const signedInAccount = () => {
    const current = state.data?.account;
    return configurable() &&
      selfHostedServer() === null &&
      state.data?.memory === state.signingIn &&
      current?.signedIn &&
      !current.selfHosted
      ? current.mcpServerId
      : null;
  };
  const needsSignIn = () => selfHostedServer() === null && signedInAccount() === null;
  function formBanks(): AgentMemoryBanks | string {
    if (!configurable()) return {};
    const bank = form.bank.trim();
    const recall = bankList(form.recall);
    if ((bank && !isAgentMemoryBankId(bank)) || !recall.every(isAgentMemoryBankId))
      return t("agentSettings.memorySource.bankInvalid");
    if (recall.length > AGENT_MEMORY_RECALL_BANK_LIMIT)
      return t("agentSettings.memorySource.recallBanksTooMany", { limit: AGENT_MEMORY_RECALL_BANK_LIMIT });
    return { ...(bank ? { bankId: bank } : {}), ...(recall.length > 0 ? { recallBankIds: recall } : {}) };
  }
  async function signIn() {
    const app = state.signingIn;
    if (!app) return;
    const banks = formBanks();
    if (typeof banks === "string") {
      setState((s) => {
        s.error = banks;
      });
      return;
    }
    const existing = selfHostedServer() ?? signedInAccount();
    if (existing !== null) {
      const saved = await save((api, agentId) => api.update({ agentId, memory: app, mcpServerId: existing, ...banks }));
      if (saved)
        setState((s) => {
          s.signingIn = null;
        });
      return;
    }
    const attempt = ++signInAttempt;
    const current = () => attempt === signInAttempt;
    const onRelay = (next: AgentMemorySourceRelay | null) => {
      if (current()) showRelay(next);
    };
    const saved = await save(
      async (api, agentId) => {
        const mcpServerId = await api.signIn(app, agentId, onRelay);
        if (!current()) throw new SignInAbandoned();
        return api.update({ agentId, memory: app, mcpServerId, ...banks });
      },
      () => !current(),
    );
    if (saved && current())
      setState((s) => {
        s.signingIn = null;
      });
  }
  function cancelSignIn() {
    const app = state.signingIn;
    const relayed = waiting !== null;
    stopRelay();
    signInAttempt++;
    if (app && state.busy && !relayed && needsSignIn()) props.api.cancelSignIn?.(app, props.agentId);
    setState((s) => {
      s.signingIn = null;
      s.error = null;
    });
  }
  const signInName = () => AGENT_MEMORY_APP_NAMES[state.signingIn ?? "hindsight"];
  const signInDescription = () => {
    const waitingPage = relay()?.page;
    if (waitingPage)
      return t(relayDescriptionKey(waitingPage), { page: waitingPage.authorizeHost, host: props.hostName ?? "" });
    return selfHostedServer() === null
      ? t("agentSettings.memorySource.signInDescription", { name: signInName(), agent: props.agentName })
      : t("agentSettings.memorySource.selfHostedDescription", { name: signInName(), agent: props.agentName });
  };
  const account = () => state.data?.account ?? null;
  const app = () => {
    const memory = state.data?.memory;
    return memory && isAgentMemoryApp(memory) ? memory : null;
  };
  const accountValue = () => {
    const current = account();
    if (current?.selfHosted) return current.signedIn ? current.name : t("agentSettings.memorySource.serverUnavailable");
    return current?.signedIn ? t("agentSettings.memorySource.signedIn") : t("agentSettings.memorySource.signIn");
  };
  return (
    <>
      <Select<AgentMemoryChoice>
        options={[...AGENT_MEMORY_CHOICES]}
        value={state.data?.memory ?? null}
        disabled={state.busy || !state.data}
        onChange={(next) => {
          if (next !== null) choose(next);
        }}
        itemComponent={(item) => <SelectItem item={item.item}>{choiceName(item.item.rawValue)}</SelectItem>}
      >
        <SelectTrigger class="agent-settings-runtime-row" aria-label={t("agentSettings.memorySource.title")}>
          <span class="settings-link-icon">
            <Brain aria-hidden="true" />
          </span>
          <span class="agent-settings-runtime-label">{t("agentSettings.memorySource.title")}</span>
          <SelectValue<AgentMemoryChoice>>
            {(select) => {
              const value = select.selectedOption() ?? state.data?.memory;
              return value ? choiceName(value) : "";
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent />
      </Select>
      <Show when={app()}>
        {(current) => (
          <SettingsLinkRow
            icon={account()?.selfHosted ? <Server aria-hidden="true" /> : <UserRound aria-hidden="true" />}
            label={
              account()?.selfHosted
                ? t("agentSettings.memorySource.server")
                : t("agentSettings.memorySource.account", { name: AGENT_MEMORY_APP_NAMES[current()] })
            }
            value={accountValue()}
            onClick={() => openSetup(current())}
          />
        )}
      </Show>
      <Show when={state.signingIn === null && state.error}>
        {(message) => (
          <div class="agent-session-setting-notes">
            <Text role="alert">{message()}</Text>
            <Show when={!state.data}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const agentId = props.agentId;
                  void save((api) => api.read(agentId));
                }}
              >
                {t("common.retry")}
              </Button>
            </Show>
          </div>
        )}
      </Show>
      <ConfirmDialog
        open={state.signingIn !== null}
        tone="default"
        title={
          configurable()
            ? t("agentSettings.memorySource.setupTitle", { name: signInName(), agent: props.agentName })
            : t("agentSettings.memorySource.signInTitle", { name: signInName(), agent: props.agentName })
        }
        description={signInDescription()}
        confirmLabel={needsSignIn() ? t("agentSettings.memorySource.signIn") : t("common.save")}
        pendingLabel={needsSignIn() ? t("agentSettings.memorySource.signingIn") : t("common.saving")}
        dismissWhilePending
        error={state.signingIn !== null ? (state.error ?? undefined) : undefined}
        onCancel={cancelSignIn}
        onConfirm={signIn}
      >
        <Show when={configurable() && relay() === null}>
          <div class="agent-memory-source-form">
            <Field
              label={t("agentSettings.memorySource.server")}
              description={t("agentSettings.memorySource.serverHint", { name: signInName() })}
            >
              <NativeSelect
                value={form.server}
                disabled={state.busy}
                onChange={(event) => {
                  const server = event.currentTarget.value;
                  setForm((f) => {
                    f.server = server;
                  });
                }}
              >
                <option value={APP_SIGN_IN}>
                  {t("agentSettings.memorySource.serverCloud", { name: signInName() })}
                </option>
                <For each={state.data?.servers ?? []}>
                  {(server) => <option value={server.mcpServerId}>{server.name}</option>}
                </For>
              </NativeSelect>
            </Field>
            <Field
              label={t("agentSettings.memorySource.bank")}
              description={
                selfHostedServer() === null
                  ? t("agentSettings.memorySource.bankHint")
                  : t("agentSettings.memorySource.bankSelfHostedHint")
              }
            >
              <Input
                autocomplete="off"
                spellcheck={false}
                placeholder={t("agentSettings.memorySource.bankPlaceholder")}
                value={form.bank}
                disabled={state.busy}
                onValueChange={(bank) =>
                  setForm((f) => {
                    f.bank = bank;
                  })
                }
              />
            </Field>
            <Field
              label={t("agentSettings.memorySource.recallBanks")}
              description={t("agentSettings.memorySource.recallBanksHint", { limit: AGENT_MEMORY_RECALL_BANK_LIMIT })}
            >
              <Input
                autocomplete="off"
                spellcheck={false}
                placeholder={t("agentSettings.memorySource.recallBanksPlaceholder")}
                value={form.recall}
                disabled={state.busy}
                onValueChange={(recall) =>
                  setForm((f) => {
                    f.recall = recall;
                  })
                }
              />
            </Field>
          </div>
        </Show>
        <Show when={relay()} keyed>
          {(waitingRelay) => (
            <>
              <McpSignInRelayControls
                page={waitingRelay.page}
                onOpen={waitingRelay.open}
                onPaste={waitingRelay.paste}
              />
              <Show when={props.hostName}>{(hostName) => <McpSignInPageNote hostName={hostName()} />}</Show>
            </>
          )}
        </Show>
      </ConfirmDialog>
    </>
  );
}
