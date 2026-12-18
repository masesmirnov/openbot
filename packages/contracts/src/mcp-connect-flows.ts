import type { McpKeyValue, McpServerConfig } from "./ipc";

export interface McpAuthField {
  id: string;
  label: string;
  url?: boolean;
  /** A url field for the user's own server: any https address, or http on this computer or local network. */
  selfHosted?: boolean;
  header?: string;
  env?: string;
  prefix?: string;
  placeholder?: string;
  hint?: string;
  optional?: boolean;
}

interface McpConnectFlowBase {
  id: string;
  label: string;
}

export interface McpLinkFlow extends McpConnectFlowBase {
  kind: "link";
}

export interface McpKeyFlow extends McpConnectFlowBase {
  kind: "key";
  fields: McpAuthField[];
  docsUrl?: string | null;
  docsLabel?: string;
}

export interface McpLocalFlow extends McpConnectFlowBase {
  kind: "local";
  steps: string[];
  note?: string;
  docsUrl?: string | null;
  docsLabel?: string;
}

export type McpConnectFlow = McpLinkFlow | McpKeyFlow | McpLocalFlow;

export type McpAuth = McpConnectFlow[];

export type McpAuthValues = Record<string, string>;

export function mcpFlowComplete(flow: McpConnectFlow | null | undefined, values: McpAuthValues): boolean {
  return mcpFlowFields(flow).every((field) => field.optional || (values[field.id] ?? "").trim().length > 0);
}

export function isListingUrl(value: string, listingUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const host = new URL(listingUrl).hostname;
  return url.protocol === "https:" && (url.hostname === host || url.hostname.endsWith(`.${host}`));
}

/** True when the flow connects to the user's own server instead of the listed one. */
export function mcpFlowSelfHosted(flow: McpConnectFlow | null | undefined): boolean {
  return mcpFlowFields(flow).some((field) => field.url === true && field.selfHosted === true);
}

/** An address of the user's own server: https anywhere, or http on this computer or a private network. */
export function isSelfHostedServerUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && isPrivateHost(url.hostname);
}

function isPrivateHost(hostname: string): boolean {
  if (hostname === "localhost" || hostname === "[::1]" || hostname.endsWith(".local")) return true;
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [first = 0, second = 0] = parts;
  return (
    first === 127 ||
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

export function mcpFlowFields(flow: McpConnectFlow | null | undefined): McpAuthField[] {
  return flow?.kind === "key" ? flow.fields : [];
}

export function applyMcpFlow(
  config: McpServerConfig,
  flow: McpConnectFlow | null | undefined,
  values: McpAuthValues,
): McpServerConfig {
  const stdio = config.transport === "stdio";
  const link = mcpFlowFields(flow)
    .filter((field) => field.url)
    .map((field) => (values[field.id] ?? "").trim())
    .find(Boolean);
  // A self-hosted server must not get the headers that another flow saved for the listed server.
  const base = link && !stdio ? { ...config, url: link, ...(mcpFlowSelfHosted(flow) ? { headers: [] } : {}) } : config;
  const written = mcpFlowFields(flow).flatMap((field) => {
    if (field.url) return [];
    const key = stdio ? field.env : field.header;
    const value = values[field.id] ?? "";
    return key && value ? [{ key, value: `${field.prefix ?? ""}${value}` }] : [];
  });
  const kept = (pairs: McpKeyValue[]) => pairs.filter((pair) => !written.some((wrote) => wrote.key === pair.key));
  return stdio
    ? { ...base, env: [...kept(base.env), ...written] }
    : { ...base, headers: [...kept(base.headers), ...written] };
}

export function savedKeyFlow(
  flows: readonly McpConnectFlow[] | null | undefined,
  config: McpServerConfig,
): McpKeyFlow | null {
  const stdio = config.transport === "stdio";
  const pairs = stdio ? config.env : config.headers;
  const holds = (field: McpAuthField) => {
    const key = stdio ? field.env : field.header;
    return Boolean(key) && pairs.some((pair) => pair.key === key);
  };
  return (flows ?? []).find((flow): flow is McpKeyFlow => flow.kind === "key" && flow.fields.some(holds)) ?? null;
}
