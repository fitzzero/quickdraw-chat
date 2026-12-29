"use client";

import * as React from "react";
import { Box, Container, Link as MuiLink, Stack, Typography } from "@mui/material";
import { useTranslations } from "next-intl";
import { CORE_NPM_URL, GITHUB_URL } from "../../lib/site";
import {
  CLONE_COMMANDS,
  // ── quickdraw-template:start ──
  FORK_COMMAND,
  // ── quickdraw-template:end ──
} from "./content";
import { TerminalFrame } from "./TerminalFrame";

function TerminalPaper({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <TerminalFrame>
      <Box sx={{ p: 2.5, fontFamily: "var(--font-mono), monospace", fontSize: 14 }}>{children}</Box>
    </TerminalFrame>
  );
}

function CommandLine({ command }: { command: string }): React.ReactElement {
  return (
    <Box sx={{ display: "flex", gap: 1.25, py: 0.5, overflowX: "auto" }}>
      <Box component="span" sx={{ color: "primary.light", userSelect: "none" }}>
        {"$"}
      </Box>
      {/* browsers give <code> a font of their own */}
      <Box
        component="code"
        sx={{ color: "text.primary", fontFamily: "inherit", whiteSpace: "nowrap" }}
      >
        {command}
      </Box>
    </Box>
  );
}

/** How high all of it is, without the padding. Change it with the content. */
const HEIGHT = { xs: 429, sm: 387 };
// ── quickdraw-template:start ──
// and the two lines about an app of one's own
HEIGHT.xs += 89;
HEIGHT.sm += 69;
// ── quickdraw-template:end ──

export function QuickStart(): React.ReactElement {
  const t = useTranslations("Landing");

  return (
    <Container
      maxWidth="md"
      sx={{
        pb: { xs: 6, md: 10 },
        // Undrawn until it comes near, so that Chromium on a phone doesn't
        // fetch the code font at the start. It draws 1.5 screens ahead: a
        // desktop's screen reaches this, and fetches the font at once. Safari
        // fetches it with the page on every screen, drawn or not.
        contentVisibility: "auto",
        containIntrinsicHeight: { xs: `auto ${HEIGHT.xs}px`, sm: `auto ${HEIGHT.sm}px` },
      }}
    >
      <Typography variant="overline" color="primary.light" sx={{ display: "block" }}>
        {t("quickStartOverline")}
      </Typography>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 4 }}>
        {t("quickStartTitle")}
      </Typography>

      <TerminalPaper>
        {CLONE_COMMANDS.map((command) => (
          <CommandLine key={command} command={command} />
        ))}
        {/* ── quickdraw-template:start ── */}
        <Box sx={{ color: "text.secondary", pt: 2, pb: 0.5 }}>
          <Typography variant="body2" sx={{ fontFamily: "inherit" }}>
            {t("quickStartForkHint")}
          </Typography>
        </Box>
        <CommandLine command={FORK_COMMAND} />
        {/* ── quickdraw-template:end ── */}
      </TerminalPaper>

      <Stack direction="row" spacing={3} justifyContent="center" sx={{ mt: 5 }}>
        <MuiLink
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          color="text.secondary"
          underline="hover"
          variant="body2"
        >
          {t("footerGitHub")}
        </MuiLink>
        <MuiLink
          href={CORE_NPM_URL}
          target="_blank"
          rel="noopener noreferrer"
          color="text.secondary"
          underline="hover"
          variant="body2"
        >
          {t("footerCore")}
        </MuiLink>
      </Stack>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", textAlign: "center", mt: 1.5 }}
      >
        {t("footerNote")}
      </Typography>
    </Container>
  );
}
