import { isDevelopmentEnv } from "@fitzzero/quickdraw-core/server/app";

/**
 * This pod's own previews: Conveyor opens a port of the pod at
 * `https://<port>-<CONVEYOR_WORKSPACE_ID><suffix>`. Only this pod's id counts,
 * so no other card's page gets in, and only under NODE_ENV development or test.
 */
export function previewOrigins(env: NodeJS.ProcessEnv): RegExp[] {
  const { CONVEYOR_WORKSPACE_ID: pod = "" } = env;
  if (!isDevelopmentEnv(env) || !/^[a-z0-9]{20,}$/.test(pod)) return [];
  return [new RegExp(`^https://\\d+-${pod}[-.][a-z0-9.-]+$`)];
}
