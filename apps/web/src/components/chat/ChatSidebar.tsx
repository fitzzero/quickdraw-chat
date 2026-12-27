"use client";

import * as React from "react";
import {
  Box,
  Typography,
  TextField,
  Button,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  IconButton,
  Chip,
  Divider,
  Skeleton,
  InputAdornment,
  CircularProgress,
} from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import DeleteIcon from "@mui/icons-material/Delete";
import RemoveCircleOutlineIcon from "@mui/icons-material/RemoveCircleOutline";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useJoin, useQuickdraw } from "@fitzzero/quickdraw-core/client";
import { UserAvatar } from "../user";
import { ConfirmDialog } from "../feedback";
import { isComposing } from "../../lib/keys";
import { qd } from "../../lib/quickdraw";
import { useErrorText } from "../../hooks/useErrorText";
import type { ChatDTO, ChatMemberDTO, AccessLevel } from "@project/shared";

interface ChatSidebarProps {
  chatId: string;
}

// Helper to compare access levels
const ACCESS_LEVELS: AccessLevel[] = ["Public", "Read", "Moderate", "Admin"];
function isLevelSufficient(
  userLevel: AccessLevel | undefined,
  requiredLevel: AccessLevel,
): boolean {
  if (!userLevel) return false;
  return ACCESS_LEVELS.indexOf(userLevel) >= ACCESS_LEVELS.indexOf(requiredLevel);
}

/**
 * Resolve the user's effective access level for the chat from their
 * service-wide level and their per-chat membership level.
 */
function resolveEffectiveLevel(
  serviceLevel: AccessLevel | undefined,
  entryLevel: AccessLevel | undefined,
): AccessLevel | undefined {
  if (!serviceLevel) return entryLevel;
  return isLevelSufficient(serviceLevel, entryLevel ?? "Public") ? serviceLevel : entryLevel;
}

/** A member's level as a badge: its label's key (in ChatSidebar's messages) and color. */
function getRoleBadge(level: string): {
  labelKey: "roleAdmin" | "roleModerate" | "roleRead";
  color: "default" | "primary" | "secondary";
} {
  switch (level) {
    case "Admin":
      return { labelKey: "roleAdmin", color: "secondary" };
    case "Moderate":
      return { labelKey: "roleModerate", color: "primary" };
    default:
      return { labelKey: "roleRead", color: "default" };
  }
}

interface ChatTitleSectionProps {
  chat: ChatDTO | undefined;
  canModerate: boolean;
  /** Renames the chat: shown at once, dropped again if the server refuses. */
  onRename: (title: string) => void;
  /** Why the last rename was refused, if it was. */
  renameError: string | null;
}

function ChatTitleSection({
  chat,
  canModerate,
  onRename,
  renameError,
}: ChatTitleSectionProps): React.ReactElement {
  const t = useTranslations("ChatWindow");
  // The title being edited; null while not editing
  const [draft, setDraft] = React.useState<string | null>(null);

  // Commits on blur or Enter (the rename is optimistic: the list shows it at once)
  const commit = (): void => {
    if (draft === null) return;
    const title = draft.trim();
    setDraft(null);
    if (chat && title.length > 0 && title !== chat.title) {
      onRename(title);
    }
  };

  return (
    <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
      {draft !== null && chat ? (
        <TextField
          fullWidth
          size="small"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (isComposing(e)) return;
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setDraft(null);
          }}
          autoFocus
          slotProps={{ htmlInput: { maxLength: 100, "aria-label": t("chatTitleLabel") } }}
        />
      ) : (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="h6" sx={{ flex: 1 }}>
            {chat?.title ?? <Skeleton width="60%" />}
          </Typography>
          {canModerate && (
            <IconButton
              size="small"
              onClick={() => {
                setDraft(chat?.title ?? "");
              }}
              aria-label={t("renameChat")}
            >
              <EditIcon fontSize="small" />
            </IconButton>
          )}
        </Box>
      )}
      {renameError !== null && (
        <Typography variant="caption" color="error" sx={{ display: "block", mt: 0.5 }}>
          {renameError}
        </Typography>
      )}
    </Box>
  );
}

interface InviteSectionProps {
  chatId: string;
}

