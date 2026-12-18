import { isBoundedString, isIdentifier } from "./ipc-bounded-values";
import type { McpServerConfig, McpSignInState } from "./ipc-mcp-servers";
import { mcpAccountFragment, mcpAccountUrl, withoutMcpAccountFragment } from "./mcp-accounts";
import { type DynamicRecord, isBoolean, isDynamicRecord, isOneOf } from "./runtime-values";

export const AGENT_MEMORY_APPS = ["hindsight", "mem0"] as const;
export type AgentMemoryApp = (typeof AGENT_MEMORY_APPS)[number];

export const AGENT_MEMORY_CHOICES = ["openbot", "off", ...AGENT_MEMORY_APPS] as const;
export type AgentMemoryChoice = (typeof AGENT_MEMORY_CHOICES)[number];

export const AGENT_MEMORY_APP_URLS: Readonly<Record<AgentMemoryApp, string>> = {
  hindsight: "https://api.hindsight.ai/mcp",
  mem0: "https://mcp.mem0.ai/mcp/",
};

export const AGENT_MEMORY_APP_NAMES: Readonly<Record<AgentMemoryApp, string>> = {
  hindsight: "Hindsight",
  mem0: "Mem0",
};

/** Hindsight only: `bankId` replaces the per-agent bank, `recallBankIds` are searched too. */
export type AgentMemoryBanks = {
  bankId?: string;
  recallBankIds?: string[];
};

export type AgentMemorySource = {
  app: AgentMemoryApp;
  mcpServerId: string;
} & AgentMemoryBanks;

export interface AgentMemorySourceAccount extends AgentMemoryBanks {
  mcpServerId: string;
  name: string;
  signedIn: boolean;
  /** A Hindsight server the user added (self-hosted), not the app's own per-agent sign-in. */
  selfHosted?: boolean;
}

/** A user-added HTTP MCP server that can serve as a self-hosted Hindsight memory. */
export interface AgentMemoryServerOption {
  mcpServerId: string;
  name: string;
}

export interface AgentMemorySourceSettings {
  memory: AgentMemoryChoice;
  account: AgentMemorySourceAccount | null;
  servers?: AgentMemoryServerOption[];
}

export interface UpdateAgentMemorySourceInput extends AgentMemoryBanks {
  agentId: string;
  memory: AgentMemoryChoice;
  mcpServerId?: string;
}

const ACCOUNT_NAME_LIMIT = 200;
const SERVER_OPTION_LIMIT = 100;
export const AGENT_MEMORY_RECALL_BANK_LIMIT = 8;
const BANK_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SOURCE_KEYS: ReadonlySet<string> = new Set(["app", "mcpServerId", "bankId", "recallBankIds"]);

export function isAgentMemoryBankId(value: unknown): value is string {
  return typeof value === "string" && BANK_ID_PATTERN.test(value);
}

function isRecallBankIds(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= AGENT_MEMORY_RECALL_BANK_LIMIT &&
    value.every(isAgentMemoryBankId)
  );
}

/** Reads the optional bank fields, or null when one is invalid. Absent fields stay absent. */
function readBanks(value: DynamicRecord): AgentMemoryBanks | null {
  const { bankId, recallBankIds } = value;
  if (bankId !== undefined && !isAgentMemoryBankId(bankId)) return null;
  if (recallBankIds !== undefined && !isRecallBankIds(recallBankIds)) return null;
  return {
    ...(bankId === undefined ? {} : { bankId }),
    ...(recallBankIds === undefined ? {} : { recallBankIds: [...recallBankIds] }),
  };
}

function hasValidBanks(value: DynamicRecord): boolean {
  return readBanks(value) !== null;
}

/** Copies the bank fields that are set, so absent ones stay absent. */
export function agentMemoryBanks(value: AgentMemoryBanks): AgentMemoryBanks {
  return {
    ...(value.bankId === undefined ? {} : { bankId: value.bankId }),
    ...(value.recallBankIds === undefined ? {} : { recallBankIds: [...value.recallBankIds] }),
  };
}

export function isAgentMemoryApp(value: unknown): value is AgentMemoryApp {
  return isOneOf(AGENT_MEMORY_APPS, value);
}

export function isAgentMemoryChoice(value: unknown): value is AgentMemoryChoice {
  return isOneOf(AGENT_MEMORY_CHOICES, value);
}

export function isAgentMemorySource(value: unknown): value is AgentMemorySource {
  return (
    isDynamicRecord(value) &&
    Object.keys(value).every((key) => SOURCE_KEYS.has(key)) &&
    isAgentMemoryApp(value.app) &&
    isIdentifier(value.mcpServerId) &&
    hasValidBanks(value) &&
    (value.app === "hindsight" || (value.bankId === undefined && value.recallBankIds === undefined))
  );
}

/** True when the source is a server the user added, not the app's own per-agent sign-in. */
export function agentMemorySourceSelfHosted(source: AgentMemorySource, agentId: string): boolean {
  return source.mcpServerId !== agentMemoryAppServerId(source.app, agentId);
}

/** The app's own server needs its sign-in; a self-hosted server needs one only when it asks for it. */
export function agentMemoryServerReady(
  source: AgentMemorySource,
  agentId: string,
  config: Pick<McpServerConfig, "enabled"> | undefined,
  signIns: readonly McpSignInState[],
): boolean {
  if (config?.enabled !== true) return false;
  const states = signIns.filter((state) => state.mcpServerId === source.mcpServerId);
  if (states.some((state) => state.signedIn)) return true;
  return agentMemorySourceSelfHosted(source, agentId) && !states.some((state) => state.needsSignIn === true);
}

