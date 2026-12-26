"use client";

import * as React from "react";
import {
  Box,
  Typography,
  Paper,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Button,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
  Skeleton,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useQuickdraw } from "@fitzzero/quickdraw-core/client";
import { LoadFailed } from "../../components/feedback";
import { useErrorText } from "../../hooks/useErrorText";
import { isComposing } from "../../lib/keys";
import { qd } from "../../lib/quickdraw";

export default function ChatsPage(): React.ReactElement {
  const t = useTranslations("ChatsPage");
  const tCommon = useTranslations("Common");
  const tChatList = useTranslations("ChatList");
  const tChatWindow = useTranslations("ChatWindow");
  const router = useRouter();
  const errorText = useErrorText();
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false);
  const [newChatTitle, setNewChatTitle] = React.useState("");

  // Live chat list: the myChats collection (scope: the signed-in user) sends
  // added/updated/removed deltas, so a chat someone else creates with you
  // appears without a refresh, and a new message moves its chat to the top:
  // the contract orders the list by lastMessageAt, newest first. Every page
  // stays loaded (load: "all"); the sidebar holds the same scope.
  const { userId } = useQuickdraw();
  const myChats = qd.chatService.myChats.useCollection(userId, { load: "all" });
  const { items: chats, isLoading, error } = myChats;

  // Create chat mutation — no refetch on success: the collection's `added`
  // delta puts the new chat into the list on its own
  const createChat = qd.chatService.createChat.useMutation({
    onSuccess: (data) => {
      setCreateDialogOpen(false);
      setNewChatTitle("");
      router.push(`/chats/${data.id}`);
    },
  });

  const handleCreateChat = () => {
    // a second Enter would make a second chat
    if (newChatTitle.trim() && !createChat.isPending) {
      createChat.mutate({ title: newChatTitle.trim() });
    }
  };

  const closeCreateDialog = (): void => {
    setCreateDialogOpen(false);
    createChat.reset();
  };

  return (
    <Box sx={{ maxWidth: 800, mx: "auto" }}>
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          mb: 3,
        }}
      >
        <Typography variant="h4" component="h1" sx={{ fontWeight: 600 }}>
          {t("title")}
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={(): void => {
            setCreateDialogOpen(true);
          }}
        >
          {tChatList("newChat")}
        </Button>
      </Box>

      {/* Chat List: a failed load hands back an empty one, so ask for the
          error before saying there are none. Chats on screen stay there */}
      {error !== null && chats.length === 0 ? (
        <LoadFailed title={t("loadFailed")} error={error} onRetry={() => myChats.refresh()} />
      ) : (
        <Paper>
          {isLoading ? (
            <List>
              {[1, 2, 3].map((i) => (
                <ListItem key={i} divider>
                  <ListItemText
                    primary={<Skeleton variant="text" width="60%" />}
                    secondary={<Skeleton variant="text" width="30%" />}
                  />
                </ListItem>
              ))}
            </List>
          ) : chats.length === 0 ? (
            <Box sx={{ p: 4, textAlign: "center" }}>
              <Typography color="text.secondary" sx={{ mb: 2 }}>
                {t("noChats")}
              </Typography>
              <Button
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={(): void => {
                  setCreateDialogOpen(true);
                }}
              >
                {t("createFirst")}
              </Button>
            </Box>
          ) : (
            <List disablePadding>
              {chats.map((chat, index) => (
                <ListItem key={chat.id} disablePadding divider={index < chats.length - 1}>
                  <ListItemButton component={Link} href={`/chats/${chat.id}`}>
                    <ListItemText
                      primary={chat.title}
                      secondary={
                        <>
                          {tChatList("memberCount", { count: chat.memberCount })}
                          {/* lastMessageAt starts at createdAt: a chat nobody wrote in yet */}
                          {chat.lastMessageAt !== chat.createdAt && (
                            <>
                              {" "}
                              ·{" "}
                              {t("lastMessage", {
                                date: new Date(chat.lastMessageAt).toLocaleDateString(),
                              })}
                            </>
                          )}
                        </>
                      }
                    />
                  </ListItemButton>
                </ListItem>
              ))}
            </List>
          )}
        </Paper>
      )}

      {/* Create Chat Dialog */}
      <Dialog open={createDialogOpen} onClose={closeCreateDialog} maxWidth="xs" fullWidth>
        <DialogTitle>{tChatWindow("createDialogTitle")}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label={tChatWindow("chatTitleLabel")}
            fullWidth
            variant="outlined"
            value={newChatTitle}
            onChange={(e): void => {
              setNewChatTitle(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isComposing(e)) handleCreateChat();
            }}
            error={createChat.error !== null}
            helperText={createChat.error === null ? undefined : errorText(createChat.error)}
            slotProps={{ htmlInput: { maxLength: 100 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeCreateDialog}>{tCommon("cancel")}</Button>
          <Button
            onClick={handleCreateChat}
            variant="contained"
            disabled={!newChatTitle.trim() || createChat.isPending}
          >
            {createChat.isPending ? <CircularProgress size={20} /> : tCommon("create")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
