import { QuickdrawError } from "@fitzzero/quickdraw-core";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { LoadFailed } from "./LoadFailed";

const meta = {
  title: "Feedback/LoadFailed",
  component: LoadFailed,
  args: {
    title: "Couldn't load your chats",
    error: new QuickdrawError("INTERNAL", "The server failed"),
    onRetry: fn(() => Promise.resolve()),
  },
} satisfies Meta<typeof LoadFailed>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
