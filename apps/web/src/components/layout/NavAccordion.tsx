"use client";

import * as React from "react";
import {
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Box,
  Button,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Skeleton,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useQuickdraw } from "@fitzzero/quickdraw-core/client";
import type { NavItem } from "../../lib/navigation";
import { qd } from "../../lib/quickdraw";

interface NavAccordionProps {
  item: NavItem;
  onNavigate?: () => void;
}

// Navigation item IDs that have translations (Nav namespace keys)
const TRANSLATABLE_NAV_IDS = [
  "home",
  "chats",
  "profile",
  "account",
  // ── quickdraw-game:start ──
  "game",
  "scores",
  // ── quickdraw-game:end ──
] as const;

interface RecentChatsFailedProps {
  myChats: ReturnType<typeof qd.chatService.myChats.useCollection>;
}

/**
 * One line where the recent chats would be when they didn't load (`LoadFailed`
 * is too big for the sidebar), else nothing. A failed load hands back an empty
 * list; chats on screen stay there.
 */
function RecentChatsFailed({ myChats }: RecentChatsFailedProps): React.ReactElement | null {
  const t = useTranslations("Nav");
  const [retrying, setRetrying] = React.useState(false);

  const retry = async (): Promise<void> => {
    setRetrying(true);
    try {
      await myChats.refresh();
    } finally {
      setRetrying(false);
    }
  };

  if (myChats.error === null || myChats.items.length > 0) return null;
  return (
    <Box role="alert" sx={{ display: "flex", alignItems: "center", gap: 1, pl: 2, pr: 1 }}>
      <Typography variant="caption" color="error" sx={{ flex: 1 }}>
        {t("recentChatsFailed")}
      </Typography>
      <Button
        size="small"
        color="error"
        disabled={retrying}
        onClick={() => {
          void retry();
        }}
        sx={{ flexShrink: 0 }}
      >
        {t("recentChatsRetry")}
      </Button>
    </Box>
  );
}

export function NavAccordion({ item, onNavigate }: NavAccordionProps): React.ReactElement {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const [expanded, setExpanded] = React.useState(item.defaultExpanded ?? false);

  // Dynamic children: the live myChats collection (shared with the /chats
  // page — one subscription), most recent activity first: its first page
  // holds the latest chats
  const { userId } = useQuickdraw();
  const myChats = qd.chatService.myChats.useCollection(
    item.dynamicChildren === true && item.id === "chats" ? userId : null,
  );
  const { items: chats, isLoading: isLoadingChats } = myChats;

  // Get translated label for nav items, fall back to original label
  const getLabel = (navItem: NavItem): string => {
    const navId = TRANSLATABLE_NAV_IDS.find((id) => id === navItem.id);
    if (navId !== undefined) {
      return t(navId);
    }
    return navItem.label;
  };

  // Build children array - either static children or the 3 most recent chats
  const children: NavItem[] = React.useMemo(() => {
    if (item.children) return item.children;
    if (item.dynamicChildren === true && item.id === "chats") {
      return chats.slice(0, 3).map((chat) => ({
        id: chat.id,
        label: chat.title,
        href: `/chats/${chat.id}`,
      }));
    }
    return [];
  }, [item.children, item.dynamicChildren, item.id, chats]);

  const hasChildren = children.length > 0 || (item.dynamicChildren === true && isLoadingChats);
  const isSelected = pathname === item.href;
  const isChildSelected = children.some((child) => pathname === child.href);

  const Icon = item.icon;

  // Simple nav item without children
  if (!hasChildren && item.dynamicChildren !== true) {
    return (
      <ListItem disablePadding>
        <ListItemButton
          component={Link}
          href={item.href}
          selected={isSelected}
          onClick={onNavigate}
          sx={{ borderRadius: 1 }}
        >
          {Icon && (
            <ListItemIcon sx={{ minWidth: 40 }}>
              <Icon fontSize="small" />
            </ListItemIcon>
          )}
          <ListItemText primary={getLabel(item)} />
        </ListItemButton>
      </ListItem>
    );
  }

  // Accordion nav item with children
  return (
    <Accordion
      expanded={expanded}
      onChange={(_, isExpanded): void => {
        setExpanded(isExpanded);
      }}
      disableGutters
      elevation={0}
      sx={{
        bgcolor: "transparent",
        "&:before": { display: "none" },
        "& .MuiAccordionDetails-root": {
          p: 0,
          pl: 2,
        },
      }}
    >
      {/* The page's link and the arrow beside each other: a link inside a
          button is one a screen reader can't reach */}
      <Box
        sx={{
          display: "flex",
          minHeight: 48,
          borderRadius: 1,
          bgcolor: isSelected || isChildSelected ? "action.selected" : "transparent",
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <ListItemButton
          component={Link}
          href={item.href}
          onClick={onNavigate}
          sx={{ py: 0, "&:hover": { bgcolor: "transparent" } }}
        >
          {Icon && (
            <ListItemIcon sx={{ minWidth: 40 }}>
              <Icon fontSize="small" />
            </ListItemIcon>
          )}
          <ListItemText primary={getLabel(item)} />
        </ListItemButton>
        <AccordionSummary
          expandIcon={<ExpandMoreIcon />}
          aria-label={item.dynamicChildren === true ? t("recentChats") : getLabel(item)}
          sx={{ width: "auto", flexShrink: 0, borderRadius: 1 }}
        />
      </Box>
      <AccordionDetails>
        <RecentChatsFailed myChats={myChats} />
        <List dense disablePadding>
          {item.dynamicChildren === true && isLoadingChats ? (
            <>
              <ListItem>
                <Skeleton variant="text" width="80%" />
              </ListItem>
              <ListItem>
                <Skeleton variant="text" width="60%" />
              </ListItem>
            </>
          ) : (
            children.map((child) => (
              <ListItem key={child.id} disablePadding>
                <ListItemButton
                  component={Link}
                  href={child.href}
                  selected={pathname === child.href}
                  onClick={onNavigate}
                  sx={{ borderRadius: 1, pl: 2 }}
                >
                  <ListItemText
                    primary={getLabel(child)}
                    slotProps={{
                      primary: {
                        variant: "body2",
                        noWrap: true,
                      },
                    }}
                  />
                </ListItemButton>
              </ListItem>
            ))
          )}
        </List>
      </AccordionDetails>
    </Accordion>
  );
}
