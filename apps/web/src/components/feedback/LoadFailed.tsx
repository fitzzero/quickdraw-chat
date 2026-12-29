"use client";

import * as React from "react";
import { Box } from "@mui/material";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import { useTranslations } from "next-intl";
import { useErrorText } from "../../hooks/useErrorText";
import { FeedbackPanel } from "./FeedbackPanel";

export interface LoadFailedProps {
  /** What did not load, e.g. "Couldn't load your chats". */
  title: string;
  /** The read's `error`: the panel puts it into words. */
  error: unknown;
  /** Reads it again (`refresh`, `refetch`). The button waits until that settles. */
  onRetry: () => Promise<unknown>;
}

/**
 * Stands where a list would, when it failed to load: what failed, why, and
 * "Try again". Ask a read for its `error` before saying that there is
 * nothing: a failed `useCollection` hands back an empty list, not loading.
 */
export function LoadFailed({ title, error, onRetry }: LoadFailedProps): React.ReactElement {
  const t = useTranslations("LoadFailed");
  const errorText = useErrorText();
  const [retrying, setRetrying] = React.useState(false);

  const retry = async (): Promise<void> => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <Box role="alert">
      <FeedbackPanel
        icon={ErrorOutlineIcon}
        iconColor="error.main"
        title={title}
        message={errorText(error)}
        onAction={() => {
          void retry();
        }}
        actionDisabled={retrying}
        actionLabel={t("tryAgain")}
      />
    </Box>
  );
}
