/* Pikselowe kolorowanki — generator obrazków.
   Każdy obrazek jest rysowany kształtami, a następnie redukowany do palety
   z rozrzuceniem (dither) — dzięki temu kolory są poprzeplatane i trudniej je znaleźć. */
(function () {
  'use strict';

  var parseHex = function (h) {
    var s = h.replace('#', '');
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  };
  var clampB = function (v) { return v < 0 ? 0 : v > 255 ? 255 : v; };
  var mix = function (a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };

  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var BAYER = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
  ];

  /* Obrazek rysujemy w większej rozdzielczości — k próbek na jedno pole —
     a potem uśredniamy próbki do pól. Dzięki temu krawędzie i gradienty
     są gładsze, a obrazek ma więcej szczegółów. */
  function Pic(n, k) {
    this.n = n;
    this.k = Math.max(1, Math.round(k || 1));
    this.w = this.n * this.k;
    this.px = new Float32Array(this.w * this.w * 3);
  }

  Pic.prototype.idx = function (xi, yi) { return ((yi * this.w) + xi) * 3; };
  Pic.prototype.inside = function (xi, yi) { return xi >= 0 && yi >= 0 && xi < this.w && yi < this.w; };

  /* środek próbki, podany w polach obrazka */
  Pic.prototype.lx = function (xi) { return (xi + 0.5) / this.k; };

  Pic.prototype.setHi = function (xi, yi, c) {
    if (!this.inside(xi, yi)) return;
    var i = this.idx(xi, yi);
    this.px[i] = c[0]; this.px[i + 1] = c[1]; this.px[i + 2] = c[2];
  };

  Pic.prototype.blendHi = function (xi, yi, c, a) {
    if (!this.inside(xi, yi)) return;
    var i = this.idx(xi, yi);
    this.px[i] += (c[0] - this.px[i]) * a;
    this.px[i + 1] += (c[1] - this.px[i + 1]) * a;
    this.px[i + 2] += (c[2] - this.px[i + 2]) * a;
  };

  /* zakres próbek dla prostokąta podanego w polach */
  Pic.prototype.spanX = function (x0, x1) {
    return [Math.max(0, Math.floor(x0 * this.k)), Math.min(this.w - 1, Math.ceil((x1 + 1) * this.k) - 1)];
  };
  Pic.prototype.spanY = function (y0, y1) {
    return [Math.max(0, Math.floor(y0 * this.k)), Math.min(this.w - 1, Math.ceil((y1 + 1) * this.k) - 1)];
  };

  Pic.prototype.set = function (x, y, c) {
    var k = this.k;
    var xi = Math.floor(x * k), yi = Math.floor(y * k);
    for (var dy = 0; dy < k; dy++) for (var dx = 0; dx < k; dx++) this.setHi(xi + dx, yi + dy, c);
  };

  Pic.prototype.blend = function (x, y, c, a) {
    this.blendHi(Math.floor(x * this.k), Math.floor(y * this.k), c, a);
  };

  Pic.prototype.fill = function (c) {
    for (var y = 0; y < this.w; y++) for (var x = 0; x < this.w; x++) this.setHi(x, y, c);
  };

  Pic.prototype.rect = function (x0, y0, x1, y1, c, a) {
    a = a === undefined ? 1 : a;
    var sx = this.spanX(Math.floor(x0), Math.floor(x1));
    var sy = this.spanY(Math.floor(y0), Math.floor(y1));
    for (var y = sy[0]; y <= sy[1]; y++) {
      for (var x = sx[0]; x <= sx[1]; x++) {
        if (a === 1) this.setHi(x, y, c); else this.blendHi(x, y, c, a);
      }
    }
  };

  Pic.prototype.vgrad = function (x0, y0, x1, y1, c0, c1, a) {
    a = a === undefined ? 1 : a;
    var span = Math.max(1, y1 - y0);
    var sx = this.spanX(Math.floor(x0), Math.floor(x1));
    var sy = this.spanY(Math.floor(y0), Math.floor(y1));
    for (var y = sy[0]; y <= sy[1]; y++) {
      var t = Math.max(0, Math.min(1, (this.lx(y) - y0) / span));
      var col = mix(c0, c1, t);
      for (var x = sx[0]; x <= sx[1]; x++) {
        if (a === 1) this.setHi(x, y, col); else this.blendHi(x, y, col, a);
      }
    }
  };

  Pic.prototype.disc = function (cx, cy, r, c, a) {
    a = a === undefined ? 1 : a;
    var r2 = r * r;
    var sx = this.spanX(cx - r, cx + r);
    var sy = this.spanY(cy - r, cy + r);
    for (var y = sy[0]; y <= sy[1]; y++) {
      var dy = this.lx(y) - cy;
      for (var x = sx[0]; x <= sx[1]; x++) {
        var dx = this.lx(x) - cx;
        if (dx * dx + dy * dy <= r2) {
          if (a === 1) this.setHi(x, y, c); else this.blendHi(x, y, c, a);
        }
      }
    }
  };

  Pic.prototype.ellipse = function (cx, cy, rx, ry, c, a) {
    a = a === undefined ? 1 : a;
    var sx = this.spanX(cx - rx, cx + rx);
    var sy = this.spanY(cy - ry, cy + ry);
    for (var y = sy[0]; y <= sy[1]; y++) {
      var dy = (this.lx(y) - cy) / ry;
      for (var x = sx[0]; x <= sx[1]; x++) {
        var dx = (this.lx(x) - cx) / rx;
        if (dx * dx + dy * dy <= 1) {
          if (a === 1) this.setHi(x, y, c); else this.blendHi(x, y, c, a);
        }
      }
    }
  };

  Pic.prototype.ring = function (cx, cy, r0, r1, c, a) {
    a = a === undefined ? 1 : a;
    var sx = this.spanX(cx - r1, cx + r1);
    var sy = this.spanY(cy - r1, cy + r1);
    for (var y = sy[0]; y <= sy[1]; y++) {
      var dy = this.lx(y) - cy;
      for (var x = sx[0]; x <= sx[1]; x++) {
        var dx = this.lx(x) - cx;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d >= r0 && d <= r1) {
          if (a === 1) this.setHi(x, y, c); else this.blendHi(x, y, c, a);
        }
      }
    }
  };

  Pic.prototype.poly = function (pts, c, a) {
    a = a === undefined ? 1 : a;
    var w = this.w;
    var minY = Infinity, maxY = -Infinity, i;
    for (i = 0; i < pts.length; i++) {
      if (pts[i][1] < minY) minY = pts[i][1];
      if (pts[i][1] > maxY) maxY = pts[i][1];
    }
    var yStart = Math.max(0, Math.floor(minY * this.k));
    var yEnd = Math.min(w - 1, Math.ceil(maxY * this.k));
    for (var y = yStart; y <= yEnd; y++) {
      var cy = this.lx(y);
      var xs = [];
      for (i = 0; i < pts.length; i++) {
        var p1 = pts[i], p2 = pts[(i + 1) % pts.length];
        if ((p1[1] <= cy && p2[1] > cy) || (p2[1] <= cy && p1[1] > cy)) {
          var t = (cy - p1[1]) / (p2[1] - p1[1]);
          xs.push(p1[0] + (p2[0] - p1[0]) * t);
        }
      }
      xs.sort(function (u, v) { return u - v; });
      for (i = 0; i + 1 < xs.length; i += 2) {
        var xa = Math.max(0, Math.ceil(xs[i] * this.k - 0.5));
        var xb = Math.min(w - 1, Math.floor(xs[i + 1] * this.k - 0.5));
        for (var x = xa; x <= xb; x++) {
          if (a === 1) this.setHi(x, y, c); else this.blendHi(x, y, c, a);
        }
      }
    }
  };

  Pic.prototype.line = function (x0, y0, x1, y1, c, w, a) {
    w = w === undefined ? 1 : w;
    a = a === undefined ? 1 : a;
    var steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 * this.k) + 1;
    for (var i = 0; i <= steps; i++) {
      var t = i / steps;
      this.disc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w / 2, c, a);
    }
  };

  Pic.prototype.mirrorX = function () {
    var w = this.w;
    for (var y = 0; y < w; y++) {
      for (var x = 0; x < w / 2; x++) {
        var a = this.idx(x, y), b = this.idx(w - 1 - x, y);
        this.px[b] = this.px[a];
        this.px[b + 1] = this.px[a + 1];
        this.px[b + 2] = this.px[a + 2];
      }
    }
  };

  /* uśrednianie w świetle liniowym — inaczej drobne krawędzie ciemnieją
     i kolory gubią jasność */
  var LIN = new Float32Array(256);
  for (var linI = 0; linI < 256; linI++) LIN[linI] = Math.pow(linI / 255, 2.2);

  function toSrgb01(v) {
    if (v <= 0) return 0;
    if (v >= 1) return 255;
    return Math.pow(v, 1 / 2.2) * 255;
  }

  /* uśrednia próbki do pól — wynik ma k = 1 */
  Pic.prototype.reduce = function (n) {
    var out = new Pic(n, 1);
    var kx = this.w / n;
    for (var y = 0; y < n; y++) {
      var y0 = Math.round(y * kx), y1 = Math.max(y0 + 1, Math.round((y + 1) * kx));
      for (var x = 0; x < n; x++) {
        var x0 = Math.round(x * kx), x1 = Math.max(x0 + 1, Math.round((x + 1) * kx));
        var sr = 0, sg = 0, sb = 0, cnt = 0;
        for (var yy = y0; yy < y1; yy++) {
          for (var xx = x0; xx < x1; xx++) {
            if (!this.inside(xx, yy)) continue;
            var i = this.idx(xx, yy);
            sr += LIN[Math.round(this.px[i])];
            sg += LIN[Math.round(this.px[i + 1])];
            sb += LIN[Math.round(this.px[i + 2])];
            cnt++;
          }
        }
        if (!cnt) cnt = 1;
        var o = out.idx(x, y);
        out.px[o] = toSrgb01(sr / cnt);
        out.px[o + 1] = toSrgb01(sg / cnt);
        out.px[o + 2] = toSrgb01(sb / cnt);
      }
    }
    return out;
  };

  function buildPalette(obj) {
    var out = {};
    for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = parseHex(obj[k]);
    return out;
  }

  function quantize(pic, palObject, dither) {
    var n = pic.n;
    var keys = Object.keys(palObject);
    var pal = keys.map(function (k) { return parseHex(palObject[k]); });
    var cells = new Uint8Array(n * n);
    var counts = new Int32Array(pal.length);
    var x, y, k, i;
    for (y = 0; y < n; y++) {
      for (x = 0; x < n; x++) {
        i = (y * n + x) * 3;
        var b = ((BAYER[y & 3][x & 3] / 16) - 0.5) * 30 * dither;
        var r = clampB(pic.px[i] + b);
        var g = clampB(pic.px[i + 1] + b);
        var bl = clampB(pic.px[i + 2] + b);
        var best = 0, bestD = Infinity;
        for (k = 0; k < pal.length; k++) {
          var dr = (r - pal[k][0]) * 0.92;
          var dg = (g - pal[k][1]) * 1.12;
          var db = (bl - pal[k][2]) * 0.86;
          var d = dr * dr + dg * dg + db * db;
          if (d < bestD) { bestD = d; best = k; }
        }
        cells[y * n + x] = best;
        counts[best]++;
      }
    }
    var order = [];
    for (k = 0; k < pal.length; k++) if (counts[k] > 0) order.push(k);
    order.sort(function (a, b) { return counts[b] - counts[a]; });
    var remap = new Int32Array(pal.length);
    var outPal = [];
    for (i = 0; i < order.length; i++) {
      remap[order[i]] = i;
      outPal.push(pal[order[i]]);
    }
    var outCells = new Uint8Array(n * n);
    for (i = 0; i < cells.length; i++) outCells[i] = remap[cells[i]];
    return { palette: outPal, cells: outCells };
  }

  /* ---------------------------------------------------------------- obrazki */

  function drawSunset(p, C) {
    var n = p.n;
    var horizon = 34;
    var rnd = rng(11);
    p.vgrad(0, 0, n - 1, horizon - 1, C.violetDeep, C.gold);

    var i, x, y;
    for (i = 0; i < 40; i++) {
      p.blend(rnd() * n, rnd() * 13, C.cream, 0.4 + rnd() * 0.5);
    }

    for (var r = 27; r > 7; r -= 2) p.disc(28, 31, r, C.orange, 0.07);
    p.disc(28, 31, 9, C.gold, 0.85);
    p.disc(28, 31, 7, C.paleGlow, 1);

    p.poly([[0, horizon], [0, 25], [5, 21], [11, 27], [17, 20], [23, 29], [28, 26],
      [34, 31], [40, 24], [46, 22], [51, 27], [56, 24], [56, horizon]], C.silhouette, 0.96);

    p.vgrad(0, horizon, n - 1, n - 1, C.seaFar, C.seaDeep);

    for (y = horizon; y < n; y++) {
      var t = (y - horizon) / (n - horizon);
      var half = 2 + t * 8;
      for (x = 0; x < n; x++) {
        var d = Math.abs(x + 0.5 - 28) / half;
        if (d < 1) {
          var amp = (1 - d) * (1 - t * 0.6);
          if (rnd() < amp * 0.75) p.blend(x, y, rnd() < 0.5 ? C.gold : C.paleGlow, 0.25 + 0.55 * amp);
        }
      }
    }

    for (i = 0; i < 150; i++) {
      y = horizon + 1 + Math.floor(rnd() * (n - horizon - 2));
      x = Math.floor(rnd() * n);
      var len = 1 + Math.floor(rnd() * 3);
      for (var k = 0; k < len; k++) p.blend(x + k, y, rnd() < 0.5 ? C.tealGlow : C.seaMid, 0.5);
    }

    var birds = [[11, 12], [17, 15], [41, 10], [46, 14], [35, 8]];
    for (i = 0; i < birds.length; i++) {
      p.blend(birds[i][0] - 1, birds[i][1] + 1, C.silhouette, 0.85);
      p.blend(birds[i][0], birds[i][1], C.silhouette, 0.85);
      p.blend(birds[i][0] + 1, birds[i][1] + 1, C.silhouette, 0.85);
    }
  }

  function drawCat(p, C) {
    var n = p.n;
    var x, y, i;
    p.fill(C.bg1);
    for (y = 0; y < n; y++) {
      for (x = 0; x < n; x++) {
        if ((x + y) % 14 < 5) p.blend(x, y, C.bg2, 0.9);
      }
    }
    var rnd = rng(5);
    for (i = 0; i < 80; i++) {
      p.blend(rnd() * n, rnd() * n, rnd() < 0.6 ? C.bg3 : C.gold2, 0.45);
    }

    p.poly([[9, 27], [15, 2], [28, 18]], C.furDark);
    p.poly([[13, 24], [16, 8], [25, 18]], C.pink);

    p.ellipse(32, 37, 20.5, 17, C.furMid);
    p.ellipse(32, 27, 15, 8, C.furLight, 0.5);

    p.poly([[27, 12], [31, 12], [31, 18], [28, 17]], C.furDark, 0.8);
    p.poly([[22, 17], [31, 17], [31, 21], [23, 21]], C.furDark, 0.72);
    p.poly([[18, 24], [28, 23], [28, 26], [19, 27]], C.furDark, 0.6);

    p.ellipse(13.5, 44, 6.2, 7.2, C.furLight, 0.85);

    p.ellipse(24, 34, 6.4, 6.9, C.eyeWhite);
    p.ellipse(24, 34, 4.6, 5.2, C.iris);
    p.ellipse(24, 34, 2.3, 4.5, C.pupil);
    p.blend(22, 32, C.white, 0.95);
    p.blend(23, 31, C.white, 0.8);
    p.ellipse(24, 30.4, 6.5, 1.3, C.furDark, 0.55);

    p.ellipse(32, 47, 9.5, 6, C.cream);
    p.poly([[30, 43], [34, 43], [32, 46]], C.nose);
    p.blend(32, 46, C.furDark, 0.8);
    p.blend(32, 47, C.furDark, 0.8);
    p.blend(31, 48, C.furDark, 0.75);
    p.blend(30, 49, C.furDark, 0.7);
    p.blend(33, 48, C.furDark, 0.75);
    p.blend(34, 49, C.furDark, 0.7);

    p.line(24, 46, 7, 42, C.cream, 1.3);
    p.line(24, 47, 5, 47, C.cream, 1.3);
    p.line(24, 48, 7, 52, C.cream, 1.3);

    p.ellipse(32, 56, 15, 4, C.furDark, 0.22);

    p.mirrorX();
  }

  function drawMandala(p, C) {
    var n = p.n;
    var cx = n / 2, cy = n / 2;
    p.fill(C.deep);
    var petals = 12;
    var rings = [
      { r0: 0, r1: 3.5, c: C.cream, light: C.cream, dark: C.amberLight },
      { r0: 3.5, r1: 7, c: C.amber, light: C.amberLight, dark: C.rose },
      { r0: 7, r1: 12, c: C.rose, light: C.amber, dark: C.plum },
      { r0: 12, r1: 14, c: C.cream, light: C.amberLight, dark: C.amber },
      { r0: 14, r1: 22, c: C.mint, light: C.tealLight, dark: C.teal },
      { r0: 22, r1: 24, c: C.plum, light: C.rose, dark: C.deep },
      { r0: 24, r1: 29, c: C.amber, light: C.amberLight, dark: C.rose },
      { r0: 29, r1: 31, c: C.mint, light: C.cream, dark: C.teal }
    ];
    var rnd = rng(77);
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        var dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        var r = Math.sqrt(dx * dx + dy * dy);
        var a = Math.atan2(dy, dx);
        var k = Math.cos(a * petals);
        var col = null;
        var ring = null;
        for (var i = 0; i < rings.length; i++) {
          if (r >= rings[i].r0 && r < rings[i].r1) { ring = rings[i]; break; }
        }
        if (ring) {
          col = k > 0.35 ? ring.light : (k < -0.35 ? ring.dark : ring.c);
          col = mix(col, C.deep, Math.min(0.4, r / 95));
        } else if (r < 34.5) {
          var k2 = Math.cos(a * petals * 2);
          if (r > 31.5 && r < 33.6 && k2 > 0.4) col = C.cream;
          else if (r < 33.2) col = C.teal;
          else col = C.blue;
        } else {
          var k3 = Math.cos(a * petals * 2) * Math.cos(r * 0.55);
          if (k3 > 0.45) col = C.blue;
          else if (k3 > 0.2) col = C.teal;
          else col = C.deep;
          if (rnd() < 0.06) col = C.blue;
        }
        p.set(x, y, col);
      }
    }
  }

  function drawLighthouse(p, C) {
    var n = p.n;
    var horizon = 45;
    var i, x, y;
    var rnd = rng(31);

    p.vgrad(0, 0, n - 1, horizon, C.skyTop, C.skyBottom);
    for (i = 0; i < 70; i++) {
      x = Math.floor(rnd() * n);
      y = Math.floor(rnd() * horizon);
      p.blend(x, y, rnd() < 0.7 ? C.star : C.skyLow, 0.35 + rnd() * 0.55);
    }

    for (var r = 13; r > 5; r--) p.disc(48, 12, r, C.moon, 0.045);
    p.disc(48, 12, 5.5, C.moon);

    p.vgrad(0, horizon, n - 1, n - 1, C.seaNear, C.seaDeep);
    for (y = horizon; y < n; y++) {
      for (i = 0; i < 3; i++) {
        if (rnd() < 0.6) p.blend(44 + Math.floor(rnd() * 9), y, C.moon, 0.3);
      }
    }
    for (i = 0; i < 120; i++) {
      y = horizon + 1 + Math.floor(rnd() * (n - horizon - 2));
      x = Math.floor(rnd() * n);
      p.blend(x, y, rnd() < 0.5 ? C.seaMid : C.skyLow, 0.5);
    }

    p.poly([[22, 15.5], [0, 8], [0, 23], [22, 22.5]], C.beam, 0.5);
    p.poly([[25, 15.5], [64, 12], [64, 27], [25, 22.5]], C.beam, 0.4);

    p.poly([[21, 26], [25, 26], [31, 50], [15, 50]], C.tower);
    var halfAt = function (yy) { return 2 + (7 - 2) * (yy - 26) / 24; };
    var bands = [[30, 34], [39, 43]];
    for (i = 0; i < bands.length; i++) {
      var y0 = bands[i][0], y1 = bands[i][1];
      p.poly([[24.5 - halfAt(y0), y0], [24.5 + halfAt(y0), y0],
        [24.5 + halfAt(y1), y1], [24.5 - halfAt(y1), y1]], C.red);
    }
    p.rect(23, 36, 25, 38, C.window);
    p.rect(23, 46, 25, 48, C.window);

    p.rect(19, 25, 29, 27, C.towerDark);
    p.rect(19.5, 20, 28.5, 25, C.tower);
    p.rect(20.5, 21, 27.5, 24.5, C.window);
    p.rect(18, 19.5, 30, 21, C.towerDark);
    p.poly([[19, 19.5], [30, 19.5], [24.5, 14]], C.towerDark);
    p.rect(24, 12.5, 25, 14.5, C.towerDark);

    p.poly([[0, 64], [0, 52], [8, 48], [15, 49], [22, 52], [30, 55], [41, 60], [45, 64]], C.rock);
    p.poly([[0, 64], [0, 57], [10, 54], [20, 57], [34, 62], [38, 64]], C.rockDark, 0.9);
    for (i = 0; i < 45; i++) {
      x = Math.floor(rnd() * 34);
      y = 50 + Math.floor(rnd() * 14);
      p.blend(x, y, rnd() < 0.5 ? C.rockLight : C.rockDark, 0.5);
    }
  }

  function shrink(pts, k) {
    var cx = 0, cy = 0, i;
    for (i = 0; i < pts.length; i++) { cx += pts[i][0]; cy += pts[i][1]; }
    cx /= pts.length; cy /= pts.length;
    var out = [];
    for (i = 0; i < pts.length; i++) {
      out.push([cx + (pts[i][0] - cx) * k, cy + (pts[i][1] - cy) * k]);
    }
    return out;
  }

  function drawButterfly(p, C) {
    var n = p.n;
    var i;
    p.fill(C.bgDeep);
    var rnd = rng(9);
    for (i = 0; i < 170; i++) {
      p.blend(rnd() * n, rnd() * n, rnd() < 0.5 ? C.bgMid : C.bgSpeck, 0.55);
    }

    var up = [[31, 21], [25, 13], [16, 10], [9, 13], [6, 20], [9, 27], [16, 30], [25, 29], [31, 26]];
    var lo = [[31, 36], [24, 35], [17, 38], [13, 44], [14, 51], [20, 55], [26, 52], [31, 44]];

    p.poly(up, C.wingEdge);
    p.poly(shrink(up, 0.88), C.wingDark);
    p.poly(shrink(up, 0.72), C.wingMid);
    p.poly(shrink(up, 0.5), C.wingLight);
    p.disc(15, 18, 2.8, C.accent);
    p.disc(22, 24, 1.9, C.cream);
    p.disc(24, 16, 1.5, C.spot);
    p.disc(12, 24, 1.2, C.teal);

    p.poly(lo, C.wingEdge);
    p.poly(shrink(lo, 0.86), C.wingDark);
    p.poly(shrink(lo, 0.68), C.wingMid);
    p.disc(20, 42, 3.1, C.accent);
    p.disc(17, 36, 1.4, C.cream);
    p.disc(24, 48, 1.2, C.teal);

    p.ellipse(32, 34, 3.4, 12, C.body);
    p.ellipse(32, 34, 1.4, 10, C.wingLight, 0.4);
    p.disc(32, 19.5, 4, C.body);
    p.disc(32, 18, 1.6, C.wingLight, 0.7);
    p.disc(32, 43, 2.2, C.body);

    p.line(31, 16.5, 27, 9.5, C.wingLight, 1.8);
    p.line(27, 9.5, 25.5, 6, C.wingLight, 1.8);
    p.disc(25.5, 6, 1.9, C.accent);

    p.mirrorX();
  }

  function drawCity(p, C) {
    var n = p.n;
    var rnd = rng(101);
    var i, x, y, r;

    p.vgrad(0, 0, n - 1, 70, C.skyDeep, C.skyGlow);
    p.vgrad(0, 54, n - 1, 84, C.skyGlow, C.skyHigh, 0.5);

    for (i = 0; i < 340; i++) {
      x = Math.floor(rnd() * n);
      y = Math.floor(rnd() * 62);
      p.blend(x, y, rnd() < 0.45 ? C.starWarm : C.starCool, 0.3 + rnd() * 0.7);
    }

    for (r = 26; r > 8; r -= 2) p.disc(104, 20, r, C.moon, 0.05);
    p.disc(104, 20, 8.5, C.moon);
    p.disc(106, 18, 6.2, C.moon);
    p.blend(108, 16, C.moonShade, 0.5);
    p.blend(102, 22, C.moonShade, 0.4);

    /* daleki plan miasta */
    var farCols = [C.tower1, C.tower2, C.tower1, C.tower3];
    var fx = -8;
    while (fx < n) {
      var fw = 9 + Math.floor(rnd() * 13);
      var ftop = 30 + Math.floor(rnd() * 20);
      p.rect(fx, ftop, fx + fw - 1, 98, farCols[Math.floor(rnd() * farCols.length)]);
      for (y = ftop + 3; y < 94; y += 4) {
        for (x = fx + 2; x < fx + fw - 2; x += 3) {
          var v = rnd();
          if (v < 0.4) p.set(x, y, v < 0.14 ? C.windowWarm : (v < 0.28 ? C.windowCool : C.windowDark));
        }
      }
      fx += fw + 1 + Math.floor(rnd() * 4);
    }

    /* bliskie wieżowce z neonami */
    var near = [
      { x: 1, w: 22, top: 44, col: C.tower4, neon: C.neonPink },
      { x: 25, w: 15, top: 56, col: C.tower3, neon: C.neonCyan },
      { x: 43, w: 26, top: 24, col: C.tower2, neon: C.neonViolet },
      { x: 72, w: 18, top: 50, col: C.tower4, neon: C.neonLime },
      { x: 92, w: 13, top: 60, col: C.tower3, neon: C.neonPink },
      { x: 108, w: 20, top: 36, col: C.tower2, neon: C.neonCyan }
    ];
    for (i = 0; i < near.length; i++) {
      var b = near[i];
      p.rect(b.x, b.top, b.x + b.w - 1, 98, b.col);
      p.rect(b.x + 2, b.top - 2, b.x + b.w - 3, b.top - 1, C.tower1);
      for (y = b.top + 4; y < 94; y += 5) {
        for (x = b.x + 3; x < b.x + b.w - 3; x += 4) {
          var v2 = rnd();
          var wc = v2 < 0.34 ? C.windowWarm
            : (v2 < 0.52 ? C.windowCool : (v2 < 0.62 ? C.windowRed : C.windowDark));
          p.rect(x, y, x + 2, y + 2, wc);
        }
      }
      for (y = b.top + 6; y < 92; y++) {
        p.blend(b.x + b.w - 1, y, b.neon, 0.78);
        if (y % 9 < 3) p.blend(b.x + 1, y, b.neon, 0.55);
      }
      p.line(b.x + b.w / 2, b.top - 2, b.x + b.w / 2, b.top - 10, C.tower1, 1);
      p.disc(b.x + b.w / 2, b.top - 11, 1.4, C.windowRed);
    }

    /* rzeka i odbicia */
    p.vgrad(0, 96, n - 1, n - 1, C.riverMid, C.riverDeep);
    for (y = 96; y < n; y++) {
      for (i = 0; i < 5; i++) {
        x = Math.floor(rnd() * n);
        p.blend(x, y, rnd() < 0.55 ? C.riverLight : C.reflectWarm, 0.22 + rnd() * 0.4);
      }
    }
    for (i = 0; i < near.length; i++) {
      var b2 = near[i];
      var bx = b2.x + b2.w / 2;
      for (y = 97; y < n; y++) {
        var wob = Math.sin(y * 0.7 + i) * 2.4;
        if (rnd() < 0.55) p.blend(bx + wob, y, b2.neon, 0.32);
        if (rnd() < 0.35) p.blend(bx + wob * 1.6, y, C.reflectWarm, 0.26);
      }
    }

    /* most z latarniami */
    p.rect(0, 110, n - 1, 113, C.bridge);
    p.rect(0, 113, n - 1, 115, C.bridgeLight, 0.55);
    for (i = 0; i < 7; i++) {
      x = 6 + i * 18;
      p.rect(x, 113, x + 3, 123, C.bridgeLight, 0.85);
      p.line(x + 1.5, 108, x + 1.5, 110, C.bridgeLight, 1);
      p.disc(x + 1.5, 107.6, 1.7, C.lamp);
      p.blend(x + 1.5, 109, C.reflectWarm, 0.9);
      p.blend(x + 1.5, 104, C.lamp, 0.35);
    }

    /* łódki na wodzie */
    for (i = 0; i < 5; i++) {
      x = 10 + Math.floor(rnd() * 104);
      y = 116 + Math.floor(rnd() * 9);
      p.rect(x, y, x + 5, y + 1, C.bridge);
      p.set(x + 2, y - 2, C.lamp);
      p.blend(x + 2, y - 1, C.windowWarm, 0.85);
      p.blend(x + 2, y + 3, C.reflectWarm, 0.4);
    }
  }

  function drawJungle(p, C) {
    var n = p.n;
    var rnd = rng(202);
    var i, x, y, k;

    p.vgrad(0, 0, n - 1, n - 1, C.leafDeep, C.mossDark);
    for (i = 0; i < 460; i++) {
      p.blend(rnd() * n, rnd() * n, rnd() < 0.5 ? C.mossMid : C.leafBlue, 0.28 + rnd() * 0.42);
    }

    function leaf(cx, cy, ang, len, wid, col, vein) {
      var pts = [];
      for (k = 0; k <= 14; k++) {
        var t = k / 14;
        var w = Math.sin(Math.PI * t) * wid;
        pts.push([cx + Math.cos(ang) * len * t - Math.sin(ang) * w,
          cy + Math.sin(ang) * len * t + Math.cos(ang) * w]);
      }
      for (k = 14; k >= 0; k--) {
        var t2 = k / 14;
        var w2 = Math.sin(Math.PI * t2) * wid;
        pts.push([cx + Math.cos(ang) * len * t2 + Math.sin(ang) * w2,
          cy + Math.sin(ang) * len * t2 - Math.cos(ang) * w2]);
      }
      p.poly(pts, col);
      /* jaśniejszy środek liścia — więcej odcieni w jednym liściu */
      p.poly(shrink(pts, 0.74), vein, 0.36);
      p.poly(shrink(pts, 0.42), vein, 0.26);
      p.line(cx, cy, cx + Math.cos(ang) * len * 0.9, cy + Math.sin(ang) * len * 0.9, vein, 1, 0.5);
      for (k = 1; k < 6; k++) {
        var t3 = k / 6;
        var mx = cx + Math.cos(ang) * len * t3;
        var my = cy + Math.sin(ang) * len * t3;
        var w3 = Math.sin(Math.PI * t3) * wid * 0.72;
        p.line(mx, my, mx - Math.sin(ang) * w3, my + Math.cos(ang) * w3, vein, 0.9, 0.45);
        p.line(mx, my, mx + Math.sin(ang) * w3, my - Math.cos(ang) * w3, vein, 0.9, 0.45);
      }
    }

    var leaves = [
      [6, 98, -1.05, 56, 15, C.leafDark, C.veinLight],
      [42, 114, -1.5, 64, 17, C.leafMid, C.veinLight],
      [84, 106, -2.0, 56, 14, C.leafDeep2, C.veinLight],
      [116, 80, -2.5, 50, 13, C.leafBlue, C.veinLight],
      [106, 20, 1.95, 48, 13, C.leafLight, C.veinLight],
      [66, 4, 1.4, 46, 12, C.leafMid, C.veinLight],
      [28, 12, 0.85, 42, 11, C.leafDark, C.veinLight],
      [2, 42, -0.45, 40, 10, C.leafLime, C.veinLight],
      [104, 58, 2.6, 38, 10, C.leafLight, C.veinLight],
      [56, 62, -2.95, 36, 9, C.leafLime, C.veinLight],
      [18, 66, 2.3, 34, 9, C.leafTeal, C.veinLight],
      [88, 44, -1.9, 32, 8, C.leafMint, C.veinLight]
    ];
    for (i = 0; i < leaves.length; i++) {
      var lf = leaves[i];
      leaf(lf[0], lf[1], lf[2], lf[3], lf[4], lf[5], lf[6]);
    }

    /* pnącza */
    for (i = 0; i < 5; i++) {
      var baseY = 8 + i * 26;
      for (x = 0; x < n; x++) {
        var yy = baseY + Math.sin(x * 0.11 + i * 1.7) * 7;
        p.blend(x, yy, C.stem, 0.9);
        if (x % 9 === 0) p.disc(x, yy - 1.6, 1.5, C.leafMint, 0.9);
        if (x % 27 === 0) p.disc(x, yy + 1.4, 1.1, C.berry, 0.95);
      }
    }

    function flower(cx, cy, rad, petals, petal, petal2, core) {
      for (var j = 0; j < petals; j++) {
        var a = (j / petals) * Math.PI * 2;
        p.ellipse(cx + Math.cos(a) * rad * 0.72, cy + Math.sin(a) * rad * 0.72,
          rad * 0.52, rad * 0.44, j % 2 ? petal : petal2, 0.96);
      }
      p.disc(cx, cy, rad * 0.42, core);
      p.disc(cx, cy, rad * 0.2, C.flowerPollen);
    }

    flower(30, 44, 12, 10, C.flowerRed, C.flowerPink, C.flowerCore);
    flower(90, 34, 15, 12, C.flowerPink, C.flowerMagenta, C.flowerCore);
    flower(74, 90, 11, 9, C.flowerOrange, C.flowerCream, C.flowerCore);
    flower(12, 86, 8, 8, C.flowerCream, C.flowerWhite, C.flowerCore);
    flower(112, 104, 9, 8, C.flowerMagenta, C.flowerOrange, C.flowerCore);

    /* motyle */
    function butterfly(cx, cy, s, colA, colB) {
      p.ellipse(cx - s, cy - s * 0.5, s * 0.9, s * 0.7, colA, 0.95);
      p.ellipse(cx + s, cy - s * 0.5, s * 0.9, s * 0.7, colA, 0.95);
      p.ellipse(cx - s * 0.8, cy + s * 0.5, s * 0.7, s * 0.55, colB, 0.95);
      p.ellipse(cx + s * 0.8, cy + s * 0.5, s * 0.7, s * 0.55, colB, 0.95);
      p.ellipse(cx, cy, s * 0.22, s * 1.1, C.barkBrown);
      p.disc(cx, cy - s * 1.15, s * 0.26, C.barkLight);
    }
    butterfly(20, 24, 5, C.butterflyBlue, C.butterflyViolet);
    butterfly(96, 76, 6, C.butterflyViolet, C.butterflyBlue);

    /* kora na dole */
    for (x = 0; x < n; x += 3) {
      var bh = 6 + Math.floor(rnd() * 9);
      p.rect(x, n - bh, x + 2, n - 1, rnd() < 0.5 ? C.barkBrown : C.barkLight);
    }
  }

  function drawGlass(p, C) {
    var n = p.n;
    var cx = n / 2 - 0.5;
    var cy = n / 2 - 0.5;
    var rnd = rng(303);
    var sectors = 18;
    var bounds = [5, 12, 20, 29, 38, 48, 58, 68, 78, 86];
    var families = [
      [C.glassDeepRed, C.glassRed, C.glassPink],
      [C.glassOrange, C.glassAmber, C.glassYellow],
      [C.glassLime, C.glassGreen, C.glassDeepGreen],
      [C.glassTeal, C.glassCyan, C.glassSky],
      [C.glassBlue, C.glassDeepBlue, C.glassViolet],
      [C.glassPurple, C.glassPlum, C.glassRose]
    ];
    var accents = [C.glassWhite, C.glassIce, C.glassSmoke, C.glassOlive, C.glassRust];
    var b, x, y, k;

    for (y = 0; y < n; y++) {
      for (x = 0; x < n; x++) {
        var dx = x + 0.5 - cx;
        var dy = y + 0.5 - cy;
        var r = Math.sqrt(dx * dx + dy * dy);
        var a = Math.atan2(dy, dx) + Math.PI;
        var ai = (a / (Math.PI * 2)) * sectors;
        var si = Math.floor(ai) % sectors;
        var af = ai - Math.floor(ai);

        if (r > 89) { p.set(x, y, C.lead); continue; }

        var isLead = af < 0.06 || af > 0.94;
        var ringIdx = bounds.length - 1;
        for (b = 0; b < bounds.length; b++) {
          if (Math.abs(r - bounds[b]) < 1.1) { isLead = true; break; }
          if (r < bounds[b]) { ringIdx = b; break; }
        }
        if (isLead) { p.set(x, y, C.lead); continue; }

        var fam = families[(si + ringIdx * 2) % families.length];
        var shade = (si + ringIdx) % 3;
        var col = fam[shade];
        if (af < 0.2 || af > 0.8) col = fam[(shade + 1) % 3];
        if (rnd() < 0.06) col = accents[(si + ringIdx) % accents.length];
        if (r < 5.4) col = C.gold;
        p.set(x, y, col);
      }
    }

    p.ring(cx, cy, 5.6, 6.8, C.gold);
    p.ring(cx, cy, 86.4, 88.6, C.leadLight);
    p.ring(cx, cy, 88.4, 90, C.gold);
    for (k = 0; k < sectors * 2; k++) {
      var ang = (k / (sectors * 2)) * Math.PI * 2;
      p.disc(cx + Math.cos(ang) * 63, cy + Math.sin(ang) * 63, 2, C.glassIce);
      p.disc(cx + Math.cos(ang + 0.09) * 73, cy + Math.sin(ang + 0.09) * 73, 1.5, C.glassWhite);
    }
    p.disc(cx, cy, 3.6, C.glassWhite);
    p.disc(cx, cy, 2, C.gold);
  }

  /* ---------------------------------------------------------------- poziomy */

  var DEFS = [
    {
      id: 'sunset',
      name: 'Zachód nad morzem',
      size: 56,
      dither: 1.05,
      palette: {
        violetDeep: '#2a1a44',
        violetMid: '#4c2559',
        plum: '#7d2f63',
        berry: '#b03a5f',
        coral: '#e1543f',
        orange: '#f58b3c',
        gold: '#ffc45c',
        paleGlow: '#ffe9ab',
        cream: '#fff6d8',
        seaFar: '#1c4a63',
        seaMid: '#2a6a7a',
        seaDeep: '#0d2438',
        tealGlow: '#3d8f92',
        silhouette: '#251a33'
      },
      draw: drawSunset
    },
    {
      id: 'cat',
      name: 'Kot',
      size: 64,
      dither: 1,
      palette: {
        bg1: '#2c3a42',
        bg2: '#3a4f56',
        bg3: '#54706e',
        furDark: '#b9662c',
        furMid: '#e39443',
        furLight: '#f7c078',
        cream: '#ffe9c4',
        pink: '#e8838f',
        nose: '#c9556f',
        eyeWhite: '#fdf8ee',
        iris: '#79c98a',
        irisDark: '#3f8b62',
        pupil: '#1d2a26',
        gold2: '#e7b94f',
        white: '#ffffff'
      },
      draw: drawCat
    },
    {
      id: 'mandala',
      name: 'Mandala',
      size: 72,
      dither: 1.1,
      palette: {
        deep: '#161a30',
        blue: '#243a63',
        teal: '#2f6d7c',
        tealLight: '#4a8fa0',
        mint: '#79cbb0',
        cream: '#f2e7c4',
        amber: '#f0a94c',
        amberLight: '#f7cf8a',
        rose: '#d95e72',
        plum: '#7a3a68'
      },
      draw: drawMandala
    },
    {
      id: 'lighthouse',
      name: 'Latarnia morska',
      size: 64,
      dither: 1,
      palette: {
        skyTop: '#101430',
        skyMid: '#1b2350',
        skyBottom: '#33406e',
        skyLow: '#26305c',
        star: '#f6f0cf',
        moon: '#f6e6ab',
        beam: '#ffe58a',
        seaNear: '#1d4a63',
        seaMid: '#143752',
        seaDeep: '#0b1f33',
        tower: '#f1ecdd',
        towerDark: '#b9b3a4',
        red: '#c8433c',
        window: '#ffcd5c',
        rock: '#2e2a3a',
        rockDark: '#1e1b29',
        rockLight: '#494160'
      },
      draw: drawLighthouse
    },
    {
      id: 'butterfly',
      name: 'Motyl',
      size: 64,
      dither: 1,
      palette: {
        bgDeep: '#15302f',
        bgMid: '#1d4240',
        bgSpeck: '#2f6259',
        wingDark: '#2b2350',
        wingMid: '#5d45a3',
        wingLight: '#9b7fe0',
        wingEdge: '#151027',
        accent: '#f2d268',
        spot: '#ef7d5e',
        cream: '#fdf4e0',
        body: '#2b2340',
        teal: '#4f9b86'
      },
      draw: drawButterfly
    },
    {
      id: 'city',
      name: 'Wielkie miasto nocą',
      size: 128,
      dither: 1.1,
      palette: {
        skyDeep: '#080a1c',
        skyHigh: '#1c2350',
        skyGlow: '#43386f',
        starWarm: '#f7e7b6',
        starCool: '#cfe0ff',
        moon: '#faf2d4',
        moonShade: '#cfc4a4',
        tower1: '#191a2e',
        tower2: '#232541',
        tower3: '#2d3155',
        tower4: '#3a3f6a',
        windowWarm: '#ffcd6b',
        windowCool: '#93d3ff',
        windowDark: '#33375c',
        windowRed: '#ff6f5e',
        neonPink: '#ff4f9a',
        neonCyan: '#45f0d6',
        neonViolet: '#b57dff',
        neonLime: '#aef06a',
        riverMid: '#12304a',
        riverDeep: '#07172a',
        riverLight: '#2c5f7a',
        reflectWarm: '#e8a54b',
        bridge: '#4b4560',
        bridgeLight: '#736c96',
        lamp: '#ffe6a6'
      },
      draw: drawCity
    },
    {
      id: 'jungle',
      name: 'Dżungla',
      size: 120,
      dither: 1.05,
      palette: {
        leafDeep: '#0a2418',
        mossDark: '#13361f',
        mossMid: '#1e4c2a',
        leafBlue: '#1c5c56',
        leafDark: '#0f3a26',
        leafMid: '#1f7a3f',
        leafDeep2: '#16512f',
        leafLight: '#3fb35c',
        leafLime: '#8cd451',
        leafTeal: '#2a8f8a',
        leafMint: '#5fd08a',
        veinLight: '#e3f6b8',
        stem: '#38642f',
        berry: '#e2413f',
        barkBrown: '#5c3a22',
        barkLight: '#8c5b34',
        butterflyBlue: '#5b8fe6',
        butterflyViolet: '#a473e0',
        flowerRed: '#e33f4c',
        flowerPink: '#ff86b3',
        flowerMagenta: '#c23a86',
        flowerOrange: '#ff9a3d',
        flowerCream: '#ffe2ad',
        flowerWhite: '#fff8e8',
        flowerCore: '#ffcf3d',
        flowerPollen: '#8a5a1e'
      },
      draw: drawJungle
    },
    {
      id: 'glass',
      name: 'Witraż',
      size: 128,
      dither: 1.15,
      palette: {
        lead: '#141018',
        leadLight: '#2c2438',
        gold: '#d8a63e',
        glassDeepRed: '#8d2130',
        glassRed: '#cf3a44',
        glassPink: '#ef7d9b',
        glassRose: '#d9678a',
        glassOrange: '#e98a35',
        glassAmber: '#f0b94a',
        glassYellow: '#f7e07d',
        glassLime: '#c8dd55',
        glassGreen: '#4da354',
        glassDeepGreen: '#1f6b44',
        glassOlive: '#7f8f3a',
        glassTeal: '#3aa39b',
        glassCyan: '#88dedc',
        glassSky: '#9db7ef',
        glassBlue: '#4a76cb',
        glassDeepBlue: '#2a3f8f',
        glassViolet: '#7d5ec6',
        glassPurple: '#54348a',
        glassPlum: '#6d2f5e',
        glassWhite: '#f7f2e2',
        glassIce: '#d9f4f7',
        glassSmoke: '#c6bba9',
        glassRust: '#a84a2a'
      },
      draw: drawGlass
    }
  ];

  var SMOOTH = 6;

  function build(def) {
    var pic = new Pic(def.size, SMOOTH);
    def.draw(pic, buildPalette(def.palette));
    var flat = pic.reduce(def.size);
    var q = quantize(flat, def.palette, def.dither === undefined ? 1 : def.dither);
    return {
      id: def.id,
      name: def.name,
      size: def.size,
      palette: q.palette,
      cells: q.cells
    };
  }

  window.PIXEL_LEVELS = DEFS.map(build);
})();
