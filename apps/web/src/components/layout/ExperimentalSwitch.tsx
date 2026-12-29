"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { Box, Button } from "@mui/material";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import { useTranslations } from "next-intl";
import { chooseStandard, isOurs, isStandardChosen } from "@project/web-experimental/ours";

/**
 * Changes over to the app that quickdraw-ui draws (apps/web-experimental), at
 * this very address: both have the same ones, and next.config.mjs sends the
 * app that is chosen. A page that only this one has is there for everybody, so
 * from there one comes to the other app's home page.
 */
export function ExperimentalSwitch(): React.ReactElement {
  const t = useTranslations("Common");
  const pathname = usePathname();

  React.useEffect(() => {
    if (isStandardChosen()) chooseStandard(true);
    // The browser can bring a page back just as it was, and somebody may have
    // chosen the other app since
    const handleShow = ({ persisted }: PageTransitionEvent): void => {
      const isAnother = !isStandardChosen() && isOurs(window.location.pathname);
      if (persisted && isAnother) window.location.reload();
    };
    window.addEventListener("pageshow", handleShow);
    return (): void => {
      window.removeEventListener("pageshow", handleShow);
    };
  }, []);

  const handleSwitch = (): void => {
    chooseStandard(false);
    if (isOurs(pathname)) window.location.reload();
    else window.location.assign("/");
  };
  return (
    <Button
      color="inherit"
      startIcon={<SwapHorizIcon />}
      onClick={handleSwitch}
      aria-label={t("otherApp")}
      sx={{
        minWidth: 40,
        "& .MuiButton-startIcon": { mx: { xs: 0, md: 0.5 } },
        "& .MuiButton-startIcon svg": { fontSize: { xs: 24, md: 20 } },
      }}
    >
      {/* A phone's bar has no room for the words */}
      <Box component="span" sx={{ display: { xs: "none", md: "inline" } }}>
        {t("otherApp")}
      </Box>
    </Button>
  );
}
