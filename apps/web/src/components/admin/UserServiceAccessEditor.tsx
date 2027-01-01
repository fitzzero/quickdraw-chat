"use client";

import * as React from "react";
import {
  Box,
  Typography,
  Select,
  MenuItem,
  Button,
  Divider,
  CircularProgress,
  Alert,
} from "@mui/material";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import { useTranslations } from "next-intl";
import { useAdminServices } from "@fitzzero/quickdraw-core/client";
import { isAccessLevel, type AccessLevel } from "@project/shared";
import { useErrorText } from "../../hooks/useErrorText";
import { qd } from "../../lib/quickdraw";
import { LoadFailed } from "../feedback";

interface UserServiceAccessEditorProps {
  userId: string;
}

/** A change to one service's grant: a level, or `null` to take the grant away. */
type GrantChange = AccessLevel | null;

/** The changed grants by service name; a service that is not here is unchanged. */
type GrantChanges = Readonly<Record<string, GrantChange>>;

/** The levels a service can be given here ("Public" says nothing as a service-wide grant). */
const LEVELS = [
  ["Read", "levelRead"],
  ["Moderate", "levelModerate"],
  ["Admin", "levelAdmin"],
] as const;

/** A menu's value for no grant. */
const NONE = "";

/** A stored grant as text, whatever was written past the app: none is "". */
function storedText(level: unknown): string {
  if (level === null || level === undefined) return NONE;
  return typeof level === "string" ? level : JSON.stringify(level);
}

/** `changes` without the named services. */
function without(changes: GrantChanges, names: ReadonlySet<string>): GrantChanges {
  return Object.fromEntries(Object.entries(changes).filter(([name]) => !names.has(name)));
}

/** One line of the editor: the service's name, then what can be done with its grant. */
function AccessRow({
  label,
  labelId,
  children,
}: {
  label: string;
  labelId?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <Typography
        id={labelId}
        variant="body2"
        sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}
      >
        {label}
      </Typography>
      {children}
    </Box>
  );
}

/**
 * Component for editing a user's service-wide grants: a menu of levels for
 * each service whose admin screen this administrator has, and the user's
 * other grants (of a removed service, or one without a menu here) with a
 * button that removes them. A stored value that is no level is shown as it is.
 *
 * The grants come from the user's live row (an administrator reads it at
 * Admin). The form holds only what the administrator changed, and a save
 * sends only that, through the admin kit's `adminSetGrants` (for callers
 * whose own userService grant is Admin): a grant changed elsewhere meanwhile
 * stays. The live row shows the saved grants once the write lands, and the
 * user's open sockets get them from the server (`qd:access`).
 */
export function UserServiceAccessEditor({
  userId,
}: UserServiceAccessEditorProps): React.ReactElement {
  // Keyed: another user's grants start without the changes made for this one
  return <GrantsEditor key={userId} userId={userId} />;
}

