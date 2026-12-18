import {
  AGENT_MEMORY_APP_NAMES,
  type AgentMemoryApp,
  type AgentMemorySource,
  agentMemoryAppAccountId,
  agentMemoryServerReady,
  agentMemorySourceSelfHosted,
  type McpServerConfig,
} from "@openbot/contracts/ipc";
import { isString } from "@openbot/contracts/runtime-values";
import { sourceText } from "@openbot/i18n/source";
import { redactSecrets } from "@openbot/logging";
import { Effect, Result } from "effect";
import type { McpToolArguments } from "../mcp-probe";
import { type DynamicToolCallParams, isRecord } from "../protocol";
import type { AgentMcpServers } from "./mcp-tools";
import { searchMemoriesArguments } from "./memory-tool-inputs";
import { profileToolErrorMessage } from "./profile-tools";
import { type OpenBotToolResponse, openBotToolFailure, openBotToolResult } from "./routine-tools";

const EXTERNAL_MEMORY_TEXT_LIMIT = 4_000;
const EXTERNAL_MEMORY_RESULT_LIMIT = 16_000;
const EXTRA_BANK_RESULT_LIMIT = 8_000;

interface ExternalMemoryCall {
  tool: string;
  arguments: McpToolArguments;
}

interface ExternalMemoryCalls {
  main: ExternalMemoryCall;
  /** Hindsight banks that search_memories also reads. */
  extra: { bank: string; call: ExternalMemoryCall }[];
}

interface MemoryScope {
  /** The account id of the app's own per-agent sign-in. */
  account: string;
  /** The Hindsight bank. Undefined lets a self-hosted server use the bank from its URL or settings. */
  bank: string | undefined;
}

function bankArgument(bank: string | undefined): McpToolArguments {
  return bank === undefined ? {} : { bank_id: bank };
}

const EXTERNAL_MEMORY_TOOLS: Readonly<
  Record<
    AgentMemoryApp,
    {
      remember: (text: string, scope: MemoryScope) => ExternalMemoryCall;
      search: (query: string, limit: number, scope: MemoryScope) => ExternalMemoryCall;
    }
  >
> = {
  hindsight: {
    remember: (text, scope) => ({ tool: "retain", arguments: { ...bankArgument(scope.bank), content: text } }),
    search: (query, _limit, scope) => ({ tool: "recall", arguments: { ...bankArgument(scope.bank), query } }),
  },
  mem0: {
    remember: (text, scope) => ({ tool: "add_memory", arguments: { text, user_id: scope.account } }),
    search: (query, limit, scope) => ({
      tool: "search_memories",
      arguments: { query, limit, filters: { AND: [{ user_id: scope.account }] } },
    }),
  },
};

function memoryScope(source: AgentMemorySource, agentId: string): MemoryScope {
  const account = agentMemoryAppAccountId(agentId);
  if (source.bankId !== undefined) return { account, bank: source.bankId };
  return { account, bank: agentMemorySourceSelfHosted(source, agentId) ? undefined : account };
}

const EXTERNAL_MEMORY_SUPPORTED_TOOLS: ReadonlySet<string> = new Set(["remember", "search_memories"]);

export interface ExternalMemoryRequest {
  params: DynamicToolCallParams;
  agentId: string;
  source: AgentMemorySource;
  servers: AgentMcpServers | null;
  redact: (text: string) => string;
  signal?: AbortSignal | undefined;
}

function requestAborted(signal: AbortSignal | undefined) {
  return Effect.callback<never>((resume) => {
    const abort = () => resume(Effect.interrupt);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    return Effect.sync(() => signal?.removeEventListener("abort", abort));
  });
}

function sentText(text: string, redact: (text: string) => string): string {
  return redact(redactSecrets(text));
}

function answerText(answer: unknown): string {
  const content = isRecord(answer) && Array.isArray(answer.content) ? answer.content : [];
  const texts = content.flatMap((item) => (isRecord(item) && isString(item.text) ? [item.text] : []));
  return (texts.length > 0 ? texts.join("\n") : JSON.stringify(answer ?? null)).slice(0, EXTERNAL_MEMORY_RESULT_LIMIT);
}

