self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var wordId = event.notification && event.notification.data && event.notification.data.wordId;
  var targetUrl = wordId ? './?repeatWordId=' + encodeURIComponent(String(wordId)) : './';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        for (var i = 0; i < clientList.length; i++) {
          var client = clientList[i];
          if ('focus' in client) {
            client.focus();
            if (wordId) {
              client.postMessage({ type: 'OPEN_REPEAT_WORD', wordId: Number(wordId) });
            }
            return;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});
