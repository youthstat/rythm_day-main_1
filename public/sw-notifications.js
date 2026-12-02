self.addEventListener('notificationclick', function (event) {
  var notification = event.notification;
  var data = (notification && notification.data) || {};
  var wordId = data.wordId ? Number(data.wordId) : 0;
  var action = event.action || 'open';

  notification.close();

  var queryParts = [];
  if (wordId) {
    queryParts.push('repeatWordId=' + encodeURIComponent(String(wordId)));
  }
  if (action && action !== 'open') {
    queryParts.push('repeatAction=' + encodeURIComponent(String(action)));
  }
  var targetUrl = queryParts.length > 0 ? './?' + queryParts.join('&') : './';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        if (clientList.length > 0) {
          var client = clientList[0];
          if (action === 'got_it' || action === 'next_word') {
            client.postMessage({
              type: 'REPEAT_WORD_ACTION',
              action: action,
              wordId: wordId,
            });
            return;
          }
          if ('focus' in client) {
            client.focus();
          }
          if (wordId) {
            client.postMessage({ type: 'OPEN_REPEAT_WORD', wordId: wordId });
          }
          return;
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});

self.addEventListener('message', function (event) {
  var msg = event.data;
  if (!msg || msg.type !== 'SHOW_PINNED_WORD') return;
  var payload = msg.payload || {};
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Word to Repeat', {
      body: payload.body || '',
      icon: './pwa-192x192.png',
      badge: './pwa-192x192.png',
      tag: 'rytm-word-reminder',
      renotify: true,
      requireInteraction: Boolean(payload.stickyPinnedMode),
      data: { wordId: payload.wordId || 0 },
      actions: [
        { action: 'got_it', title: '✓ Знаю' },
        { action: 'next_word', title: '↻ Інше' },
        { action: 'open', title: 'Відкрити' },
      ],
    })
  );
});