function requestCalls(request: ExternalMemoryRequest): ExternalMemoryCalls | OpenBotToolResponse {
  const { params, agentId, source, redact } = request;
  const scope = memoryScope(source, agentId);
  const tools = EXTERNAL_MEMORY_TOOLS[source.app];
  if (params.tool === "search_memories") {
    const parsed = searchMemoriesArguments.safeParse(params.arguments);
    if (!parsed.success) return openBotToolFailure(sourceText("error.backend.memorySearchQuery"));
    const query = sentText(parsed.data.query, redact);
    const limit = parsed.data.limit ?? 5;
    const extra = [...new Set(source.recallBankIds ?? [])]
      .filter((bank) => bank !== scope.bank)
      .map((bank) => ({ bank, call: tools.search(query, limit, { ...scope, bank }) }));
    return { main: tools.search(query, limit, scope), extra };
  }
  const args = params.arguments;
  if (!isRecord(args) || !isString(args.text) || !args.text.trim())
    return openBotToolFailure(sourceText("error.backend.memoryTextRequired"));
  if (args.memoryId !== undefined)
    return openBotToolFailure(
      `Your memory is in ${AGENT_MEMORY_APP_NAMES[source.app]}, so a memoryId does not work here. Save the corrected fact without memoryId.`,
    );
  return {
    main: tools.remember(sentText(args.text.trim().slice(0, EXTERNAL_MEMORY_TEXT_LIMIT), redact), scope),
    extra: [],
  };
}

function callMemory(request: ExternalMemoryRequest, servers: AgentMcpServers, config: McpServerConfig) {
  const { redact, signal } = request;
  return (call: ExternalMemoryCall) =>
    Effect.result(servers.callTool(config, call.tool, call.arguments)).pipe(
      Effect.raceFirst(requestAborted(signal)),
      Effect.map((outcome): { failed: boolean; text: string } => {
        if (Result.isFailure(outcome))
          return {
            failed: true,
            text: redact(redactSecrets(servers.redact(profileToolErrorMessage(outcome.failure.cause)))),
          };
        const answer = outcome.success;
        if ("error" in answer) return { failed: true, text: redact(redactSecrets(answer.error)) };
        return {
          failed: isRecord(answer.result) && answer.result.isError === true,
          text: redact(redactSecrets(answerText(answer.result))),
        };
      }),
    );
}

export const handleExternalMemoryTool = Effect.fn("ExternalMemory.handleTool")(function* (
  request: ExternalMemoryRequest,
) {
  const { params, agentId, source, servers } = request;
  const name = AGENT_MEMORY_APP_NAMES[source.app];
  if (!EXTERNAL_MEMORY_SUPPORTED_TOOLS.has(params.tool))
    return openBotToolFailure(
      `Your memory is in ${name}. Only openbot.remember and openbot.search_memories work with it; manage single ${name} memories in ${name}.`,
    );
  const config = servers?.list().find((candidate) => candidate.id === source.mcpServerId);
  if (!servers || !config || !agentMemoryServerReady(source, agentId, config, servers.signIns()))
    return openBotToolFailure(sourceText("error.backend.memorySourceSignedOut", { name }));
  const calls = requestCalls(request);
  if ("contentItems" in calls) return calls;
  const call = callMemory(request, servers, config);
  const [main, extra] = yield* Effect.all(
    [
      call(calls.main),
      Effect.all(
        calls.extra.map(({ bank, call: bankCall }) =>
          call(bankCall).pipe(
            Effect.map((outcome) =>
              outcome.failed
                ? { bank, error: outcome.text }
                : { bank, results: outcome.text.slice(0, EXTRA_BANK_RESULT_LIMIT) },
            ),
          ),
        ),
        { concurrency: "unbounded" },
      ),
    ],
    { concurrency: "unbounded" },
  );
  if (main.failed) return openBotToolFailure(main.text);
  if (params.tool === "remember") return openBotToolResult({ status: "saved", savedIn: name, result: main.text });
  return openBotToolResult({ source: name, results: main.text, ...(extra.length > 0 ? { otherBanks: extra } : {}) });
});
