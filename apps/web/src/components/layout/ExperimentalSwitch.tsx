"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { IconButton, Tooltip } from "@mui/material";
import ScienceOutlinedIcon from "@mui/icons-material/ScienceOutlined";
import { useTranslations } from "next-intl";

/**
 * Opens this page in the experimental app (apps/web-experimental), which has
 * the same addresses under /experimental. A plain link: it's another app, so
 * Next's router can't go there.
 */
export function ExperimentalSwitch(): React.ReactElement {
  const t = useTranslations("Common");
  const pathname = usePathname();
  return (
    <Tooltip title={t("openExperimental")}>
      <IconButton
        component="a"
        href={`/experimental${pathname === "/" ? "" : pathname}`}
        aria-label={t("openExperimental")}
      >
        <ScienceOutlinedIcon />
      </IconButton>
    </Tooltip>
  );
}
