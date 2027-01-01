"use client";

import * as React from "react";
import {
  Box,
  Typography,
  Paper,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Switch,
  Divider,
  Button,
} from "@mui/material";
import NotificationsIcon from "@mui/icons-material/Notifications";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import SecurityIcon from "@mui/icons-material/Security";
import LogoutIcon from "@mui/icons-material/Logout";
import DeleteIcon from "@mui/icons-material/Delete";
import { useTranslations } from "next-intl";
import {
  PushError,
  type PushAttempt,
  type PushReason,
  signOutEverywhere,
  usePush,
  useQuickdraw,
} from "@fitzzero/quickdraw-core/client";
import { useToast } from "../../providers";
import { useErrorText } from "../../hooks/useErrorText";
import { ConfirmDialog, LoadFailed } from "../../components/feedback";
import { qd } from "../../lib/quickdraw";
import { AUTH_ROUTES } from "../../lib/auth";

/** Why there are no notifications, as the keys of sentences. */
const PUSH_REASONS = {
  no_browser_support: "notificationsUnsupported",
  not_set_up: "notificationsNotSetUp",
  blocked: "notificationsBlocked",
  not_allowed: "pushNotAllowed",
  browser_failed: "pushBrowserFailed",
  not_delivered: "testNotificationNone",
} as const satisfies Record<PushReason, string>;
/** What didn't work, around the reason. */
const PUSH_FAILED = {
  on: "notificationsOnFailed",
  off: "notificationsOffFailed",
  test: "testNotificationFailed",
} as const satisfies Record<PushAttempt, string>;

/** An iPhone or iPad shows notifications only for an app on its home screen, and says that this page isn't there. */
const isOffHomeScreen = (): boolean => "standalone" in navigator && navigator.standalone === false;

