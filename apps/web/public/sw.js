// quickdraw's service worker, from the API: it shows notifications (docs/pwa.md). The page says where the API is, as it
// registers this file. What the app wants of its own goes below these two lines.
const api = new URL(location.href).searchParams.get("apiUrl") || location.origin;
importScripts(new URL("/api/push/sw.js", api).href);
