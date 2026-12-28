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
import { signOutEverywhere, useQuickdraw } from "@fitzzero/quickdraw-core/client";
import { useToast } from "../../providers";
import { usePushNotifications } from "../../hooks";
import { useErrorText } from "../../hooks/useErrorText";
import { ConfirmDialog, LoadFailed } from "../../components/feedback";
import { PushError } from "../../lib/push";
import { qd } from "../../lib/quickdraw";
import { reloadPage } from "../../lib/reload";
import { AUTH_ROUTES } from "../../lib/auth";

/** The line below the notifications' switch: what it does, or why it can't. */
function notificationsLine(
  support: ReturnType<typeof usePushNotifications>["support"],
  permission: NotificationPermission,
):
  | "notificationsUnsupported"
  | "notificationsNotSetUp"
  | "notificationsBlocked"
  | "notificationsDesc" {
  if (support === "no_browser_support") return "notificationsUnsupported";
  if (support === "not_set_up") return "notificationsNotSetUp";
  return permission === "denied" ? "notificationsBlocked" : "notificationsDesc";
}

export default function AccountPage(): React.ReactElement {
  const t = useTranslations("AccountPage");
  const tCommon = useTranslations("Common");
  const tAuth = useTranslations("Auth");
  const errorText = useErrorText();
  const { userId } = useQuickdraw();
  const { data: user, error: loadError, isRemoved } = qd.userService.useEntity(userId);
  const { showToast } = useToast();

  const push = usePushNotifications();
  const sendTestPush = qd.pushService.sendTestPush.useMutation({
    onSuccess: (data) => {
      showToast(t(data.sent > 0 ? "testNotificationSent" : "testNotificationNone"), "info");
    },
    onError: (failure) => {
      showToast(t("testNotificationFailed", { reason: errorText(failure) }), "error");
    },
  });

  const switchNotifications = async (): Promise<void> => {
    const wasOn = push.isSubscribed;
    try {
      await (wasOn ? push.unsubscribe() : push.subscribe());
    } catch (failure) {
      const reason =
        failure instanceof PushError
          ? t(failure.reason === "not_allowed" ? "pushNotAllowed" : "pushBrowserFailed")
          : errorText(failure);
      showToast(t(wasOn ? "notificationsOffFailed" : "notificationsOnFailed", { reason }), "error");
    }
  };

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
        <LoadFailed title={t("loadFailed")} error={loadError} onRetry={reloadPage} />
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
              secondary={t(notificationsLine(push.support, push.permission))}
            />
            <Switch
              checked={push.isSubscribed}
              disabled={push.support !== "supported" || push.permission === "denied" || push.isBusy}
              onChange={() => void switchNotifications()}
              slotProps={{ input: { "aria-label": t("notifications") } }}
            />
          </ListItem>
          {push.isSubscribed && (
            <ListItem>
              <ListItemText inset primary={t("testNotification")} />
              <Button
                variant="outlined"
                size="small"
                disabled={sendTestPush.isPending}
                onClick={() => {
                  sendTestPush.mutate({});
                }}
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
