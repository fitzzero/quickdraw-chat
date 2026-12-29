"use client";

import * as React from "react";
import { AppBar as MuiAppBar, Toolbar, IconButton, Box, Tooltip } from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import GitHubIcon from "@mui/icons-material/GitHub";
import { useTranslations } from "next-intl";
import { useIsMobile } from "../../hooks";
import { useLayout } from "../../providers/LayoutProvider";
import { GITHUB_URL } from "../../lib/site";
import { Logo } from "../common/Logo";
import { Breadcrumbs } from "./Breadcrumbs";
// ── quickdraw-experimental:start ──
import { ExperimentalSwitch } from "./ExperimentalSwitch";
// ── quickdraw-experimental:end ──

const APP_BAR_HEIGHT = 64;
const LEFT_DRAWER_WIDTH = 280;

export function AppBar(): React.ReactElement {
  const tCommon = useTranslations("Common");
  const isMobile = useIsMobile();
  const { setLeftDrawerOpen, rightSidebar, setRightDrawerOpen } = useLayout();

  const handleOpenLeftDrawer = (): void => {
    setLeftDrawerOpen(true);
  };
  const handleOpenRightDrawer = (): void => {
    setRightDrawerOpen(true);
  };

  return (
    <MuiAppBar
      position="fixed"
      elevation={0}
      sx={{
        borderRadius: 0,
        bgcolor: "background.paper",
        borderBottom: 1,
        borderColor: "divider",
        // On desktop, offset by left drawer width
        width: { xs: "100%", md: `calc(100% - ${LEFT_DRAWER_WIDTH}px)` },
        ml: { xs: 0, md: `${LEFT_DRAWER_WIDTH}px` },
      }}
    >
      <Toolbar sx={{ minHeight: APP_BAR_HEIGHT, gap: 1 }}>
        {/* Mobile: Hamburger menu */}
        <IconButton
          edge="start"
          onClick={handleOpenLeftDrawer}
          aria-label={tCommon("openMenu")}
          sx={{ mr: 1, display: { md: "none" } }}
        >
          <MenuIcon />
        </IconButton>

        {/* Mobile: App logo */}
        <Box sx={{ display: { xs: "flex", md: "none" }, alignItems: "center", mr: 1 }}>
          <Logo size={28} />
        </Box>

        {/* Breadcrumbs */}
        <Box sx={{ flex: 1 }}>
          <Breadcrumbs />
        </Box>

        {/* ── quickdraw-experimental:start ── */}
        <ExperimentalSwitch />
        {/* ── quickdraw-experimental:end ── */}

        {/* Source link */}
        <Tooltip title={tCommon("viewOnGitHub")}>
          <IconButton
            component="a"
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={tCommon("viewOnGitHub")}
          >
            <GitHubIcon />
          </IconButton>
        </Tooltip>

        {/* Mobile: Right sidebar toggle (only if page has right sidebar) */}
        {isMobile && Boolean(rightSidebar) && (
          <IconButton edge="end" onClick={handleOpenRightDrawer} aria-label={tCommon("details")}>
            <InfoOutlinedIcon />
          </IconButton>
        )}
      </Toolbar>
    </MuiAppBar>
  );
}

export { APP_BAR_HEIGHT };
