"use client";

import * as React from "react";
import { useQuickdraw } from "@fitzzero/quickdraw-core/client";
import { sessionEnded } from "../lib/auth";
import { siteNavigation, type NavItem } from "../lib/navigation";
import type { AccessLevel } from "@project/shared";
import { qd } from "../lib/quickdraw";
/**
 * Access levels that grant visibility to a service.
 * Read or higher means the user can see the service in navigation.
 */
const VISIBLE_ACCESS_LEVELS: AccessLevel[] = ["Read", "Moderate", "Admin"];

/**
 * Check if an access level grants visibility to a service.
 */
function hasVisibleAccess(level: AccessLevel | undefined): boolean {
  return level !== undefined && VISIBLE_ACCESS_LEVELS.includes(level);
}

/**
 * Whether a user's row is a guest's. The `in` check keeps the hook generic:
 * the field exists only where the guest sign-in does (the game's).
 */
function isGuestUser(user: object): boolean {
  return "isGuest" in user && user.isGuest === true;
}

/**
 * Hook to get navigation items filtered by the user's service access.
 *
 * Items with a `serviceName` will only be shown if the user has Read or higher
 * access to that service. Items without a `serviceName` are always shown
 * (e.g., Home).
 *
 * Uses the grants the server's hello (and later `qd:access` pushes) gave the
 * connection, which include the defaults merged from SERVICE_DEFAULT_ACCESS,
 * rather than the raw database value.
 *
 * @returns Object containing filtered navigation, loading state, and service access map
 *
 * @example
 * ```tsx
 * const { navigation, isLoading, serviceAccess } = useFilteredNavigation();
 *
 * // navigation only contains items the user has access to
 * navigation.map(item => <NavItem key={item.id} item={item} />)
 * ```
 */
export function useFilteredNavigation(): {
  /** Filtered navigation items based on user's service access */
  navigation: NavItem[];
  /**
   * Whether the server's hello (who the user is) has not arrived yet; false
   * once the server ended the session (the signed-out items show then)
   */
  isLoading: boolean;
  /** Service access map (includes merged defaults from server) */
  serviceAccess: Record<string, AccessLevel> | null;
  /** Check if user has access to a specific service */
  hasServiceAccess: (serviceName: string) => boolean;
} {
  // The connection's grants: these include SERVICE_DEFAULT_ACCESS, merged by the server
  const { userId, isKnown, status, refusal, serviceAccess: grants } = useQuickdraw();

  // Guest sessions hide `hideForGuests` items
  const { data: ownUser } = qd.userService.useEntity(userId);
  const isGuestSession = ownUser !== undefined && isGuestUser(ownUser);

  // No grants at all reads as null, as an empty map would hide every item
  const serviceAccess = React.useMemo<Record<string, AccessLevel> | null>(() => {
    if (!grants || Object.keys(grants).length === 0) return null;
    return { ...grants };
  }, [grants]);

  // Helper to check if user has access to a service
  const hasServiceAccess = React.useCallback(
    (serviceName: string): boolean => {
      if (!serviceAccess) return false;
      return hasVisibleAccess(serviceAccess[serviceName]);
    },
    [serviceAccess],
  );

  // Filter navigation based on service access
  const navigation = React.useMemo<NavItem[]>(() => {
    const items = siteNavigation.filter((item) => !(isGuestSession && item.hideForGuests === true));

    // If not logged in (the server ending the session included), only show
    // items that don't require auth
    if (userId === null || userId === "") {
      return items.filter((item) => item.requireAuth !== true);
    }

    // Until the hello arrives, show ALL items to prevent flash
    if (!isKnown) {
      return items;
    }

    // If no service access (empty defaults), show only items without service restriction
    if (!serviceAccess) {
      return items.filter((item) => item.serviceName === undefined || item.serviceName === "");
    }

    // Filter based on service access
    return items.filter((item) => {
      // Items without serviceName are always shown (e.g., Home)
      if (item.serviceName === undefined || item.serviceName === "") return true;

      // Check if user has Read or higher access to the service
      return hasVisibleAccess(serviceAccess[item.serviceName]);
    });
  }, [userId, isKnown, serviceAccess, isGuestSession]);

  return {
    navigation,
    isLoading: !isKnown && !sessionEnded({ isKnown, status, refusal }),
    serviceAccess,
    hasServiceAccess,
  };
}
