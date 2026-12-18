import type { McpServerConfig, McpTestResult } from "@openbot/contracts/ipc";
import { type McpConnectFlow, mcpFlowSelfHosted } from "@openbot/contracts/mcp-connect-flows";
import { Button } from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { createSignal, For, Match, Show, Switch } from "solid-js";
import { useText } from "../../text";
import { McpConnectShell, type McpConnectSubject } from "./McpConnectShell";
import { McpKeyDialog } from "./McpKeyDialog";
import { McpLocalDialog } from "./McpLocalDialog";
import { McpSignInDialog } from "./McpSignInDialog";

export interface McpConnectDialogProps {
  subject: McpConnectSubject;
  flows: readonly [McpConnectFlow, ...McpConnectFlow[]];
  onTest: (config: McpServerConfig) => Promise<McpTestResult>;
  onSignIn: (config: McpServerConfig) => Promise<McpTestResult>;
  onConnected: (config: McpServerConfig) => void;
  onCancel: () => void;
  onOpenUrl?: ((url: string) => void) | undefined;
  hostName?: string | undefined;
  signInHostName?: string | undefined;
  onCancelSignIn?: (() => void) | undefined;
  onCopySignInLink?: (() => Promise<void>) | undefined;
  onPasteSignInAddress?: ((address: string) => Promise<void>) | undefined;
  signInExtra?: JSX.Element;
  signInStepper?: JSX.Element;
}

/** The flow index while the user still picks how to connect. */
const CHOOSING = -1;

export function McpConnectDialog(props: McpConnectDialogProps) {
  const { t } = useText();
  // An app that also runs on the user's own server asks first where it runs, so no sign-in opens by itself.
  const chooses = props.flows.length > 1 && props.flows.some(mcpFlowSelfHosted);
  const [index, setIndex] = createSignal(chooses ? CHOOSING : 0);
  const choosing = () => index() === CHOOSING;
  const flow = () => props.flows[index()] ?? props.flows[0];
  const keyFlow = () => {
    const current = flow();
    return !choosing() && current.kind === "key" ? current : null;
  };
  const localFlow = () => {
    const current = flow();
    return !choosing() && current.kind === "local" ? current : null;
  };
  const otherIndex = () => props.flows.findIndex((other, at) => at !== index() && other.kind !== "local");
  function useOther() {
    const next = chooses ? CHOOSING : otherIndex();
    if (next === -1 && !chooses) return;
    if (flow().kind === "link") props.onCancelSignIn?.();
    setIndex(next);
  }
  const other = () => {
    if (chooses) return t("mcp.connect.otherWay");
    const kind = props.flows[otherIndex()]?.kind;
    if (kind === "link") return t("mcp.connect.useSignIn");
    if (kind === "key") return t("mcp.connect.useKey");
    return null;
  };
  const alternative = () => (
    <Show when={other()}>
      {(label) => (
        <Button type="button" variant="outline" onClick={useOther}>
          {label()}
        </Button>
      )}
    </Show>
  );
  const choice = (option: McpConnectFlow) => {
    if (mcpFlowSelfHosted(option))
      return {
        title: t("mcp.connect.chooseServer"),
        text: t("mcp.connect.chooseServerText", { name: props.subject.name }),
      };
    if (option.kind === "link")
      return {
        title: t("mcp.connect.chooseSignIn"),
        text: t("mcp.connect.chooseSignInText", { name: props.subject.name }),
      };
    return { title: t("mcp.connect.chooseKey"), text: t("mcp.connect.chooseKeyText", { name: props.subject.name }) };
  };
  return (
    <Switch>
      <Match when={choosing()}>
        <McpConnectShell
          open={true}
          subject={props.subject}
          onCancel={props.onCancel}
          state={{ phase: "idle", error: "" }}
          busy={() => false}
          description={t("mcp.connect.chooseDescription", { name: props.subject.name })}
          action={null}
          onSubmit={() => undefined}
        >
          <div class="mcp-connect-choices">
            <For each={props.flows}>
              {(option, at) => (
                <Show when={option.kind !== "local"}>
                  <Button type="button" variant="outline" class="mcp-connect-choice" onClick={() => setIndex(at())}>
                    <span class="mcp-connect-choice-title">{choice(option).title}</span>
                    <span class="mcp-connect-choice-text">{choice(option).text}</span>
                  </Button>
                </Show>
              )}
            </For>
          </div>
        </McpConnectShell>
      </Match>
      <Match when={flow().kind === "link"}>
        <McpSignInDialog
          open={true}
          subject={props.subject}
          onTest={props.onSignIn}
          onConnected={props.onConnected}
          onCancel={props.onCancel}
          connectOnOpen
          stepper={props.signInStepper}
          hostName={props.signInHostName}
          onCancelSignIn={props.onCancelSignIn}
          onCopySignInLink={props.onCopySignInLink}
          onPasteSignInAddress={props.onPasteSignInAddress}
          alternative={alternative()}
        />
        {props.signInExtra}
      </Match>
      <Match when={keyFlow()} keyed>
        {(key) => (
          <McpKeyDialog
            open={true}
            subject={props.subject}
            flow={key}
            onTest={props.onTest}
            onConnected={props.onConnected}
            onCancel={props.onCancel}
            onOpenUrl={props.onOpenUrl}
            hostName={props.hostName}
            alternative={alternative()}
          />
        )}
      </Match>
      <Match when={localFlow()} keyed>
        {(local) => (
          <McpLocalDialog
            open={true}
            subject={props.subject}
            flow={local}
            onTest={props.onTest}
            onConnected={props.onConnected}
            onCancel={props.onCancel}
            onOpenUrl={props.onOpenUrl}
            connectOnOpen
          />
        )}
      </Match>
    </Switch>
  );
}