/** A user-added HTTP server that can serve as a self-hosted Hindsight memory. */
export function isAgentMemoryServerCandidate(config: McpServerConfig): boolean {
  return config.transport === "http" && config.enabled && !isAgentMemoryAppServerId(config.id);
}

/** Hindsight servers first, then the rest in their saved order. */
export function agentMemoryServerOptions(configs: readonly McpServerConfig[]): AgentMemoryServerOption[] {
  const candidates = configs.filter(isAgentMemoryServerCandidate);
  const named = (config: McpServerConfig) => /hindsight/i.test(`${config.name} ${config.url}`);
  return [...candidates.filter(named), ...candidates.filter((config) => !named(config))]
    .slice(0, SERVER_OPTION_LIMIT)
    .map((config) => ({ mcpServerId: config.id, name: serverOptionName(config).slice(0, ACCOUNT_NAME_LIMIT) }));
}

/** The server name with its host, so two servers with one name stay apart. */
function serverOptionName(config: McpServerConfig): string {
  try {
    const host = config.url ? new URL(config.url).host : "";
    return host ? `${config.name} · ${host}` : config.name;
  } catch {
    return config.name;
  }
}

export function agentMemoryChoice(agent: {
  memory?: boolean | undefined;
  memorySource?: AgentMemorySource | undefined;
}): AgentMemoryChoice {
  if (agent.memory === false) return "off";
  return agent.memorySource?.app ?? "openbot";
}

export function agentExternalMemory(agent: {
  memory?: boolean | undefined;
  memorySource?: AgentMemorySource | undefined;
}): AgentMemorySource | null {
  return agent.memory === false ? null : (agent.memorySource ?? null);
}

export function agentOpenBotMemoryActive(agent: {
  memory?: boolean | undefined;
  memorySource?: AgentMemorySource | undefined;
}): boolean {
  return agentMemoryChoice(agent) === "openbot";
}

export function agentMemoryAppServerId(app: AgentMemoryApp, agentId: string): string {
  return `memory-${app}-${agentId}`;
}

export function isAgentMemoryAppServerId(mcpServerId: string): boolean {
  return AGENT_MEMORY_APPS.some((app) => mcpServerId.startsWith(`memory-${app}-`));
}

export function agentMemoryAppAccountId(agentId: string): string {
  const safe = agentId.replace(/[^A-Za-z0-9-]/g, "-").slice(0, 48);
  return `memory-${safe || "agent"}`;
}

export function agentMemoryAppConfig(app: AgentMemoryApp, agentId: string): McpServerConfig {
  return {
    id: agentMemoryAppServerId(app, agentId),
    name: `${AGENT_MEMORY_APP_NAMES[app]} ${agentMemoryAppAccountId(agentId)}`,
    transport: "http",
    enabled: true,
    command: "",
    args: [],
    env: [],
    envPassthrough: [],
    workingDirectory: "",
    url: mcpAccountUrl(AGENT_MEMORY_APP_URLS[app], agentMemoryAppAccountId(agentId)),
    headers: [],
  };
}

export function agentMemoryAppOwnsUrl(app: AgentMemoryApp, url: string): boolean {
  return mcpAccountFragment(url) !== null && withoutMcpAccountFragment(url) === AGENT_MEMORY_APP_URLS[app];
}

function isAccount(value: unknown): value is AgentMemorySourceAccount {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.mcpServerId) &&
    isBoundedString(value.name, ACCOUNT_NAME_LIMIT) &&
    isBoolean(value.signedIn) &&
    (value.selfHosted === undefined || isBoolean(value.selfHosted)) &&
    hasValidBanks(value)
  );
}

function isServerOption(value: unknown): value is AgentMemoryServerOption {
  return isDynamicRecord(value) && isIdentifier(value.mcpServerId) && isBoundedString(value.name, ACCOUNT_NAME_LIMIT);
}

function isServerOptions(value: unknown): value is AgentMemoryServerOption[] {
  return Array.isArray(value) && value.length <= SERVER_OPTION_LIMIT && value.every(isServerOption);
}

export function decodeAgentMemorySourceSettings(value: unknown): AgentMemorySourceSettings {
  if (!isDynamicRecord(value) || !isAgentMemoryChoice(value.memory)) throw new Error("Invalid memory source.");
  const { account, servers } = value;
  if ((account !== null && !isAccount(account)) || (servers !== undefined && !isServerOptions(servers)))
    throw new Error("Invalid memory source.");
  return {
    memory: value.memory,
    account:
      account === null
        ? null
        : {
            mcpServerId: account.mcpServerId,
            name: account.name,
            signedIn: account.signedIn,
            ...(account.selfHosted === undefined ? {} : { selfHosted: account.selfHosted }),
            ...agentMemoryBanks(account),
          },
    ...(servers === undefined
      ? {}
      : { servers: servers.map((server) => ({ mcpServerId: server.mcpServerId, name: server.name })) }),
  };
}

export function parseUpdateAgentMemorySourceInput(value: unknown): UpdateAgentMemorySourceInput {
  const banks = isDynamicRecord(value) ? readBanks(value) : null;
  if (
    !isDynamicRecord(value) ||
    !banks ||
    !isIdentifier(value.agentId) ||
    !isAgentMemoryChoice(value.memory) ||
    (value.mcpServerId !== undefined && !isIdentifier(value.mcpServerId)) ||
    isAgentMemoryApp(value.memory) !== (value.mcpServerId !== undefined) ||
    (value.memory !== "hindsight" && Object.keys(banks).length > 0)
  )
    throw new Error("Invalid memory source.");
  return {
    agentId: value.agentId,
    memory: value.memory,
    ...(value.mcpServerId === undefined ? {} : { mcpServerId: value.mcpServerId }),
    ...banks,
  };
}
