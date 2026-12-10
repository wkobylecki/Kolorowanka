/* Pikselowe kolorowanki — zdjęcie na obrazek pikselowy.
   Zdjęcie liczymy w większej rozdzielczości (kilka próbek na pole), uśredniamy
   próbki do pól w świetle liniowym, redukujemy do palety (median cut) i
   rozrzucamy ditheringiem Bayera — obrazek jest trudny, ale ma więcej szczegółów. */
(function () {
  'use strict';

  var PAPER = [247, 243, 234];
  var SS = 6; /* próbki na jedno pole */

  var BAYER = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
  ];

  function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

  /* jasność liniowa — uśrednianie w tym miejscu nie przyciemnia obrazka */
  var LIN = new Float32Array(256);
  for (var li = 0; li < 256; li++) LIN[li] = Math.pow(li / 255, 2.2);

  function toSrgb(v) {
    return Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2) * 255;
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('decode'));
      };
      img.src = url;
    });
  }

  /* --------------------------------------------------- paleta (median cut) */

  function stats(list) {
    var rmin = 255, rmax = 0, gmin = 255, gmax = 0, bmin = 255, bmax = 0;
    var sr = 0, sg = 0, sb = 0;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p[0] < rmin) rmin = p[0];
      if (p[0] > rmax) rmax = p[0];
      if (p[1] < gmin) gmin = p[1];
      if (p[1] > gmax) gmax = p[1];
      if (p[2] < bmin) bmin = p[2];
      if (p[2] > bmax) bmax = p[2];
      sr += p[0]; sg += p[1]; sb += p[2];
    }
    var len = Math.max(1, list.length);
    return {
      rr: rmax - rmin, gr: gmax - gmin, br: bmax - bmin,
      r: Math.round(sr / len), g: Math.round(sg / len), b: Math.round(sb / len)
    };
  }

  function medianCut(samples, wanted) {
    var boxes = [{ list: samples }];
    while (boxes.length < wanted) {
      var pick = -1, pickScore = 0, pickStats = null;
      for (var i = 0; i < boxes.length; i++) {
        var b = boxes[i];
        if (b.list.length < 2) continue;
        var st = stats(b.list);
        var spread = Math.max(st.rr, st.gr, st.br);
        if (spread < 3) continue;
        var score = spread * Math.sqrt(b.list.length);
        if (score > pickScore) { pickScore = score; pick = i; pickStats = st; }
      }
      if (pick < 0) break;
      var box = boxes[pick];
      var axis = pickStats.rr >= pickStats.gr && pickStats.rr >= pickStats.br ? 0
        : (pickStats.gr >= pickStats.br ? 1 : 2);
      var sorted = box.list.slice().sort(function (a, b2) { return a[axis] - b2[axis]; });
      var mid = sorted.length >> 1;
      boxes.splice(pick, 1, { list: sorted.slice(0, mid) }, { list: sorted.slice(mid) });
    }
    var pal = [];
    for (var j = 0; j < boxes.length; j++) {
      var av = stats(boxes[j].list);
      pal.push([av.r, av.g, av.b]);
    }
    return pal;
  }

  /* usuwa kolory praktycznie takie same — dwa takie same numery mylą gracza */
  function dedupe(pal, minDist) {
    var out = [];
    for (var i = 0; i < pal.length; i++) {
      var dup = false;
      for (var j = 0; j < out.length; j++) {
        var dr = pal[i][0] - out[j][0];
        var dg = pal[i][1] - out[j][1];
        var db = pal[i][2] - out[j][2];
        if (dr * dr + dg * dg + db * db < minDist * minDist) { dup = true; break; }
      }
      if (!dup) out.push(pal[i]);
    }
    return out;
  }

  /* --------------------------------------------------- przypisanie kolorów */

  /* rgb: średnie kolory pól (3 liczby na pole), dither: siła rozrzucenia */
  function quantizeCells(rgb, n, pal, dither) {
    var cells = new Uint8Array(n * n);
    var counts = new Int32Array(pal.length);
    var k, x, y;
    for (y = 0; y < n; y++) {
      for (x = 0; x < n; x++) {
        var i = y * n + x;
        var shift = ((BAYER[y & 3][x & 3] / 16) - 0.5) * dither;
        var r = clamp255(rgb[i * 3] + shift);
        var g = clamp255(rgb[i * 3 + 1] + shift);
        var b = clamp255(rgb[i * 3 + 2] + shift);
        var best = 0, bestD = Infinity;
        for (k = 0; k < pal.length; k++) {
          var dr = (r - pal[k][0]) * 0.94;
          var dg = (g - pal[k][1]) * 1.1;
          var db = (b - pal[k][2]) * 0.88;
          var d = dr * dr + dg * dg + db * db;
          if (d < bestD) { bestD = d; best = k; }
        }
        cells[i] = best;
        counts[best]++;
      }
    }
    var order = [];
    for (k = 0; k < pal.length; k++) if (counts[k] > 0) order.push(k);
    order.sort(function (u, v) { return counts[v] - counts[u]; });
    var remap = new Int32Array(pal.length);
    var outPal = [];
    for (k = 0; k < order.length; k++) {
      remap[order[k]] = k;
      outPal.push(pal[order[k]]);
    }
    var outCells = new Uint8Array(n * n);
    for (k = 0; k < outCells.length; k++) outCells[k] = remap[cells[k]];
    return { palette: outPal, cells: outCells };
  }

  /* --------------------------------------------------- główna funkcja */

  function toLevel(file, opts) {
    opts = opts || {};
    var n = opts.size || 96;
    var wanted = opts.colors || 32;
    return loadImage(file).then(function (o) {
      var img = o.img;
      var sw = img.naturalWidth || img.width;
      var sh = img.naturalHeight || img.height;
      if (!sw || !sh) throw new Error('empty');

      var S = n * SS;
      var canvas = document.createElement('canvas');
      canvas.width = S;
      canvas.height = S;
      var g = canvas.getContext('2d');
      g.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
      g.fillStyle = '#f7f3ea';
      g.fillRect(0, 0, S, S);

      var side = Math.min(sw, sh);
      g.drawImage(img, (sw - side) / 2, (sh - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(o.url);

      var data = g.getImageData(0, 0, S, S).data;

      /* paleta z próbek z całego zdjęcia */
      var step = Math.max(1, Math.round(Math.sqrt((S * S) / 60000)));
      var samples = [];
      for (var py = (step >> 1); py < S; py += step) {
        for (var px = (step >> 1); px < S; px += step) {
          var q = (py * S + px) * 4;
          if (data[q + 3] < 8) continue;
          var al = data[q + 3] / 255;
          samples.push([
            data[q] * al + PAPER[0] * (1 - al),
            data[q + 1] * al + PAPER[1] * (1 - al),
            data[q + 2] * al + PAPER[2] * (1 - al)
          ]);
        }
      }
      if (samples.length < 16) throw new Error('empty');

      var pal = dedupe(medianCut(samples, wanted), 12);

      /* kolor pola = średnia z próbek w świetle liniowym */
      var rgb = new Float32Array(n * n * 3);
      var cx, cy, yy, xx, o2, a2, sr, sg, sb, cnt, cell;
      for (cy = 0; cy < n; cy++) {
        for (cx = 0; cx < n; cx++) {
          sr = 0; sg = 0; sb = 0; cnt = 0;
          for (yy = cy * SS; yy < (cy + 1) * SS; yy++) {
            for (xx = cx * SS; xx < (cx + 1) * SS; xx++) {
              o2 = (yy * S + xx) * 4;
              a2 = data[o2 + 3] / 255;
              if (a2 < 0.004) {
                sr += LIN[PAPER[0]]; sg += LIN[PAPER[1]]; sb += LIN[PAPER[2]];
              } else {
                sr += LIN[Math.round(data[o2] * a2 + PAPER[0] * (1 - a2))];
                sg += LIN[Math.round(data[o2 + 1] * a2 + PAPER[1] * (1 - a2))];
                sb += LIN[Math.round(data[o2 + 2] * a2 + PAPER[2] * (1 - a2))];
              }
              cnt++;
            }
          }
          cnt = cnt || 1;
          cell = (cy * n + cx) * 3;
          rgb[cell] = toSrgb(sr / cnt);
          rgb[cell + 1] = toSrgb(sg / cnt);
          rgb[cell + 2] = toSrgb(sb / cnt);
        }
      }

      var res = quantizeCells(rgb, n, pal, opts.dither === undefined ? 30 : opts.dither);

      return {
        id: opts.id,
        name: opts.name,
        size: n,
        palette: res.palette,
        cells: res.cells,
        custom: true
      };
    });
  }

  window.PixelPhoto = { toLevel: toLevel };
})();