function InviteSection({ chatId }: InviteSectionProps): React.ReactElement {
  const t = useTranslations("ChatSidebar");
  const errorText = useErrorText();
  const [inviteUsername, setInviteUsername] = React.useState("");
  const [inviteError, setInviteError] = React.useState<string | null>(null);

  // The new member shows in the roster through the memberUpdate event, and the
  // chat in their list through myChats. An invite above the inviter's own
  // level is FORBIDDEN (this form invites at Read).
  const inviteByName = qd.chatService.inviteByName.useMutation({
    onSuccess: (result, { userName }) => {
      if ("error" in result) {
        setInviteError(
          result.error === "already_member"
            ? t("inviteAlreadyMember", { name: userName })
            : t("inviteUserNotFound"),
        );
      } else {
        setInviteUsername("");
        setInviteError(null);
      }
    },
    onError: (error) => {
      setInviteError(errorText(error));
    },
  });

  const handleInvite = (): void => {
    if (!inviteUsername.trim()) return;
    setInviteError(null);
    inviteByName.mutate({
      chatId,
      userName: inviteUsername.trim(),
      level: "Read",
    });
  };

  return (
    <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
      <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
        {t("inviteTitle")}
      </Typography>
      <TextField
        size="small"
        fullWidth
        placeholder={t("invitePlaceholder")}
        value={inviteUsername}
        onChange={(e) => {
          setInviteUsername(e.target.value);
          setInviteError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !isComposing(e)) handleInvite();
        }}
        error={inviteError !== null && inviteError !== ""}
        helperText={inviteError}
        slotProps={{
          htmlInput: { "aria-label": t("inviteLabel") },
          input: {
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  onClick={handleInvite}
                  disabled={!inviteUsername.trim() || inviteByName.isPending}
                  edge="end"
                  size="small"
                  aria-label={t("inviteButton")}
                >
                  {inviteByName.isPending ? <CircularProgress size={20} /> : <PersonAddIcon />}
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />
    </Box>
  );
}

interface MembersSectionProps {
  members: ChatMemberDTO[];
  isLoading: boolean;
  /** Why reading the roster (and joining its room) was refused, for people; `null` when it was not. */
  error: string | null;
  /** Reads the roster again at once, after a refusal. */
  onRetry: () => void;
  canRemoveMember: (member: ChatMemberDTO) => boolean;
  onRemoveMember: (member: ChatMemberDTO) => void;
}

function MembersSection({
  members,
  isLoading,
  error,
  onRetry,
  canRemoveMember,
  onRemoveMember,
}: MembersSectionProps): React.ReactElement {
  const t = useTranslations("ChatSidebar");
  const tCommon = useTranslations("Common");

  return (
    <Box sx={{ flex: 1, overflow: "auto", p: 2 }}>
      <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
        {t("membersTitle")}
      </Typography>
      {error !== null && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
          <Typography variant="caption" color="error" sx={{ flex: 1 }}>
            {t("membersFailed", { reason: error })}
          </Typography>
          <Button size="small" color="error" onClick={onRetry}>
            {t("membersRetry")}
          </Button>
        </Box>
      )}
      {isLoading ? (
        <List dense disablePadding>
          {[1, 2, 3].map((i) => (
            <ListItem key={i} disablePadding sx={{ py: 0.5 }}>
              <ListItemAvatar sx={{ minWidth: 40 }}>
                <Skeleton variant="circular" width={32} height={32} />
              </ListItemAvatar>
              <ListItemText primary={<Skeleton width="60%" />} />
            </ListItem>
          ))}
        </List>
      ) : (
        <List dense disablePadding>
          {members.map((member) => {
            const badge = getRoleBadge(member.level);
            const removable = canRemoveMember(member);
            return (
              <ListItem
                key={member.id}
                disablePadding
                // disablePadding drops the 48px a secondary action is kept clear of
                sx={{ py: 0.5, pr: removable ? 6 : 0 }}
                secondaryAction={
                  removable ? (
                    <IconButton
                      edge="end"
                      size="small"
                      onClick={() => {
                        onRemoveMember(member);
                      }}
                      aria-label={t("removeMember", {
                        name: member.user.name ?? tCommon("unknownUser"),
                      })}
                      sx={{ opacity: 0.5, "&:hover": { opacity: 1 } }}
                    >
                      <RemoveCircleOutlineIcon fontSize="small" />
                    </IconButton>
                  ) : null
                }
              >
                <ListItemAvatar sx={{ minWidth: 40 }}>
                  <UserAvatar userId={member.userId} size={32} />
                </ListItemAvatar>
                <ListItemText
                  primary={
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      <Typography variant="body2" noWrap>
                        {member.user.name ?? tCommon("unknownUser")}
                      </Typography>
                      <Chip
                        label={t(badge.labelKey)}
                        color={badge.color}
                        size="small"
                        // a long name gives way, never the badge
                        sx={{ height: 20, fontSize: "0.7rem", flexShrink: 0 }}
                      />
                    </Box>
                  }
                />
              </ListItem>
            );
          })}
        </List>
      )}
    </Box>
  );
}

export function ChatSidebar({ chatId }: ChatSidebarProps): React.ReactElement {
  const t = useTranslations("ChatSidebar");
  const tCommon = useTranslations("Common");
  const router = useRouter();
  const errorText = useErrorText();
  const { userId, serviceAccess } = useQuickdraw();

  // The chat, live (its title)
  const { data: chat } = qd.chatService.useEntity(chatId);

  // Members roster: a query-shaped read (memberships joined to profiles).
  // Reading it puts this socket in the chat's room, where the server sends
  // memberUpdate whenever the chat's members change (an invite, a removal, a
  // leave), so it is read with useJoin: again on every connection (a
  // reconnected socket is in no room) and for each chat shown. Each answer
  // and each memberUpdate's roster go into the query's cache, which the
  // roster below reads without fetching. A refusal stands until the next
  // connection: the roster says why, with a retry (the same call, now).
  const rosterJoin = useJoin(
    qd.chatService.getChatMembers,
    { chatId },
    {
      enabled: chatId !== "",
      onJoined: (roster) => {
        qd.chatService.getChatMembers.setData({ chatId }, roster);
      },
    },
  );
  const { data: queryMembers } = qd.chatService.getChatMembers.useQuery(
    { chatId },
    { enabled: false },
  );
  qd.chatService.memberUpdate.useEvent((update) => {
    if (update.chatId === chatId) {
      qd.chatService.getChatMembers.setData({ chatId }, update.members);
    }
  });
  // Their names, live, from the rows that their pictures hold (UserAvatar). The
  // roster's own copy shows while a row isn't there
  const memberIds = React.useMemo(
    () => queryMembers?.map((member) => member.userId) ?? [],
    [queryMembers],
  );
  const { byId: people } = qd.userService.useEntities(memberIds);
  const members = React.useMemo(
    () =>
      (queryMembers ?? []).map((member) => ({
        ...member,
        user: people.get(member.userId) ?? member.user,
      })),
    [queryMembers, people],
  );
  const rosterError = rosterJoin.status === "error" ? errorText(rosterJoin.error) : null;
  const membersLoading = queryMembers === undefined && rosterError === null;

  // UI state
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [removeMemberDialogOpen, setRemoveMemberDialogOpen] = React.useState(false);
  const [memberToRemove, setMemberToRemove] = React.useState<ChatMemberDTO | null>(null);

  // Service methods (mutations only). A rename is optimistic: the new title
  // shows at once here, in the page title and in every list holding the chat
  // (myChats items), is dropped if the server refuses it, and gives way to
  // the server's row. (The default for a mutation with `id` and an "entity"
  // output, written out.)
  const updateTitle = qd.chatService.updateTitle.useMutation({
    optimistic: (input, cache) => {
      cache.patchEntity(input.id, { title: input.title });
    },
  });
  const removeUser = qd.chatService.removeUser.useMutation();
  const deleteChat = qd.chatService.deleteChat.useMutation({
    onSuccess: () => {
      router.push("/chats");
    },
  });

  // Get current user's membership level
  const currentUserMember = React.useMemo(
    () => members.find((m) => m.userId === userId),
    [members, userId],
  );

  // Check permissions
  const serviceLevel: AccessLevel | undefined = serviceAccess?.chatService;
  const effectiveLevel = resolveEffectiveLevel(serviceLevel, currentUserMember?.level);

  const canModerate = isLevelSufficient(effectiveLevel, "Moderate");
  const canAdmin = isLevelSufficient(effectiveLevel, "Admin");

  // Handle title update
  const { mutate: rename } = updateTitle;
  const handleRename = React.useCallback(
    (title: string): void => {
      rename({ id: chatId, title });
    },
    [rename, chatId],
  );
  const renameError =
    updateTitle.error === null ? null : t("renameFailed", { reason: errorText(updateTitle.error) });

  // Handle remove member
  const handleRemoveMember = React.useCallback((member: ChatMemberDTO): void => {
    setMemberToRemove(member);
    setRemoveMemberDialogOpen(true);
  }, []);

  const confirmRemoveMember = (): void => {
    if (!memberToRemove) return;
    removeUser.mutate(
      { id: chatId, userId: memberToRemove.userId },
      {
        onSettled: () => {
          setRemoveMemberDialogOpen(false);
          setMemberToRemove(null);
        },
      },
    );
  };

  // Handle delete chat
  const handleDeleteChat = (): void => {
    deleteChat.mutate(
      { id: chatId },
      {
        onError: () => {
          setDeleteDialogOpen(false);
        },
      },
    );
  };

  // A refused removal or deletion (FORBIDDEN, say), said once under the roster
  const actionError = removeUser.error ?? deleteChat.error;

  // The server's rules for removing a member, offered only where they pass:
  // a Moderate removes members below their own level, an Admin anyone, and
  // the chat keeps an Admin
  const adminCount = React.useMemo(
    () => members.filter((member) => member.level === "Admin").length,
    [members],
  );
  const canRemoveMember = React.useCallback(
    (member: ChatMemberDTO): boolean => {
      if (!canModerate) return false;
      // Can't remove self
      if (member.userId === userId) return false;
      if (member.level === "Admin" && adminCount <= 1) return false;
      return (
        effectiveLevel === "Admin" || !isLevelSufficient(member.level, effectiveLevel ?? "Public")
      );
    },
    [canModerate, userId, effectiveLevel, adminCount],
  );

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Chat Title Section */}
      <ChatTitleSection
        chat={chat}
        canModerate={canModerate}
        onRename={handleRename}
        renameError={renameError}
      />

      {/* Invite Section */}
      {canModerate && <InviteSection chatId={chatId} />}

      {/* Members List */}
      <MembersSection
        members={members}
        isLoading={membersLoading}
        error={rosterError}
        onRetry={rosterJoin.retry}
        canRemoveMember={canRemoveMember}
        onRemoveMember={handleRemoveMember}
      />

      {actionError !== null && (
        <Typography variant="caption" color="error" sx={{ px: 2, pb: 1 }}>
          {errorText(actionError)}
        </Typography>
      )}

      {/* Delete Section */}
      {canAdmin && (
        <>
          <Divider />
          <Box sx={{ p: 2 }}>
            <Button
              variant="outlined"
              color="error"
              startIcon={<DeleteIcon />}
              fullWidth
              onClick={() => {
                setDeleteDialogOpen(true);
              }}
            >
              {t("deleteChatButton")}
            </Button>
          </Box>
        </>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onClose={() => {
          setDeleteDialogOpen(false);
        }}
        onConfirm={handleDeleteChat}
        title={t("deleteChatConfirmTitle")}
        message={t("deleteChatConfirmMessage")}
        confirmLabel={tCommon("delete")}
        destructive
        isLoading={deleteChat.isPending}
      />

      {/* Remove Member Confirmation Dialog */}
      <ConfirmDialog
        open={removeMemberDialogOpen}
        onClose={() => {
          setRemoveMemberDialogOpen(false);
          setMemberToRemove(null);
        }}
        onConfirm={confirmRemoveMember}
        title={t("removeMemberConfirmTitle")}
        message={t("removeMemberConfirmMessage", {
          name: memberToRemove?.user.name ?? tCommon("unknownUser"),
        })}
        confirmLabel={tCommon("confirm")}
        destructive
        isLoading={removeUser.isPending}
      />
    </Box>
  );
}
