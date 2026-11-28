import { getLang, getT } from "@/i18n/server";
import { LANG_TAG } from "@/i18n/core";
// 웹 푸시 서비스 워커. 사이트 맨 위 주소(/sw.js)에 있어야 사이트 전체를 맡을 수 있다.
const SW = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: __NEW__, body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || __NEW__, { body: d.body || "", tag: d.tag, data: { url: d.url || "/" }, lang: __LANG__ }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url === url.href && "focus" in c) return c.focus();
    return self.clients.openWindow(url.href);
  }));
});
`;
export async function GET() {
  const [t, lang] = await Promise.all([getT("public"), getLang()]);
  const js = SW.replaceAll("__NEW__", JSON.stringify(t("sw.newNotif"))).replaceAll("__LANG__", JSON.stringify(LANG_TAG[lang]));
  return new Response(js, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache", "service-worker-allowed": "/" } });
}
