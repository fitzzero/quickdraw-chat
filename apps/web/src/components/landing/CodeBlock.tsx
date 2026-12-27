"use client";

import * as React from "react";
import { Box } from "@mui/material";
import { type SnippetLanguage, TOKEN_COLORS, tokenize } from "./tokens";

interface CodeBlockProps {
  code: string;
  language: SnippetLanguage;
}

export function CodeBlock({ code, language }: CodeBlockProps): React.ReactElement {
  const tokens = React.useMemo(() => tokenize(code, language), [code, language]);

  return (
    <Box
      component="pre"
      sx={{
        m: 0,
        p: 2.5,
        overflowX: "auto",
        fontFamily: "var(--font-mono), monospace",
        fontSize: 13,
        lineHeight: 1.65,
        color: TOKEN_COLORS.plain,
      }}
    >
      {/* browsers give <code> a font of their own */}
      <Box component="code" sx={{ fontFamily: "inherit" }}>
        {tokens.map((token, index) => (
          <Box key={index} component="span" sx={{ color: TOKEN_COLORS[token.kind] }}>
            {token.text}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
