"use client";

import * as React from "react";
import {
  Box,
  Typography,
  Switch,
  FormControlLabel,
  Button,
  Divider,
  CircularProgress,
  Alert,
} from "@mui/material";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import { useTranslations } from "next-intl";
import { useAdminServices } from "@fitzzero/quickdraw-core/client";
import { accessLevelSchema, type AccessLevel } from "@project/shared";
import { useErrorText } from "../../hooks/useErrorText";
import { qd } from "../../lib/quickdraw";
import { reloadPage } from "../../lib/reload";
import { LoadFailed } from "../feedback";

interface UserServiceAccessEditorProps {
  userId: string;
}

/** A change to one service's grant: Admin, or `null` to take the grant away, whatever its level. */
type GrantChange = "Admin" | null;

/** The changed grants by service name; a service that is not here is unchanged. */
type GrantChanges = Readonly<Record<string, GrantChange>>;

/**
 * `saved` with `changes` on top: every grant the user has once they are saved.
 * A stored level the app does not know is left out: the server reads it as no
 * grant (`storedGrants` in the API's auth/grants.ts) and refuses a write with it.
 */
function withChanges(
  saved: Readonly<Record<string, AccessLevel>> | null | undefined,
  changes: GrantChanges,
): Record<string, AccessLevel> {
  const kept = Object.entries(saved ?? {}).filter(
    ([name, level]) => !(name in changes) && accessLevelSchema.safeParse(level).success,
  );
  const granted = Object.entries(changes).filter(
    (entry): entry is [string, "Admin"] => entry[1] !== null,
  );
  return Object.fromEntries([...kept, ...granted]);
}

/**
 * Component for editing a user's service-level admin access.
 * Displays toggles for each service with Admin on/off.
 *
 * The grants come from the user's live row (an administrator reads it at
 * Admin) and are written by the admin kit's `adminUpdate`, which writes
 * `serviceAccess` for callers whose own userService grant is Admin (the
 * service passes `grants: true`). The form holds only what the administrator
 * changed, and a save puts that on the live row's grants. A grant no switch
 * shows as on (below Admin, or on a service without a switch here) is listed
 * under the switches. The live row shows the saved grants once the write lands, and the user's open sockets get them
 * from the server (`qd:access`).
 */
export function UserServiceAccessEditor({
  userId,
}: UserServiceAccessEditorProps): React.ReactElement {
  const t = useTranslations("Admin");
  const errorText = useErrorText();
  const unshownLabelId = React.useId();
  const { services: adminServices, isLoading: servicesLoading } = useAdminServices(qd);
  const { data: user, error, isRemoved } = qd.userService.useEntity(userId);
  const setServiceAccess = qd.userService.admin.adminUpdate.useMutation();
  const isSaving = setServiceAccess.isPending;

  // The admin's own changes (a form draft), never a copy of the saved grants:
  // those stay the live row's, so a change made elsewhere shows here once the
  // row has it, and is part of the next save
  const [changes, setChanges] = React.useState<GrantChanges>({});
  const saved = user?.serviceAccess;
  const access = withChanges(saved, changes);
  const displayNames = new Map(adminServices.map((s) => [s.serviceName, s.displayName]));
  // What the user holds, or would hold after a save, that no switch shows as
  // on: a level below Admin, or a service this administrator has no switch
  // for (not theirs, or its admin screen did not load)
  const unshown = Object.entries(access).filter(
    ([name, level]) => level !== "Admin" || !displayNames.has(name),
  );
  const hasChanges = Object.keys(changes).length > 0;

  // Toggle admin access for a service: a switch back at the saved grant is no change
  const handleToggle = (serviceName: string, checked: boolean): void => {
    const isSaved = checked === (saved?.[serviceName] === "Admin");
    setChanges((prev) => {
      const { [serviceName]: _previous, ...rest } = prev;
      return isSaved ? rest : { ...rest, [serviceName]: checked ? "Admin" : null };
    });
  };

  // Grant or revoke every service shown here; the user's other grants stay
  const changeAll = (change: GrantChange): void => {
    setChanges(Object.fromEntries(adminServices.map((s) => [s.serviceName, change])));
  };

  // Save changes: adminUpdate replaces every grant, so the ones the user
  // keeps go along, as the live row has them now
  const handleSave = (): void => {
    setServiceAccess.mutate(
      { id: userId, data: { serviceAccess: access } },
      {
        onSuccess: () => {
          setChanges({});
        },
      },
    );
  };

  // Cancel changes
  const handleCancel = (): void => {
    setChanges({});
    setServiceAccess.reset();
  };

  // No row will come: a spinner would wait forever
  if (user === undefined && (error !== null || isRemoved)) {
    return <LoadFailed title={t("accessLoadFailed")} error={error} onRetry={reloadPage} />;
  }

  // Without the saved grants (a row read below Admin leaves them out) there is
  // nothing to put the changes on: a save would drop every other grant
  if (servicesLoading || saved === undefined) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  return (
    <Box>
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          mb: 2,
        }}
      >
        <AdminPanelSettingsIcon color="warning" />
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
          {t("serviceAccess")}
        </Typography>
      </Box>

      {setServiceAccess.error !== null && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(setServiceAccess.error)}
        </Alert>
      )}

      {/* Service toggles: the services whose admin screens this administrator has */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        {adminServices.map((service) => (
          <FormControlLabel
            key={service.key}
            control={
              <Switch
                checked={access[service.serviceName] === "Admin"}
                onChange={(e): void => {
                  handleToggle(service.serviceName, e.target.checked);
                }}
                size="small"
              />
            }
            label={
              <Typography variant="body2">
                {t("adminAccessFor", { service: service.displayName })}
              </Typography>
            }
          />
        ))}
      </Box>

      {/* The grants no switch shows as on: "Revoke All" can leave some */}
      {unshown.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography id={unshownLabelId} variant="body2" color="text.secondary">
            {t("otherAccess")}
          </Typography>
          <Box component="ul" aria-labelledby={unshownLabelId} sx={{ m: 0, pl: 3 }}>
            {unshown.map(([name, level]) => (
              <Typography key={name} component="li" variant="body2">
                {t("otherAccessEntry", { service: displayNames.get(name) ?? name, level })}
              </Typography>
            ))}
          </Box>
        </Box>
      )}

      <Divider sx={{ my: 2 }} />

      {/* Bulk actions */}
      <Box sx={{ display: "flex", gap: 1, mb: 2 }}>
        <Button
          variant="outlined"
          size="small"
          onClick={(): void => {
            changeAll("Admin");
          }}
          disabled={isSaving}
        >
          {t("grantAllAdmin")}
        </Button>
        <Button
          variant="outlined"
          size="small"
          color="error"
          onClick={(): void => {
            changeAll(null);
          }}
          disabled={isSaving}
        >
          {t("revokeAllAdmin")}
        </Button>
      </Box>

      {/* Save/Cancel */}
      {hasChanges && (
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button variant="contained" size="small" onClick={handleSave} disabled={isSaving}>
            {isSaving ? <CircularProgress size={16} /> : t("saveAccess")}
          </Button>
          <Button variant="outlined" size="small" onClick={handleCancel} disabled={isSaving}>
            {t("cancelChanges")}
          </Button>
        </Box>
      )}
    </Box>
  );
}
