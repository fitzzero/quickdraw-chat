"use client";

import * as React from "react";
import { Box, Drawer, SwipeableDrawer, List, Typography, Divider } from "@mui/material";
import { useTranslations } from "next-intl";
import { useIsMobile, useFilteredNavigation } from "../../hooks";
import { useLayout } from "../../providers/LayoutProvider";
import { Logo } from "../common/Logo";
import { NavAccordion } from "./NavAccordion";
import { UserMenu } from "./UserMenu";

const DRAWER_WIDTH = 280;

interface LeftSidebarProps {
  /** Height of the AppBar to account for */
  appBarHeight?: number;
}

export function LeftSidebar({ appBarHeight = 64 }: LeftSidebarProps): React.ReactElement {
  const t = useTranslations("Sidebar");
  const isMobile = useIsMobile();
  const { leftDrawerOpen, setLeftDrawerOpen } = useLayout();
  const { navigation } = useFilteredNavigation();

  const handleClose = (): void => {
    setLeftDrawerOpen(false);
  };
  const handleOpen = (): void => {
    setLeftDrawerOpen(true);
  };

  const sidebarContent = (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
      }}
    >
      {/* App Header */}
      <Box
        sx={{
          p: 2,
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          minHeight: appBarHeight,
        }}
      >
        <Logo size={32} />
        <Typography variant="h6" sx={{ fontWeight: 600 }}>
          {t("appName")}
        </Typography>
      </Box>

      <Divider />

      {/* Navigation */}
      <Box sx={{ flex: 1, overflow: "auto", py: 1, px: 1 }}>
        <List disablePadding>
          {navigation.map((item) => (
            <NavAccordion
              key={item.id}
              item={item}
              onNavigate={isMobile ? handleClose : undefined}
            />
          ))}
        </List>
      </Box>

      <Divider />

      {/* User Menu */}
      <UserMenu onNavigate={isMobile ? handleClose : undefined} />
    </Box>
  );

  // Mobile: SwipeableDrawer
  if (isMobile) {
    return (
      <SwipeableDrawer
        anchor="left"
        open={leftDrawerOpen}
        onClose={handleClose}
        onOpen={handleOpen}
        sx={{
          "& .MuiDrawer-paper": {
            width: DRAWER_WIDTH,
            bgcolor: "background.paper",
            borderRadius: 0,
          },
        }}
      >
        {sidebarContent}
      </SwipeableDrawer>
    );
  }

  // Desktop: permanent drawer. The server's HTML holds it on every screen, so
  // CSS hides it on a phone until the script swaps in the drawer above
  return (
    <Drawer
      variant="permanent"
      sx={{
        display: { xs: "none", md: "block" },
        width: DRAWER_WIDTH,
        flexShrink: 0,
        "& .MuiDrawer-paper": {
          width: DRAWER_WIDTH,
          bgcolor: "background.paper",
          borderRight: 1,
          borderColor: "divider",
          borderRadius: 0,
        },
      }}
    >
      {sidebarContent}
    </Drawer>
  );
}
