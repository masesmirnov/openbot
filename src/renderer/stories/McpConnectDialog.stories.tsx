import type { McpConnectFlow } from "@openbot/contracts/mcp-connect-flows";
import { McpConnectDialog } from "@openbot/ui/features/settings/McpConnectDialog";
import { Show } from "solid-js";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { MARKETPLACE_PLUGINS } from "../src/features/settings/marketplace-plugin-catalog";
import {
  CONNECT_GLOBALS,
  CONNECT_OUTCOMES,
  CONNECT_PARAMETERS,
  type ConnectOutcome,
  ConnectStage,
  connectAs,
  createConnectStage,
  subjectFor,
} from "./mcp-connect-stage";
import { SettledArgs } from "./settled-args";

const HINDSIGHT = MARKETPLACE_PLUGINS.find((plugin) => plugin.slug === "hindsight")?.apps[0];
if (!HINDSIGHT) throw new Error("The catalog must carry the Hindsight plugin with an app.");
const [FIRST_FLOW, ...OTHER_FLOWS] = HINDSIGHT.server.auth ?? [];
if (!FIRST_FLOW) throw new Error("Hindsight must declare connect flows.");
const FLOWS: readonly [McpConnectFlow, ...McpConnectFlow[]] = [FIRST_FLOW, ...OTHER_FLOWS];

interface ConnectPlaygroundProps {
  outcome: ConnectOutcome;
}

const SUBJECT = subjectFor(HINDSIGHT);

function ConnectPlayground(props: ConnectPlaygroundProps) {
  const stage = createConnectStage();
  const subject = SUBJECT;
  return (
    <ConnectStage connected={stage.connected()} openLabel={`Connect ${subject.name}`} onOpen={stage.reopen}>
      <Show when={stage.open()}>
        <McpConnectDialog
          subject={subject}
          flows={FLOWS}
          onTest={connectAs(props.outcome, subject.name)}
          onSignIn={connectAs(props.outcome, subject.name)}
          onConnected={stage.onConnected}
          onCancel={stage.close}
          onOpenUrl={fn()}
          onCancelSignIn={fn()}
        />
      </Show>
    </ConnectStage>
  );
}

const meta = {
  title: "Settings/McpConnectDialog",
  component: ConnectPlayground,
  args: { outcome: "connects" },
  argTypes: { outcome: { control: "select", options: CONNECT_OUTCOMES } },
  parameters: CONNECT_PARAMETERS,
  globals: CONNECT_GLOBALS,
  render: (args) => <SettledArgs>{() => <ConnectPlayground {...args} />}</SettledArgs>,
} satisfies Meta<typeof ConnectPlayground>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Hindsight runs in its cloud or on the user's own server, so connecting starts with that choice. */
export const OwnServerChoice: Story = {};
