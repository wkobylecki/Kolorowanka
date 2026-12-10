# Pikselowe kolorowanki

Kolorowanka pixel art po numerach, która działa w przeglądarce. Wybierasz kolor,
potem dotykasz pól z tym numerem. Obrazek wypełnia się kolorami, aż powstanie gotowy
obrazek.

Gra działa na telefonie, iPadzie i komputerze. Nie ma backendu — cały kod to statyczne
pliki HTML, CSS i JavaScript, a postęp i zdjęcia są zapisane w przeglądarce.

Publiczna wersja: <https://pikselowe-kolorowanki-0ruye4.freebuff.site>

## Co potrafi

- **8 wbudowanych obrazków** — od 56×56 do 128×128 pól, od 10 do 26 kolorów.
- **Własne zdjęcia** — dodaj zdjęcie z galerii, a gra zamieni je na obrazek pikselowy.
  Wybierasz liczbę kolorów (16/24/32/40) i rozmiar pola (64/80/96/128). Ostatni wybór
  jest zapamiętywany.
- **Biblioteka zdjęć** — do 40 własnych obrazków, z usuwaniem.
- **Podgląd całości** (minimapa) — pokazuje, gdzie jesteś i ile jeszcze zostało.
  Można ją przeciągnąć w inny róg albo schować.
- **Cofanie, podpowiedź, czyszczenie obrazka** i pasek postępu z czasem.
- **Zapis postępu** — po zamknięciu strony gra wraca do tego samego miejsca.
- **Link do obrazka** — `?o=<id>` otwiera wybrany obrazek, np. `?o=cat`.
- **Aplikacja na pulpit** — gra jest PWA, więc można ją zainstalować i uruchamiać
  bez przeglądarki. Działa też bez internetu po pierwszym otwarciu.

## Sterowanie

| Urządzenie | Ruch | Efekt |
| --- | --- | --- |
| Telefon / iPad | jeden palec (przesunięcie) | przesuwa obrazek |
| Telefon / iPad | jedno dotknięcie | maluje jedno pole |
| Telefon / iPad | dwa palce | przybliża i oddala |
| Telefon / iPad | przycisk ✋ / ✏️ | wybiera, czy jeden palec przesuwa, czy maluje |
| Komputer | przeciągnięcie lewym klawiszem | maluje pola |
| Komputer | kółko myszy, `+` / `−` | przybliża i oddala |
| Komputer | `U`, `H`, strzałki | cofa, podpowiada, przesuwa widok |

Tryb przycisku ✋ / ✏️ i wybór trudności zdjęć są zapamiętywane w przeglądarce.

## Instalacja na pulpicie

- **iPhone / iPad** (Safari): Udostępnij → „Dodaj do ekranu początkowego”.
- **Android** (Chrome): menu ⋮ → „Zainstaluj aplikację” albo „Dodaj do ekranu głównego”.
- **Mac** (Chrome/Edge): ikona instalacji w pasku adresu albo menu → „Zainstaluj”.
  W Safari: Plik → „Dodaj do Docka”.
- **Windows** (Chrome/Edge): ikona instalacji w pasku adresu.

W grze jest też przycisk „Zainstaluj na pulpicie” w oknie wyboru obrazka (pokazuje się,
gdy przeglądarka pozwala na instalację).

## Jak uruchomić lokalnie

Wystarczy dowolny serwer plików statycznych. Na przykład:

```bash
cd public
python3 -m http.server 5200 --bind 127.0.0.1
```

Potem otwórz <http://127.0.0.1:5200>. Gra nie potrzebuje budowania ani instalacji
pakietów.

## Jak działa generator obrazków

- **Wbudowane obrazki** (`public/levels.js`) są rysowane kształtami w 6 próbkach na
  pole, uśredniane w świetle liniowym i redukowane do palety z rozrzuceniem (dithering
  Bayera). Dzięki temu kolory są poprzeplatane i trudniej je znaleźć.
- **Zdjęcia** (`public/photo.js`) są liczone w 6 próbkach na pole. Paleta powstaje
  metodą median cut z próbek z całego zdjęcia, podobne kolory są scalane, a przypisanie
  do pól używa ditheringu.

## Struktura projektu

```
public/            gra (statyczne pliki, to jest publikowana treść)
  index.html       ekran gry i modale
  styles.css       wygląd
  app.js           logika gry, kamera, dotyk, zapis postępu, import zdjęć
  levels.js        generator wbudowanych obrazków
  photo.js         zdjęcie → obrazek pikselowy
  manifest.webmanifest  dane aplikacji (nazwa, ikona, tryb pełnoekranowy)
  sw.js            service worker: gra działa bez internetu
  pwa.js           rejestracja service workera i przycisk instalacji
  icons/           ikony aplikacji (192, 512, maskowalna, Apple 180)
worker.js          prosty worker hostingu (podaje pliki z public/)
site.json          konfiguracja publikacji
```

## Publikacja

Projekt jest publikowany jako statyczna strona. `worker.js` podaje pliki z katalogu
`public/`, a `site.json` opisuje katalog zasobów i obsługę adresów (`spa: true`).

## Zapisane dane

Wszystko jest w `localStorage` przeglądarki:

- `pikselowe-kolorowanki.v1` — postęp obrazków i ustawienia interfejsu,
- `pikselowe-kolorowanki.photos.v1` — własne zdjęcia zamienione na obrazki.

Wyczyszczenie danych strony usuwa postęp i zdjęcia.
