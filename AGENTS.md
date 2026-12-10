# AGENTS.md

Wskazówki dla agentów, którzy pracują w tym repozytorium.

## Co to jest

Kolorowanka pixel art po numerach działająca w przeglądarce. Statyczne pliki
HTML/CSS/JS w `public/`. Bez frameworka, bez builda, bez zależności z npm.

## Zasady

- Pisz czysty JavaScript w stylu, który już jest w plikach: IIFE, `var`, funkcje
  nazwane, polskie teksty dla użytkownika, angielskie nazwy w kodzie.
- Nie dodawaj frameworka, bundlera ani paczek. Jeśli czegoś brakuje, zrób to ręcznie.
- Nie dodawaj backendu. Gra trzyma dane w `localStorage`.
- Edytuj istniejące pliki, zamiast tworzyć nowe. Nowy plik tylko wtedy, gdy naprawdę
  trzeba.
- Trzymaj się trzech plików logiki: `app.js` (gra), `levels.js` (obrazki wbudowane),
  `photo.js` (zdjęcia).
- Nie zmieniaj postępu użytkownika w `localStorage` podczas testów. Testuj na nowym
  kluczu albo czyść dane po sobie.

## Mapa plików

- `public/index.html` — struktura ekranu: topbar, canvas, pasek postępu, paleta, modale
  (obrazki, import zdjęcia, wygrana). Numery opcji kolorów i rozmiaru pola są tutaj.
- `public/styles.css` — cały wygląd, zmienne w `:root`, style przycisków i modali.
- `public/app.js` — stan gry, kamera (`cam`, `fitScale`, `zoomAt`, `clampCam`), rysowanie
  planszy, dotyk (`pointerdown` / `pointermove` / `releasePointer`), minimapa, zapis,
  import zdjęć, przycisk ✋ / ✏️.
- `public/levels.js` — generator obrazków: `Pic` (rysowanie w supersamplingu), `reduce`,
  `quantize`, definicje obrazków i ich palety.
- `public/photo.js` — `window.PixelPhoto.toLevel(file, {size, colors, name, id})`:
  dekodowanie, przycięcie do kwadratu, paleta median cut, dithering.
- `public/pwa.js` — rejestracja `sw.js` i obsługa przycisku „Zainstaluj na pulpicie”.
- `public/sw.js` — cache aplikacji (`CACHE`). Po zmianie plików gry podnieś numer
  w `CACHE`, inaczej użytkownicy dostaną starą wersję z pamięci.
- `public/manifest.webmanifest` — nazwa, ikony, `display: standalone`.
- `public/icons/` — ikony 192, 512, maskowalna 512 i Apple 180 (PNG).
- `worker.js` + `site.json` — publikacja statycznej strony.

## Ważne szczegóły

- Klucze `localStorage`: `pikselowe-kolorowanki.v1` (postęp i `_ui` z polami `mm`,
  `mmc`, `pc`, `ps`, `pm`) oraz `pikselowe-kolorowanki.photos.v1` (zdjęcia).
  `_ui.pc` to liczba kolorów zdjęcia, `_ui.ps` rozmiar pola, `_ui.pm` tryb palca
  (1 = przesuwanie, 0 = malowanie).
- Dozwolone wartości wyboru trudności są w `PHOTO_COLORS_ALLOWED` i
  `PHOTO_SIZES_ALLOWED`. Nowa opcja musi być dodana i w `index.html`, i w tych listach.
- Numery pól rysują się tylko, gdy pole ma co najmniej 13 px (`if (s >= 13)`).
  Startowe przybliżenie dobiera `startScale` w `loadLevel`, żeby cyfry były czytelne.
- Kamera: `cam.autoFit` włącza dopasowanie do okna przy zmianie rozmiaru. Ręczne
  przybliżenie wyłącza `autoFit`.
- Grafika jest rysowana na canvasie z `devicePixelRatio`, więc nie zmieniaj
  `ctx.setTransform` bez sprawdzenia ostrości.
- Obrazy zdjęć są trzymane jako dane w pamięci sesji; po odświeżeniu wracają tylko te
  zapisane w `localStorage`.
- W podglądzie w przeglądarce zakładka bywa wstrzymana — wtedy `requestAnimationFrame`
  nie odświeża canvasa. Testuj zdarzenia przez `PointerEvent` i rób zrzut ekranu.

## Sprawdzanie zmian

1. `node --check public/app.js && node --check public/levels.js && node --check public/photo.js && node --check public/pwa.js && node --check public/sw.js`
2. `cd public && python3 -m http.server 5200 --bind 127.0.0.1`, potem otwórz
   <http://127.0.0.1:5200>. Nowy parametr `?v=` omija cache.
3. Sprawdź duży obrazek (128×128) i import zdjęcia: liczba kolorów, czytelność numerów,
   przesuwanie jednym palcem.

## Publikacja

Publikacja idzie przez narzędzie hostingu, które wysyła katalog `public/` według
`site.json`. Po zmianie sprawdź adres produkcyjny i to, że stara wersja nie jest
serwowana z cache (dodaj `?v=` do adresu pliku).
