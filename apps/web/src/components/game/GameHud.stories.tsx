import { Box } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { PartyLeaderboard } from "@project/shared";
import { fn } from "storybook/test";
import { GameHud } from "./GameHud";

const LEADERBOARD: PartyLeaderboard = {
  kind: "leaderboard",
  entries: [
    { id: "user-ada", name: "Ada", len: 148 },
    { id: "user-grace", name: "Grace", len: 97 },
    { id: "npc-1", name: "Wiggles", len: 64 },
  ],
  rttMs: { "user-grace": 42 },
  fairLinkMs: 21,
};

const meta = {
  title: "Game/GameHud",
  component: GameHud,
  parameters: { layout: "fullscreen" },
  args: {
    party: { leaderboard: LEADERBOARD, role: "guest", onLeave: fn() },
  },
  decorators: [
    // The HUD is an absolute overlay above the game canvas
    (Story) => (
      <Box sx={{ position: "relative", height: "100vh", bgcolor: "#14171e" }}>
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof GameHud>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PartyGuest: Story = {};

export const PartyHost: Story = {
  args: { party: { leaderboard: LEADERBOARD, role: "host", onLeave: fn() } },
};
