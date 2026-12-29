/**
 * In development, a page opened through a Conveyor preview: its host names a
 * port and the pod, as in `3000-<pod>-preview.example.net`, and the API answers
 * at the same name with its own port. The baked localhost would be the
 * visitor's own machine. It reads no setting, so every web app of this
 * template can use it.
 */
export function previewApiUrl(apiUrl: string, hostname: string): string | undefined {
  const pod = /^\d+-([a-z0-9]{20,}[-.].+)$/.exec(hostname)?.[1];
  return pod === undefined ? undefined : `https://${new URL(apiUrl).port || "4000"}-${pod}`;
}