/** The editor of one user, which holds the changes until they are saved. */
function GrantsEditor({ userId }: UserServiceAccessEditorProps): React.ReactElement {
  const t = useTranslations("Admin");
  const errorText = useErrorText();
  const baseId = React.useId();
  const { services: adminServices, isLoading: servicesLoading } = useAdminServices(qd);
  const row = qd.userService.useEntity(userId);
  const { data: user, error, isRemoved } = row;
  const setGrants = qd.userService.admin.adminSetGrants.useMutation();
  const isSaving = setGrants.isPending;

  // The admin's own changes (a form draft), never a copy of the saved grants:
  // those stay the live row's, so a change made elsewhere shows here once the
  // row has it
  const [changes, setChanges] = React.useState<GrantChanges>({});
  const saved = user?.serviceAccess;
  const shownNames = new Set(adminServices.map((s) => s.serviceName));
  // What the user holds, or was given here, that has no menu: a removed
  // service, one that is not (or no longer) this administrator's, or one whose
  // admin screen did not load
  const unshown = Object.keys({ ...saved, ...changes }).filter(
    (name) =>
      !shownNames.has(name) &&
      [saved?.[name], changes[name]].some((level) => storedText(level) !== NONE),
  );
  const hasChanges = Object.keys(changes).length > 0;

  /** What a menu shows: the change, or the saved grant. */
  const levelOf = (serviceName: string): string =>
    storedText(serviceName in changes ? changes[serviceName] : saved?.[serviceName]);

  // A grant put back to the saved one is no change
  const change = (serviceName: string, next: string): void => {
    const isSaved = next === storedText(saved?.[serviceName]);
    setChanges((prev) => {
      const rest = without(prev, new Set([serviceName]));
      return isSaved ? rest : { ...rest, [serviceName]: isAccessLevel(next) ? next : null };
    });
  };

  // Grant or revoke every service with a menu; the user's other grants, and
  // what was chosen for them, stay
  const changeAll = (next: GrantChange): void => {
    const changed = adminServices
      .map((s) => s.serviceName)
      .filter((name) => storedText(saved?.[name]) !== storedText(next));
    setChanges((prev) => ({
      ...without(prev, shownNames),
      ...Object.fromEntries(changed.map((name) => [name, next])),
    }));
  };

  const handleSave = (): void => {
    setGrants.mutate(
      { id: userId, changes },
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
    setGrants.reset();
  };

  // No row will come: a spinner would wait forever
  if (user === undefined && (error !== null || isRemoved)) {
    return <LoadFailed title={t("accessLoadFailed")} error={error} onRetry={() => row.refresh()} />;
  }

  // Without the saved grants (a row read below Admin leaves them out) the
  // menus would say "None" for a service the user may well have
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

      {setGrants.error !== null && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(setGrants.error)}
        </Alert>
      )}

      {/* The services whose admin screens this administrator has */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        {adminServices.map(({ key, serviceName, displayName }) => {
          const labelId = `${baseId}-${serviceName}`;
          const stored = storedText(saved?.[serviceName]);
          return (
            <AccessRow key={key} label={displayName} labelId={labelId}>
              <Select
                size="small"
                displayEmpty
                labelId={labelId}
                value={levelOf(serviceName)}
                onChange={(e): void => {
                  change(serviceName, e.target.value);
                }}
                disabled={isSaving}
                sx={{ width: 140, flexShrink: 0 }}
              >
                <MenuItem value={NONE}>{t("levelNone")}</MenuItem>
                {LEVELS.map(([level, name]) => (
                  <MenuItem key={level} value={level}>
                    {t(name)}
                  </MenuItem>
                ))}
                {/* "Public", or no level at all: shown as it is stored */}
                {stored !== NONE && !LEVELS.some(([level]) => level === stored) && (
                  <MenuItem value={stored}>{stored}</MenuItem>
                )}
              </Select>
            </AccessRow>
          );
        })}
      </Box>

      {/* The grants without a menu: "Revoke All" leaves them */}
      {unshown.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography id={`${baseId}-other`} variant="body2" sx={{ fontWeight: 600 }}>
            {t("otherAccess")}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {t("otherAccessHint")}
          </Typography>
          <Box
            component="ul"
            aria-labelledby={`${baseId}-other`}
            sx={{ m: 0, p: 0, listStyle: "none" }}
          >
            {unshown.map((name) => {
              // a removal alone: a level chosen before the menu went is shown as it is
              const isStaged = changes[name] === null;
              const stored = storedText(saved?.[name]);
              return (
                <li key={name}>
                  <AccessRow label={name}>
                    <Typography
                      variant="body2"
                      component={isStaged ? "del" : "span"}
                      color={isStaged ? "text.disabled" : "text.primary"}
                      sx={{ overflowWrap: "anywhere" }}
                    >
                      {isStaged ? stored : levelOf(name)}
                    </Typography>
                    <Button
                      size="small"
                      color={isStaged ? "primary" : "error"}
                      aria-label={t(isStaged ? "undoRemoveAccessFor" : "removeAccessFor", {
                        service: name,
                      })}
                      onClick={(): void => {
                        change(name, isStaged ? stored : NONE);
                      }}
                      disabled={isSaving}
                    >
                      {t(isStaged ? "undoRemoveAccess" : "removeAccess")}
                    </Button>
                  </AccessRow>
                </li>
              );
            })}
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
