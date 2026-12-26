"use client";

import * as React from "react";
import {
  Breadcrumbs as MuiBreadcrumbs,
  Link as MuiLink,
  Typography,
  Menu,
  MenuItem,
  ButtonBase,
} from "@mui/material";
import NavigateNextIcon from "@mui/icons-material/NavigateNext";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import Link from "next/link";
import { usePathname, useSelectedLayoutSegments } from "next/navigation";
import { useTranslations } from "next-intl";
import { buildBreadcrumbs, type BreadcrumbItem } from "../../lib/navigation";
import { useLayout } from "../../providers/LayoutProvider";

// Navigation labels that have translations: their Nav namespace keys
const TRANSLATABLE_LABELS: Readonly<Record<string, string>> = {
  Home: "home",
  Chats: "chats",
  // pages outside the main menu: their crumb is the word from the address
  profile: "profile",
  account: "account",
  admin: "admin",
  // ── quickdraw-game:start ──
  Game: "game",
  "High Scores": "scores",
  // ── quickdraw-game:end ──
};

interface BreadcrumbLinkProps {
  item: BreadcrumbItem;
  isLast: boolean;
  translateLabel: (label: string) => string;
}

function BreadcrumbLink({ item, isLast, translateLabel }: BreadcrumbLinkProps): React.ReactElement {
  const [anchorEl, setAnchorEl] = React.useState<HTMLElement | null>(null);
  const hasSiblings = item.siblings !== undefined && item.siblings.length > 1;

  const handleOpen = (event: React.MouseEvent<HTMLElement>) => {
    if (hasSiblings) {
      setAnchorEl(event.currentTarget);
    }
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const translatedLabel = translateLabel(item.label);

  // Last item without siblings - just text
  if (isLast && !hasSiblings) {
    return (
      <Typography color="text.primary" variant="body2">
        {translatedLabel}
      </Typography>
    );
  }

  // A page above this one: a link, not one inside a button
  if (!hasSiblings) {
    return (
      <MuiLink
        component={Link}
        href={item.href}
        variant="body2"
        color="text.secondary"
        underline="hover"
        sx={{ px: 1 }}
      >
        {translatedLabel}
      </MuiLink>
    );
  }

  // Clickable with dropdown
  return (
    <>
      <ButtonBase
        onClick={handleOpen}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 1,
          py: 0.5,
          borderRadius: 1,
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <Typography
          component="span"
          variant="body2"
          color={isLast ? "text.primary" : "text.secondary"}
        >
          {translatedLabel}
        </Typography>
        <ExpandMoreIcon fontSize="small" sx={{ color: "text.secondary", fontSize: 18 }} />
      </ButtonBase>

      {hasSiblings && (
        <Menu
          anchorEl={anchorEl}
          open={Boolean(anchorEl)}
          onClose={handleClose}
          anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        >
          {item.siblings?.map((sibling) => (
            <MenuItem
              key={sibling.href}
              component={Link}
              href={sibling.href}
              onClick={handleClose}
              selected={sibling.href === item.href}
            >
              {translateLabel(sibling.label)}
            </MenuItem>
          ))}
        </Menu>
      )}
    </>
  );
}

export function Breadcrumbs(): React.ReactElement {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const { pageTitle } = useLayout();
  // One HTML page serves every address that no page has, and it can't know which one
  const isUnknown = useSelectedLayoutSegments()[0] === "/_not-found";

  // Translate label if it's a known navigation label
  const translateLabel = React.useCallback(
    (label: string): string => {
      const key: string | undefined = TRANSLATABLE_LABELS[label];
      if (key !== undefined) {
        return t(key);
      }
      return label;
    },
    [t],
  );

  const items = React.useMemo(() => {
    const breadcrumbs = isUnknown ? [] : buildBreadcrumbs(pathname);

    // Replace last item's label with pageTitle if set (for dynamic pages)
    if (pageTitle !== null && pageTitle !== "" && breadcrumbs.length > 0) {
      const lastIndex = breadcrumbs.length - 1;
      breadcrumbs[lastIndex] = {
        ...breadcrumbs[lastIndex],
        label: pageTitle,
      };
    }

    return breadcrumbs;
  }, [pathname, pageTitle, isUnknown]);

  return (
    <MuiBreadcrumbs
      separator={<NavigateNextIcon fontSize="small" />}
      sx={{ "& .MuiBreadcrumbs-separator": { mx: 0.5 } }}
    >
      {items.map((item, index) => (
        <BreadcrumbLink
          key={item.href}
          item={item}
          isLast={index === items.length - 1}
          translateLabel={translateLabel}
        />
      ))}
    </MuiBreadcrumbs>
  );
}
