'use strict';
self.addEventListener('notificationclick', event => {
  const data = event.notification?.data || {};
  event.notification?.close();
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) {
      await client.focus();
      client.postMessage({
        type: 'OPEN_NAZDIK_CHAT',
        chatId: data.chatId || '',
        otherId: data.otherId || '',
        name: data.name || 'گفت‌وگو'
      });
      return;
    }
    await self.clients.openWindow('./');
  })());
});