export default function AccountPage(): React.ReactElement {
  const t = useTranslations("AccountPage");
  const tCommon = useTranslations("Common");
  const tAuth = useTranslations("Auth");
  const errorText = useErrorText();
  const { userId } = useQuickdraw();
  const row = qd.userService.useEntity(userId);
  const { data: user, error: loadError, isRemoved } = row;
  const { showToast } = useToast();

  const whyNoPush = (error: unknown, attempt?: PushAttempt): string => {
    const isHomeless =
      error instanceof PushError && error.reason === "no_browser_support" && isOffHomeScreen();
    const reason = isHomeless
      ? t("notificationsHomeScreen")
      : error instanceof PushError
        ? t(PUSH_REASONS[error.reason])
        : errorText(error);
    return attempt === undefined ? reason : t(PUSH_FAILED[attempt], { reason });
  };
  const push = usePush(qd.pushService, {
    // Non-secret by design: the build has it in the page's code
    key: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    why: whyNoPush,
    onError: (_error, said) => {
      showToast(said, "error");
    },
    onTest: () => {
      showToast(t("testNotificationSent"), "info");
    },
  });
  const { toggle, sendTest } = push;

  const [showSignOutAllDialog, setShowSignOutAllDialog] = React.useState(false);
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  const handleSignOutAllDevices = async (): Promise<void> => {
    setIsSigningOut(true);
    try {
      // Revokes every session of the user; the API ends their open sockets
      await signOutEverywhere(AUTH_ROUTES);
      // Full page navigation so the socket reconnects unauthenticated
      window.location.assign("/auth/login");
    } catch (error) {
      // Refused or unreachable: the sessions may still be live, so stay
      showToast(tAuth("signOutFailed", { reason: errorText(error) }), "error");
    } finally {
      setIsSigningOut(false);
      setShowSignOutAllDialog(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 600, mx: "auto" }}>
      <Typography variant="h4" component="h1" sx={{ fontWeight: 600, mb: 3 }}>
        {t("title")}
      </Typography>

      {/* Account Info: one on screen stays there when a later read fails. The
          rest of the page doesn't need it */}
      {user === undefined && (loadError !== null || isRemoved) ? (
        <LoadFailed title={t("loadFailed")} error={loadError} onRetry={() => row.refresh()} />
      ) : (
        <Paper sx={{ mb: 3 }}>
          <Box sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              {t("accountInfoTitle")}
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 2 }}>
              {t("accountInfoDesc")}
            </Typography>
          </Box>
          <Divider />
          <List disablePadding>
            <ListItem>
              <ListItemText primary={t("email")} secondary={user?.email ?? tCommon("loading")} />
            </ListItem>
            <ListItem>
              <ListItemText
                primary={t("displayName")}
                secondary={user?.name ?? tCommon("notSet")}
              />
            </ListItem>
          </List>
        </Paper>
      )}

      {/* Preferences */}
      <Paper sx={{ mb: 3 }}>
        <Box sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>
            {t("preferencesTitle")}
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            {t("preferencesDesc")}
          </Typography>
        </Box>
        <Divider />
        <List disablePadding>
          <ListItem>
            <ListItemIcon>
              <NotificationsIcon />
            </ListItemIcon>
            <ListItemText
              primary={t("notifications")}
              secondary={push.whyUnavailable ?? t("notificationsDesc")}
            />
            <Switch
              checked={toggle.on}
              disabled={toggle.onToggle === null}
              onChange={(event) => toggle.onToggle?.(event.target.checked)}
              slotProps={{ input: { "aria-label": t("notifications") } }}
            />
          </ListItem>
          {push.isOn && (
            <ListItem>
              <ListItemText inset primary={t("testNotification")} />
              <Button
                variant="outlined"
                size="small"
                disabled={sendTest === null}
                onClick={() => sendTest?.()}
              >
                {t("sendTestNotification")}
              </Button>
            </ListItem>
          )}
          <ListItem>
            <ListItemIcon>
              <DarkModeIcon />
            </ListItemIcon>
            <ListItemText primary={t("darkMode")} secondary={t("darkModeDesc")} />
            <Switch checked disabled slotProps={{ input: { "aria-label": t("darkMode") } }} />
          </ListItem>
        </List>
      </Paper>

      {/* Security */}
      <Paper sx={{ mb: 3 }}>
        <Box sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>
            {t("securityTitle")}
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            {t("securityDesc")}
          </Typography>
        </Box>
        <Divider />
        <List disablePadding>
          <ListItem>
            <ListItemIcon>
              <SecurityIcon />
            </ListItemIcon>
            <ListItemText primary={t("connectedAccounts")} secondary={t("connectedAccountsDesc")} />
            <Button variant="outlined" size="small" disabled>
              {tCommon("manage")}
            </Button>
          </ListItem>
          <ListItem>
            <ListItemIcon>
              <LogoutIcon />
            </ListItemIcon>
            <ListItemText primary={t("signOutAllDevices")} secondary={t("signOutAllDevicesDesc")} />
            <Button
              variant="outlined"
              size="small"
              onClick={() => {
                setShowSignOutAllDialog(true);
              }}
            >
              {t("signOutAllDevices")}
            </Button>
          </ListItem>
        </List>
      </Paper>

      {/* Sign Out All Devices Confirmation Dialog */}
      <ConfirmDialog
        open={showSignOutAllDialog}
        onClose={() => {
          setShowSignOutAllDialog(false);
        }}
        onConfirm={handleSignOutAllDevices}
        title={t("signOutAllDevicesConfirmTitle")}
        message={t("signOutAllDevicesConfirmMessage")}
        confirmLabel={t("signOutAllDevices")}
        destructive
        isLoading={isSigningOut}
      />

      {/* Danger Zone */}
      <Paper sx={{ border: 1, borderColor: "error.main" }}>
        <Box sx={{ p: 3 }}>
          <Typography variant="h6" color="error" gutterBottom>
            {t("dangerZoneTitle")}
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            {t("dangerZoneDesc")}
          </Typography>
        </Box>
        <Divider />
        <List disablePadding>
          <ListItem>
            <ListItemIcon>
              <DeleteIcon color="error" />
            </ListItemIcon>
            <ListItemText primary={t("deleteAccount")} secondary={t("deleteAccountDesc")} />
            <Button variant="outlined" color="error" size="small" disabled>
              {tCommon("delete")}
            </Button>
          </ListItem>
        </List>
      </Paper>
    </Box>
  );
}
