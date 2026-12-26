"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { Box } from "@mui/material";
import SpeakerNotesOffIcon from "@mui/icons-material/SpeakerNotesOff";
import { useTranslations } from "next-intl";
import { ChatWindow, ChatSidebar } from "../../../components/chat";
import { usePageTitle, useRightSidebar } from "../../../providers";
import { qd } from "../../../lib/quickdraw";
import { FeedbackPanel, LoadFailed, NotFound } from "../../../components/feedback";

/** Asks for the chat again, by loading the page again. */
function reload(): Promise<void> {
  // quickdraw-5.0 finding: `useEntity` has no `refresh`, so a row that failed
  // to load is read again only on the next connection, or with the whole page
  window.location.reload();
  return Promise.resolve();
}

export default function ChatPage(): React.ReactElement {
  const params = useParams<{ chatId: string }>();
  const chatId = params.chatId;
  const t = useTranslations("ChatWindow");

  // The chat, live: renamed by anyone, it updates; deleted, it is removed. One
  // on screen stays there when a later read fails (after a reconnect, say)
  const { data: chat, error, isRemoved } = qd.chatService.useEntity(chatId);
  const isMissing = isRemoved || (error !== null && chat === undefined);

  // Set page title from chat data
  usePageTitle(chat?.title ?? null);

  // Set right sidebar content: none beside a chat that isn't there
  const sidebarContent = React.useMemo(
    () => (isMissing ? null : <ChatSidebar chatId={chatId} />),
    [chatId, isMissing],
  );
  useRightSidebar(sidebarContent);

  // FORBIDDEN is the server's answer for a chat the user is no member of,
  // and for one that does not exist (deleted while the page was offline, or
  // never there): it never tells a stranger which chat ids exist. So the page
  // says both. A chat deleted while open arrives as removed: that one is gone.
  if (error?.code === "FORBIDDEN") {
    return (
      <FeedbackPanel
        icon={SpeakerNotesOffIcon}
        iconColor="text.secondary"
        title={t("unavailableTitle")}
        message={t("unavailable")}
        actionHref="/chats"
        actionLabel={t("backToChats")}
      />
    );
  }
  if (isRemoved) {
    return <NotFound message={t("notFound")} backHref="/chats" backLabel={t("backToChats")} />;
  }
  if (isMissing) {
    return <LoadFailed title={t("loadFailed")} error={error} onRetry={reload} />;
  }

  // Loading state handled by ChatWindow
  return (
    <Box
      sx={{
        height: "calc(100vh - 128px)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <ChatWindow chatId={chatId} />
    </Box>
  );
}
