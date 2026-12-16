// A mensagem web contém apenas dados. Este é o único ponto de exibição,
// tanto com a loja aberta quanto em segundo plano.
self.addEventListener("push", (event) => {
  let data;
  try {
    data = event.data?.json()?.data;
  } catch {
    return;
  }
  if (!data || typeof data.slug !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(data.slug)) return;
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body,
    icon: "/Favicon.png",
    tag: data.id,
    data: { slug: data.slug },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const slug = event.notification.data?.slug;
  if (typeof slug !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return;
  const url = new URL("/produtos/" + slug, self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true })
    .then((tabs) => tabs.find((tab) => tab.url === url)?.focus() || self.clients.openWindow(url)));
});
