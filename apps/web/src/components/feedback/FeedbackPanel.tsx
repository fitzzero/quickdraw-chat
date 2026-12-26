"use client";

import * as React from "react";
import { Box, Typography, Button, Paper } from "@mui/material";
import type { SvgIconComponent } from "@mui/icons-material";
import Link from "next/link";

interface FeedbackPanelContent {
  /** Rendered above the title. Sized and coloured by the panel. */
  icon: SvgIconComponent;
  /** Any MUI palette token, e.g. "text.secondary" or "error.main". */
  iconColor: string;
  title: string;
  message: string;
  actionLabel: string;
  /** MUI Button variant for the call to action. */
  actionVariant?: "contained" | "outlined";
}

/** The call to action: a link to another page, or a button that does something on this one. */
type FeedbackPanelAction =
  | { actionHref: string; onAction?: undefined; actionDisabled?: undefined }
  | { actionHref?: undefined; onAction: () => void; actionDisabled?: boolean };

export type FeedbackPanelProps = FeedbackPanelContent & FeedbackPanelAction;

/**
 * The centred icon + title + message + action panel shared by LoginRequired,
 * NoPermission, NotFound and LoadFailed. Presentational only: each wrapper
 * resolves its own translation namespace and passes finished strings, so the
 * namespaces stay literal and type-checked.
 */
export function FeedbackPanel({
  icon: Icon,
  iconColor,
  title,
  message,
  actionHref,
  onAction,
  actionDisabled,
  actionLabel,
  actionVariant = "outlined",
}: FeedbackPanelProps): React.ReactElement {
  const buttonStyle = {
    variant: actionVariant,
    size: actionVariant === "contained" ? "large" : "medium",
  } as const;
  return (
    <Box
      sx={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        minHeight: "50vh",
        p: 3,
      }}
    >
      <Paper
        sx={{
          p: 4,
          textAlign: "center",
          maxWidth: 400,
        }}
      >
        <Icon
          sx={{
            fontSize: 64,
            color: iconColor,
            mb: 2,
          }}
        />
        <Typography variant="h5" gutterBottom>
          {title}
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          {message}
        </Typography>
        {onAction === undefined ? (
          <Button component={Link} href={actionHref} {...buttonStyle}>
            {actionLabel}
          </Button>
        ) : (
          <Button onClick={onAction} disabled={actionDisabled} {...buttonStyle}>
            {actionLabel}
          </Button>
        )}
      </Paper>
    </Box>
  );
}
