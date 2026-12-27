"use client";

import * as React from "react";
import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { useTranslations } from "next-intl";
import type { DiscordSDK } from "@discord/embedded-app-sdk";
import { QuickdrawProvider } from "@fitzzero/quickdraw-core/client";
import { GameSurface } from "../game";
import { qd } from "../../lib/quickdraw";

/** Discord's proxy rewrites everything through this path prefix. */
const PROXY_SOCKET_PATH = "/.proxy/api/socket.io";
const PROXY_AUTH_URL = "/.proxy/api/auth/discord/activity";

type ActivityPhase =
  | { phase: "sdk" }
  | { phase: "authorizing" }
  | { phase: "ready"; token: string }
  | { phase: "error" };

/**
 * Discord Activity entry: Embedded App SDK handshake → authorization code →
 * server-side exchange (/.proxy/api/auth/discord/activity) → session JWT →
 * the SAME game components as /game, wired through Discord's proxy.
 *
 * Token-in-handshake is primary here because third-party cookies don't
 * survive the Activity iframe; the socket provider carries the JWT
 * explicitly.
 */
export function DiscordActivityShell(): React.ReactElement {
  const t = useTranslations("DiscordActivity");
  const [state, setState] = React.useState<ActivityPhase>({ phase: "sdk" });
  // "Try again" counts up, which runs the sign-in again
  const [attempt, setAttempt] = React.useState(0);
  // One SDK for every attempt: Discord says "ready" once, to the first
  const sdkRef = React.useRef<DiscordSDK | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function handshake(): Promise<void> {
      const clientId = process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID;
      if (clientId === undefined || clientId === "") {
        throw new Error("NEXT_PUBLIC_DISCORD_CLIENT_ID is not configured");
      }

      const { DiscordSDK: Sdk } = await import("@discord/embedded-app-sdk");
      sdkRef.current ??= new Sdk(clientId);
      const sdk = sdkRef.current;
      await sdk.ready();
      if (cancelled) return;

      setState({ phase: "authorizing" });
      const { code } = await sdk.commands.authorize({
        client_id: clientId,
        response_type: "code",
        state: "",
        prompt: "none",
        scope: ["identify"],
      });

      const response = await fetch(PROXY_AUTH_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      // The exchange answers { token }, the session's JWT
      const body: unknown = response.ok ? await response.json() : undefined;
      const token =
        typeof body === "object" && body !== null && "token" in body ? body.token : undefined;
      if (typeof token !== "string") {
        throw new Error(`Auth exchange failed (${response.status})`);
      }
      if (!cancelled) setState({ phase: "ready", token });
    }

    handshake().catch((error: unknown) => {
      if (cancelled) return;
      // oxlint-disable-next-line no-console -- the technical reason, for whoever looks into it: the page says it in plain words
      console.error("Discord sign-in failed:", error);
      setState({ phase: "error" });
    });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const tryAgain = (): void => {
    setState({ phase: "sdk" });
    setAttempt((count) => count + 1);
  };

  if (state.phase !== "ready") {
    return (
      <Box
        sx={{
          height: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          bgcolor: "#14171e",
        }}
      >
        {state.phase === "error" ? (
          <>
            <Typography role="alert" color="error" sx={{ maxWidth: 420, textAlign: "center" }}>
              {t("signInFailed")}
            </Typography>
            <Button variant="outlined" onClick={tryAgain}>
              {t("tryAgain")}
            </Button>
          </>
        ) : (
          <>
            <CircularProgress />
            <Typography color="grey.500">
              {state.phase === "sdk" ? t("connectingDiscord") : t("authorizing")}
            </Typography>
          </>
        )}
      </Box>
    );
  }

  // The session JWT rides the handshake as auth.token (socketAuth reads a
  // bearer token first); the socket goes through Discord's proxy path.
  return (
    <QuickdrawProvider
      client={qd}
      url={window.location.origin}
      auth={state.token}
      socketOptions={{ path: PROXY_SOCKET_PATH }}
    >
      <ActivityGame />
    </QuickdrawProvider>
  );
}

function ActivityGame(): React.ReactElement {
  // Discord users are always authenticated (token flow) — no guest flow;
  // the shared GameSurface provides the same dialog/HUD/chat as /game, on
  // the provider's token-authenticated socket.
  return (
    <Box sx={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <GameSurface guestFlow={false} />
    </Box>
  );
}
