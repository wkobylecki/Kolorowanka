/* Instalacja aplikacji: przycisk na Androidzie/komputerze, podpowiedź na iPhone/iPadzie. */
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  var btn = document.getElementById('btn-install');
  var note = document.getElementById('install-note');
  if (!btn || !note) return;

  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var standalone = window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    navigator.standalone === true;

  if (standalone) {
    btn.hidden = true;
    note.hidden = true;
    return;
  }

  if (isIOS) {
    note.textContent = 'Na iPhone i iPadzie: stuknij Udostępnij (kwadrat ze strzałką), a potem „Dodaj do ekranu początkowego”.';
    note.hidden = false;
    return;
  }

  var deferred = null;

  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    deferred = event;
    btn.hidden = false;
  });

  window.addEventListener('appinstalled', function () {
    deferred = null;
    btn.hidden = true;
    note.hidden = true;
  });

  btn.addEventListener('click', function () {
    if (!deferred) {
      note.textContent = 'W przeglądarce: menu ⋮ → „Zainstaluj aplikację” albo „Dodaj do ekranu głównego”.';
      note.hidden = false;
      return;
    }
    var prompt = deferred;
    deferred = null;
    prompt.prompt();
    prompt.userChoice.then(function () {
      btn.hidden = true;
    });
  });
})();
