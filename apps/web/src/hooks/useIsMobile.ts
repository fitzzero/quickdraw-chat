"use client";

import { useTheme, useMediaQuery } from "@mui/material";

/**
 * True on a phone's screen (below the md breakpoint, 900px). For behavior
 * only, such as which drawer a tap opens: the server has no width, so its
 * HTML, which is the first frame, always holds the answer `false`. How the
 * page looks belongs in `sx` breakpoints (`{ xs: ..., md: ... }`).
 */
export function useIsMobile(): boolean {
  const theme = useTheme();
  return useMediaQuery(theme.breakpoints.down("md"));
}
