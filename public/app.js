/* Pikselowe kolorowanki — logika gry. */
(function () {
  'use strict';

  var LEVELS = window.PIXEL_LEVELS;
  var PAPER = '#f7f3ea';
  var SAVE_KEY = 'pikselowe-kolorowanki.v1';
  var PHOTO_KEY = 'pikselowe-kolorowanki.photos.v1';
  var PHOTO_SIZE = 96;
  var PHOTO_COLORS = 32;
  var MAX_PHOTOS = 40;

  var $ = function (id) { return document.getElementById(id); };

  var el = {
    stage: $('stage'),
    canvas: $('canvas'),
    palette: $('palette'),
    title: $('level-title'),
    sub: $('level-sub'),
    bar: $('bar-fill'),
    progressLabel: $('progress-label'),
    levelsBtn: $('btn-levels'),
    undoBtn: $('btn-undo'),
    hintBtn: $('btn-hint'),
    resetBtn: $('btn-reset'),
    minimap: $('minimap'),
    mmCanvas: $('minimap-canvas'),
    mmHide: $('mm-hide'),
    mmShow: $('mm-show'),
    mmGrip: $('mm-grip'),
    mmBar: $('mm-bar'),
    zoomIn: $('btn-zoom-in'),
    zoomOut: $('btn-zoom-out'),
    fitBtn: $('btn-fit'),
    panBtn: $('btn-pan'),
    toast: $('toast'),
    hintText: $('hint-text'),
    win: $('win'),
    winStats: $('win-stats'),
    nextBtn: $('btn-next'),
    againBtn: $('btn-again'),
    winClose: $('btn-win-close'),
    modal: $('levels-modal'),
    levelGrid: $('level-grid'),
    closeModal: $('close-modal'),
    shareBtn: $('btn-share'),
    addPhoto: $('btn-add-photo'),
    photoInput: $('photo-input'),
    photoColors: $('photo-colors'),
    photoSize: $('photo-size')
  };

  var ctx = el.canvas.getContext('2d');
  var view = { w: 0, h: 0, dpr: 1 };
  var cam = { scale: 12, x: 0, y: 0, autoFit: true };

  var level = LEVELS[0];
  var levelIndex = 0;
  var filled = null;
  var totals = null;
  var remaining = null;
  var selected = 0;
  var undoStack = [];
  var moves = 0;
  var elapsed = 0;
  var sessionStart = Date.now();
  var needsRender = true;
  var animUntil = 0;
  var hintCell = -1;
  var hintAt = 0;
  var saveTimer = null;
  var timerId = null;

  /* ------------------------------------------------------------ narzędzia */

  function hexStr(rgb) {
    return '#' + rgb.map(function (v) {
      var s = Math.max(0, Math.min(255, Math.round(v))).toString(16);
      return s.length === 1 ? '0' + s : s;
    }).join('');
  }

  function luminance(rgb) {
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  }

  function textOn(rgb) {
    return luminance(rgb) > 0.6 ? '#221c2c' : '#ffffff';
  }

  function formatTime(sec) {
    sec = Math.max(0, Math.round(sec));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ':' + (s < 10 ? '0' + s : s);
  }

  function currentElapsed() {
    return elapsed + (Date.now() - sessionStart) / 1000;
  }

  function readStore() {
    try {
      return JSON.parse(localStorage.getItem(SAVE_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function writeStore(all) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(all)); } catch (e) { /* brak miejsca */ }
  }

  function encodeBits(arr) {
    var bytes = new Uint8Array(Math.ceil(arr.length / 8));
    for (var i = 0; i < arr.length; i++) if (arr[i]) bytes[i >> 3] |= 1 << (i & 7);
    var s = '';
    for (var j = 0; j < bytes.length; j++) s += String.fromCharCode(bytes[j]);
    return btoa(s);
  }

  function decodeBits(str, len) {
    var out = new Uint8Array(len);
    var bin = '';
    try { bin = atob(str); } catch (e) { return out; }
    for (var i = 0; i < len; i++) {
      var byte = bin.charCodeAt(i >> 3);
      if (byte) out[i] = (byte >> (i & 7)) & 1;
    }
    return out;
  }

  /* ------------------------------------------------------------ własne zdjęcia */

  function rgbFromHex(h) {
    var s = String(h).replace('#', '');
    return [parseInt(s.slice(0, 2), 16) || 0, parseInt(s.slice(2, 4), 16) || 0, parseInt(s.slice(4, 6), 16) || 0];
  }

  function bytesToB64(bytes) {
    var s = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(s);
  }

  function b64ToBytes(str) {
    var bin;
    try { bin = atob(str); } catch (e) { return new Uint8Array(0); }
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function storeCustomLevels() {
    var list = LEVELS.filter(function (lv) { return lv.custom; }).map(function (lv) {
      return {
        id: lv.id,
        name: lv.name,
        size: lv.size,
        palette: lv.palette.map(hexStr),
        cells: bytesToB64(lv.cells)
      };
    });
    try {
      localStorage.setItem(PHOTO_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadCustomLevels() {
    var list = [];
    try { list = JSON.parse(localStorage.getItem(PHOTO_KEY) || '[]'); } catch (e) { list = []; }
    if (!Array.isArray(list)) return;
    list.forEach(function (rec) {
      if (!rec || !rec.id || !rec.cells || !Array.isArray(rec.palette) || !rec.palette.length) return;
      var size = rec.size || PHOTO_SIZE;
      var cells = b64ToBytes(rec.cells);
      if (cells.length !== size * size) return;
      LEVELS.push({
        id: rec.id,
        name: rec.name || 'Moje zdjęcie',
        size: size,
        palette: rec.palette.map(rgbFromHex),
        cells: cells,
        custom: true
      });
    });
  }

  /* ------------------------------------------------------------ zapis */

  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    var all = readStore();
    all[level.id] = {
      f: encodeBits(filled),
      m: moves,
      t: Math.round(currentElapsed()),
      done: remaining.every(function (v, i) { return totals[i] === 0 || v === 0; })
    };
    writeStore(all);
  }

  function saveSoon() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 500);
  }

  /* ------------------------------------------------------------ kamera */

  function fitScale() {
    var pad = 14;
    var w = Math.max(60, view.w - pad * 2);
    var h = Math.max(60, view.h - pad * 2);
    return Math.min(w, h) / level.size;
  }

  function clampCam() {
    var size = level.size * cam.scale;
    if (size <= view.w) cam.x = (view.w - size) / 2;
    else cam.x = Math.min(0, Math.max(view.w - size, cam.x));
    if (size <= view.h) cam.y = (view.h - size) / 2;
    else cam.y = Math.min(0, Math.max(view.h - size, cam.y));
    return size;
  }

  function centerFit() {
    cam.scale = fitScale();
    cam.autoFit = true;
    clampCam();
  }

  function zoomAt(px, py, factor) {
    var fit = fitScale();
    var next = Math.max(fit * 0.85, Math.min(fit * 16, cam.scale * factor));
    if (Math.abs(next - cam.scale) < 0.0001) return;
    var k = next / cam.scale;
    cam.x = px - (px - cam.x) * k;
    cam.y = py - (py - cam.y) * k;
    cam.scale = next;
    cam.autoFit = false;
    clampCam();
    requestRender();
  }

  /* ------------------------------------------------------------ podgląd całości */

  var mm = {
    wrap: el.minimap,
    canvas: el.mmCanvas,
    ctx: el.mmCanvas.getContext('2d'),
    base: null,
    baseCtx: null,
    img: null,
    w: 0,
    h: 0,
    dpr: 1,
    dirty: true
  };
  var mmActive = false;

  function mmPaintCell(i) {
    if (!mm.img) return;
    var rgb = level.palette[level.cells[i]];
    var o = i * 4;
    var d = mm.img.data;
    if (filled[i]) {
      d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2];
    } else {
      /* jasny zarys obrazka — widać, gdzie jest jeszcze puste */
      d[o] = 247 + (rgb[0] - 247) * 0.3;
      d[o + 1] = 243 + (rgb[1] - 243) * 0.3;
      d[o + 2] = 234 + (rgb[2] - 234) * 0.3;
    }
    d[o + 3] = 255;
  }

  function mmRepaintAll() {
    if (!mm.img) return;
    for (var i = 0; i < filled.length; i++) mmPaintCell(i);
    mm.dirty = true;
  }

  function mmPrepare() {
    var n = level.size;
    mm.base = document.createElement('canvas');
    mm.base.width = n;
    mm.base.height = n;
    mm.baseCtx = mm.base.getContext('2d');
    mm.img = mm.baseCtx.createImageData(n, n);
    mmRepaintAll();
    mmResize();
  }

  function mmResize() {
    if (mmHidden()) return;
    var cw = Math.max(24, Math.round(mm.wrap.clientWidth));
    var ch = Math.max(24, Math.round(mm.wrap.clientHeight || cw));
    mm.dpr = Math.min(2, window.devicePixelRatio || 1);
    mm.w = cw;
    mm.h = ch;
    mm.canvas.width = Math.round(cw * mm.dpr);
    mm.canvas.height = Math.round(ch * mm.dpr);
    mm.dirty = true;
  }

  function mmDraw() {
    if (!mm.img || !mm.w) return;
    if (mm.dirty) {
      mm.baseCtx.putImageData(mm.img, 0, 0);
      mm.dirty = false;
    }
    var c = mm.ctx;
    var n = level.size;
    c.setTransform(mm.dpr, 0, 0, mm.dpr, 0, 0);
    c.clearRect(0, 0, mm.w, mm.h);
    c.imageSmoothingEnabled = false;
    c.drawImage(mm.base, 0, 0, mm.w, mm.h);

    /* ramka widocznego fragmentu */
    var s = cam.scale;
    var bx0 = Math.max(0, -cam.x / s);
    var by0 = Math.max(0, -cam.y / s);
    var bx1 = Math.min(n, (view.w - cam.x) / s);
    var by1 = Math.min(n, (view.h - cam.y) / s);
    var kx = mm.w / n;
    var ky = mm.h / n;
    var rw = Math.max(6, (bx1 - bx0) * kx);
    var rh = Math.max(6, (by1 - by0) * ky);
    var rx = Math.min(mm.w - rw, Math.max(0, bx0 * kx));
    var ry = Math.min(mm.h - rh, Math.max(0, by0 * ky));

    c.fillStyle = 'rgba(255,138,91,0.18)';
    c.fillRect(rx, ry, rw, rh);
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(10,8,16,0.7)';
    c.strokeRect(rx + 1.5, ry + 1.5, rw - 3, rh - 3);
    c.lineWidth = 1.75;
    c.strokeStyle = '#ffffff';
    c.strokeRect(rx + 1.5, ry + 1.5, rw - 3, rh - 3);
  }

  function mmJumpTo(clientX, clientY) {
    var r = mm.canvas.getBoundingClientRect();
    var n = level.size;
    var bx = ((clientX - r.left) / Math.max(1, r.width)) * n;
    var by = ((clientY - r.top) / Math.max(1, r.height)) * n;
    bx = Math.max(0, Math.min(n, bx));
    by = Math.max(0, Math.min(n, by));
    cam.x = view.w / 2 - bx * cam.scale;
    cam.y = view.h / 2 - by * cam.scale;
    cam.autoFit = false;
    clampCam();
    requestRender();
  }

  mm.wrap.addEventListener('pointerdown', function (e) {
    if (e.target && e.target.closest && e.target.closest('.mm-bar')) return;
    e.preventDefault();
    try { mm.wrap.setPointerCapture(e.pointerId); } catch (err) { /* Safari i inne przeglądarki */ }
    mmActive = true;
    mm.wrap.classList.add('active');
    mmJumpTo(e.clientX, e.clientY);
  });

  mm.wrap.addEventListener('pointermove', function (e) {
    if (!mmActive) return;
    e.preventDefault();
    mmJumpTo(e.clientX, e.clientY);
  });

  function mmEnd() {
    mmActive = false;
    mm.wrap.classList.remove('active');
  }

  mm.wrap.addEventListener('pointerup', mmEnd);
  mm.wrap.addEventListener('pointercancel', mmEnd);
  mm.wrap.addEventListener('pointerleave', function () { if (mmActive) mmEnd(); });

  /* schowanie i pokazanie podglądu — wybór pamiętamy w przeglądarce */

  var MM_PREF_KEY = '_ui';

  function mmHidden() {
    return el.stage.classList.contains('mm-off');
  }

  function setMmVisible(visible, silent) {
    if (!visible) mmEnd();
    el.stage.classList.toggle('mm-off', !visible);
    var all = readStore();
    var ui = all[MM_PREF_KEY] || {};
    ui.mm = visible ? 1 : 0;
    all[MM_PREF_KEY] = ui;
    writeStore(all);
    if (visible) {
      mmResize();
      requestRender();
    }
    if (!silent) {
      showToast(visible ? 'Podgląd włączony' : 'Podgląd schowany — włączysz go przyciskiem mapy');
    }
  }

  function mmPrefVisible() {
    var ui = readStore()[MM_PREF_KEY];
    return !(ui && ui.mm === 0);
  }

  el.mmBar.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  el.mmHide.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  el.mmHide.addEventListener('click', function (e) {
    e.stopPropagation();
    setMmVisible(false);
  });
  el.mmShow.addEventListener('click', function () { setMmVisible(true); });

  /* przesuwanie podglądu w wybrany róg — chwytamy za uchwyt, żeby dotknięcie mapy
     nadal przenosiło widok */

  var MM_CORNERS = ['bl', 'tl', 'tr', 'br'];
  var MM_CORNER_LABEL = {
    bl: 'lewym dolnym',
    tl: 'lewym górnym',
    tr: 'prawym górnym',
    br: 'prawym dolnym'
  };
  var mmDrag = null;

  function applyMmCorner(name, silent) {
    if (MM_CORNERS.indexOf(name) < 0) name = 'bl';
    MM_CORNERS.forEach(function (c) { el.stage.classList.remove('mm-' + c); });
    el.stage.classList.add('mm-' + name);
    var all = readStore();
    var ui = all[MM_PREF_KEY] || {};
    if (ui.mmc !== name) {
      ui.mmc = name;
      all[MM_PREF_KEY] = ui;
      writeStore(all);
    }
    if (!silent) showToast('Podgląd w ' + MM_CORNER_LABEL[name] + ' rogu');
  }

  function mmPrefCorner() {
    var ui = readStore()[MM_PREF_KEY];
    return ui && MM_CORNERS.indexOf(ui.mmc) >= 0 ? ui.mmc : 'bl';
  }

  function mmDragStart(e) {
    e.preventDefault();
    e.stopPropagation();
    if (mmHidden()) return;
    var box = mm.wrap.getBoundingClientRect();
    var stage = el.stage.getBoundingClientRect();
    mmDrag = {
      id: e.pointerId,
      dx: e.clientX - box.left,
      dy: e.clientY - box.top,
      w: box.width,
      h: box.height,
      stage: stage
    };
    try { el.mmGrip.setPointerCapture(e.pointerId); } catch (err) { /* Safari i inne przeglądarki */ }
    mmEnd();
    mm.wrap.classList.add('dragging');
    el.stage.classList.add('mm-dragging');
    mm.wrap.style.left = (box.left - stage.left) + 'px';
    mm.wrap.style.top = (box.top - stage.top) + 'px';
    mm.wrap.style.right = 'auto';
    mm.wrap.style.bottom = 'auto';
    mmBarSide(box.top - stage.top);
  }

  /* pasek trzyma się tej strony podglądu, gdzie jest miejsce */
  function mmBarSide(y) {
    var below = y < 40;
    el.stage.classList.toggle('mm-bar-below', below);
    el.stage.classList.toggle('mm-bar-above', !below);
  }

  function mmDragPos(e) {
    var stage = mmDrag.stage;
    var x = e.clientX - stage.left - mmDrag.dx;
    var y = e.clientY - stage.top - mmDrag.dy;
    x = Math.max(4, Math.min(stage.width - mmDrag.w - 4, x));
    y = Math.max(4, Math.min(stage.height - mmDrag.h - 4, y));
    return { x: x, y: y };
  }

  function mmDragMove(e) {
    if (!mmDrag || e.pointerId !== mmDrag.id) return;
    e.preventDefault();
    var pos = mmDragPos(e);
    mm.wrap.style.left = pos.x + 'px';
    mm.wrap.style.top = pos.y + 'px';
    mmBarSide(pos.y);
  }

  function mmDragEnd(e) {
    if (!mmDrag) return;
    if (e && e.pointerId !== undefined && e.pointerId !== mmDrag.id) return;
    var stage = mmDrag.stage;
    var cx, cy;
    if (e && typeof e.clientX === 'number') {
      /* palec mógł puścić bez ostatniego ruchu — liczymy miejsce puszczenia */
      var pos = mmDragPos(e);
      cx = pos.x + mmDrag.w / 2;
      cy = pos.y + mmDrag.h / 2;
    } else {
      var box = mm.wrap.getBoundingClientRect();
      cx = box.left + box.width / 2 - stage.left;
      cy = box.top + box.height / 2 - stage.top;
    }
    var corner = (cy < stage.height / 2 ? 't' : 'b') + (cx < stage.width / 2 ? 'l' : 'r');
    mmDrag = null;
    mm.wrap.classList.remove('dragging');
    el.stage.classList.remove('mm-dragging');
    el.stage.classList.remove('mm-bar-below');
    el.stage.classList.remove('mm-bar-above');
    mm.wrap.style.left = '';
    mm.wrap.style.top = '';
    mm.wrap.style.right = '';
    mm.wrap.style.bottom = '';
    applyMmCorner(corner);
  }

  el.mmGrip.addEventListener('pointerdown', mmDragStart);
  el.mmGrip.addEventListener('pointermove', mmDragMove);
  el.mmGrip.addEventListener('pointerup', mmDragEnd);
  el.mmGrip.addEventListener('pointercancel', mmDragEnd);
  el.mmGrip.addEventListener('click', function (e) { e.stopPropagation(); });

  /* ------------------------------------------------------------ rysowanie */

  function requestRender() {
    needsRender = true;
    if (!requestRender.scheduled) {
      requestRender.scheduled = true;
      requestAnimationFrame(function () {
        requestRender.scheduled = false;
        if (needsRender) render();
      });
    }
  }

  function render() {
    needsRender = false;
    mmDraw();
    var n = level.size;
    var s = cam.scale;
    var now = performance.now();

    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);

    var boardX = cam.x, boardY = cam.y;
    var boardW = n * s;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = PAPER;
    ctx.fillRect(boardX, boardY, boardW, boardW);
    ctx.restore();

    var x0 = Math.max(0, Math.floor(-boardX / s));
    var x1 = Math.min(n - 1, Math.floor((view.w - boardX) / s));
    var y0 = Math.max(0, Math.floor(-boardY / s));
    var y1 = Math.min(n - 1, Math.floor((view.h - boardY) / s));
    if (x1 < x0 || y1 < y0) { return; }

    var sel = level.palette[selected];
    var hlColor = 'rgba(' + Math.round(sel[0]) + ',' + Math.round(sel[1]) + ',' + Math.round(sel[2]) + ',0.28)';
    var selHex = hexStr(sel);

    var y, x, i, type, col, runType, runCol, runFrom, cellX, cellY, w, cidx;

    for (y = y0; y <= y1; y++) {
      runType = 0; runCol = -1; runFrom = x0;
      for (x = x0; x <= x1 + 1; x++) {
        type = 0; col = -1;
        if (x <= x1) {
          i = y * n + x;
          if (filled[i]) { type = 3; col = level.cells[i]; }
          else if (level.cells[i] === selected) type = 2;
          else type = 1;
        }
        if (type !== runType || col !== runCol) {
          if (runType === 2 || runType === 3) {
            ctx.fillStyle = runType === 2 ? hlColor : hexStr(level.palette[runCol]);
            ctx.fillRect(boardX + runFrom * s, boardY + y * s, (x - runFrom) * s + 0.5, s + 0.5);
          }
          runType = type; runCol = col; runFrom = x;
        }
      }
    }

    /* kropki na polach wybranego koloru — widać je też z oddalenia */
    if (s >= 4 && s < 13) {
      ctx.fillStyle = selHex;
      var dot = Math.max(1.5, s * 0.34);
      for (y = y0; y <= y1; y++) {
        for (x = x0; x <= x1; x++) {
          i = y * n + x;
          if (filled[i] || level.cells[i] !== selected) continue;
          ctx.fillRect(boardX + (x + 0.5) * s - dot / 2, boardY + (y + 0.5) * s - dot / 2, dot, dot);
        }
      }
    }

    /* siatka */
    if (s >= 5) {
      ctx.strokeStyle = s >= 10 ? 'rgba(38,30,50,0.13)' : 'rgba(38,30,50,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (x = x0; x <= x1 + 1; x++) {
        var lx = Math.round(boardX + x * s) + 0.5;
        ctx.moveTo(lx, boardY + y0 * s);
        ctx.lineTo(lx, boardY + (y1 + 1) * s);
      }
      for (y = y0; y <= y1 + 1; y++) {
        var ly = Math.round(boardY + y * s) + 0.5;
        ctx.moveTo(boardX + x0 * s, ly);
        ctx.lineTo(boardX + (x1 + 1) * s, ly);
      }
      ctx.stroke();
    }

    /* numery */
    if (s >= 13) {
      var fs = level.palette.length > 9 ? Math.round(s * 0.46) : Math.round(s * 0.52);
      ctx.font = '800 ' + fs + 'px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      /* jasna otoczka — cyfry zostają czytelne na każdym kolorze pola */
      var halo = fs >= 9;
      var haloW = Math.max(1.5, fs * 0.2);
      for (y = y0; y <= y1; y++) {
        for (x = x0; x <= x1; x++) {
          i = y * n + x;
          if (filled[i]) continue;
          cidx = level.cells[i];
          var tx = boardX + (x + 0.5) * s;
          var ty = Math.round(boardY + (y + 0.5) * s + s * 0.03) + 0.5;
          var label = String(cidx + 1);
          if (halo) {
            ctx.lineWidth = haloW;
            ctx.strokeStyle = 'rgba(247,243,234,0.8)';
            ctx.strokeText(label, tx, ty);
          }
          ctx.fillStyle = cidx === selected ? 'rgba(26,18,36,0.95)' : 'rgba(52,44,66,0.72)';
          ctx.fillText(label, tx, ty);
        }
      }
    }

    /* podpowiedź */
    if (hintCell >= 0 && now - hintAt < 2600) {
      var hx = hintCell % n, hy = (hintCell / n) | 0;
      var pulse = 0.5 + 0.5 * Math.sin(now / 130);
      ctx.strokeStyle = 'rgba(255,138,91,' + (0.45 + 0.55 * pulse) + ')';
      ctx.lineWidth = Math.max(2, s * 0.16);
      ctx.strokeRect(boardX + hx * s + 1, boardY + hy * s + 1, s - 2, s - 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(boardX + hx * s + 0.75, boardY + hy * s + 0.75, s - 1.5, s - 1.5);
      animUntil = Math.max(animUntil, hintAt + 2600);
    }

    if (now < animUntil) {
      needsRender = true;
      requestAnimationFrame(function () { if (needsRender) render(); });
    }
  }

  /* ------------------------------------------------------------ HUD */

  function updateHud() {
    var total = filled.length;
    var doneCount = 0;
    for (var i = 0; i < total; i++) if (filled[i]) doneCount++;
    var pct = total ? Math.round((doneCount / total) * 100) : 0;
    el.bar.style.width = pct + '%';
    el.progressLabel.textContent = pct + '%';
    el.title.textContent = level.name;
    var coloursLeft = 0;
    for (var c = 0; c < remaining.length; c++) if (remaining[c] > 0) coloursLeft++;
    el.sub.textContent = level.size + '×' + level.size + ' · ' + coloursLeft + ' kolorów do końca · ' +
      doneCount + '/' + total + ' pól · ' + formatTime(currentElapsed());
    el.undoBtn.disabled = undoStack.length === 0;
  }

  function updateTimer() {
    el.sub.textContent = level.size + '×' + level.size + ' · ' +
      countColoursLeft() + ' kolorów do końca · ' + countFilled() + '/' + filled.length +
      ' pól · ' + formatTime(currentElapsed());
  }

  function countFilled() {
    var c = 0;
    for (var i = 0; i < filled.length; i++) if (filled[i]) c++;
    return c;
  }

  function countColoursLeft() {
    var c = 0;
    for (var i = 0; i < remaining.length; i++) if (remaining[i] > 0) c++;
    return c;
  }

  function buildPaletteUI() {
    el.palette.innerHTML = '';
    level.palette.forEach(function (rgb, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sw';
      btn.setAttribute('aria-label', 'Kolor numer ' + (i + 1));
      var ring = document.createElement('span');
      ring.className = 'ring';
      var dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = hexStr(rgb);
      dot.style.color = textOn(rgb);
      dot.textContent = String(i + 1);
      ring.appendChild(dot);
      var check = document.createElement('span');
      check.className = 'check';
      check.textContent = '✓';
      btn.appendChild(ring);
      btn.appendChild(check);
      btn.addEventListener('click', function () {
        selectColour(i, true);
        var el2 = btn;
        el2.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      });
      el.palette.appendChild(btn);
    });
    refreshPalette();
  }

  function refreshPalette() {
    var kids = el.palette.children;
    for (var i = 0; i < kids.length; i++) {
      var btn = kids[i];
      var total = totals[i];
      var left = remaining[i];
      var p = total ? left / total : 0;
      btn.style.setProperty('--p', String(p));
      btn.classList.toggle('selected', i === selected);
      btn.classList.toggle('done', left === 0);
    }
  }

  function selectColour(i, announce) {
    if (i < 0 || i >= level.palette.length) return;
    selected = i;
    refreshPalette();
    requestRender();
    if (announce && remaining[i] > 0) {
      showHintText('Kolor ' + (i + 1) + ' · zostało ' + remaining[i] + ' pól');
    }
  }

  function showHintText(msg) {
    el.hintText.textContent = msg;
  }

  var toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 1700);
  }

  /* ------------------------------------------------------------ malowanie */

  function pointFromEvent(e) {
    var r = el.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function cellAtPoint(p) {
    var n = level.size;
    var cx = Math.floor((p.x - cam.x) / cam.scale);
    var cy = Math.floor((p.y - cam.y) / cam.scale);
    if (cx < 0 || cy < 0 || cx >= n || cy >= n) return -1;
    return cy * n + cx;
  }

  function paintOne(i, isFirst) {
    if (i < 0 || filled[i]) return false;
    var need = level.cells[i];
    if (need !== selected) {
      if (isFirst) {
        showToast('To pole ma numer ' + (need + 1) + ' — wybierz ten kolor na dole');
      }
      return false;
    }
    filled[i] = 1;
    remaining[selected]--;
    mmPaintCell(i);
    mm.dirty = true;
    return true;
  }

  function lineCells(a, b, cb) {
    var n = level.size;
    var ax = a % n, ay = (a / n) | 0;
    var bx = b % n, by = (b / n) | 0;
    var dx = Math.abs(bx - ax), dy = Math.abs(by - ay);
    var sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1;
    var err = dx - dy;
    var guard = 0;
    while (guard++ < 4000) {
      cb(ay * n + ax);
      if (ax === bx && ay === by) break;
      var e2 = 2 * err;
      if (e2 > -dy) { err -= dy; ax += sx; }
      if (e2 < dx) { err += dx; ay += sy; }
    }
  }

  var pointers = new Map();
  var painting = false;
  var strokeCells = null;
  var lastCell = -1;
  var panning = null;
  var pinch = null;
  var touchPan = null;
  var panMode = true; /* na ekranie dotykowym: jeden palec przesuwa, dotknięcie maluje */

  function snapshotPointers() {
    var pts = [];
    pointers.forEach(function (pValue, id) { pts.push({ id: id, p: pValue }); });
    return pts;
  }

  function startPinch() {
    var pts = snapshotPointers();
    if (pts.length < 2) return;
    var a = pts[0].p, b = pts[1].p;
    pinch = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      scale: cam.scale,
      cam: { x: cam.x, y: cam.y }
    };
  }

  function updatePinch() {
    var pts = snapshotPointers();
    if (pts.length < 2 || !pinch) return;
    var a = pts[0].p, b = pts[1].p;
    var dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    var mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    var fit = fitScale();
    var next = Math.max(fit * 0.85, Math.min(fit * 16, pinch.scale * (dist / pinch.dist)));
    var k = next / pinch.scale;
    cam.scale = next;
    cam.x = mid.x - (pinch.mid.x - pinch.cam.x) * k;
    cam.y = mid.y - (pinch.mid.y - pinch.cam.y) * k;
    cam.autoFit = false;
    clampCam();
    requestRender();
  }

  function endStroke() {
    if (strokeCells && strokeCells.length) {
      undoStack.push(strokeCells);
      if (undoStack.length > 60) undoStack.shift();
      moves++;
      var justFinished = remaining[selected] === 0;
      refreshPalette();
      if (justFinished) {
        var next = -1;
        for (var c = 0; c < remaining.length; c++) {
          if (remaining[c] > 0) { next = c; break; }
        }
        if (next >= 0) {
          selectColour(next, false);
          showHintText('Kolor ' + (selected + 1) + ' gotowy → następny: ' + (next + 1));
        }
      }
      saveSoon();
    }
    strokeCells = null;
    painting = false;
    lastCell = -1;
    updateHud();
    requestRender();
    if (isComplete()) finish();
  }

  function isComplete() {
    for (var i = 0; i < remaining.length; i++) if (remaining[i] > 0) return false;
    return true;
  }

  /* jeden palec: przesuwanie obrazka, a krótkie dotknięcie maluje pole */

  var PAN_TITLE_MOVE = 'Jeden palec przesuwa obrazek, dotknięcie maluje pole';
  var PAN_TITLE_PAINT = 'Przesunięcie palcem maluje pola';

  function revealPanBtn() {
    if (!el.panBtn || !el.panBtn.hidden) return;
    el.panBtn.hidden = false;
  }

  /* tryb jednego palca pamiętamy w przeglądarce */
  function applyPanPref() {
    var ui = readStore()[MM_PREF_KEY] || {};
    if (ui.pm === 0 || ui.pm === 1) panMode = ui.pm === 1;
  }

  function savePanPref() {
    var all = readStore();
    var ui = all[MM_PREF_KEY] || {};
    ui.pm = panMode ? 1 : 0;
    all[MM_PREF_KEY] = ui;
    writeStore(all);
  }

  function updatePanBtn() {
    if (!el.panBtn) return;
    var title = panMode ? PAN_TITLE_MOVE : PAN_TITLE_PAINT;
    el.panBtn.textContent = panMode ? '✋' : '✏️';
    el.panBtn.title = title;
    el.panBtn.setAttribute('aria-label', title);
  }

  function tapPaint(idx) {
    if (idx < 0) return;
    painting = true;
    strokeCells = [];
    lastCell = idx;
    if (paintOne(idx, true)) strokeCells.push(idx);
    endStroke();
  }

  el.canvas.addEventListener('pointerdown', function (e) {
    try { el.canvas.setPointerCapture(e.pointerId); } catch (err) { /* Safari i inne przeglądarki */ }
    pointers.set(e.pointerId, pointFromEvent(e));

    if (pointers.size >= 2) {
      touchPan = null;
      if (painting && strokeCells && strokeCells.length) {
        /* zakończ pociągnięcie, ale nie licz ruchu dwa razy */
        undoStack.push(strokeCells);
        moves++;
        strokeCells = null;
        painting = false;
        refreshPalette();
        saveSoon();
        updateHud();
      }
      painting = false;
      startPinch();
      return;
    }

    var p = pointFromEvent(e);
    var wantsPan = e.button === 1 || e.button === 2 || e.shiftKey || e.altKey;
    if (wantsPan) {
      panning = { start: p, cam: { x: cam.x, y: cam.y } };
      return;
    }

    if (e.button !== undefined && e.button > 0) return;

    if (e.pointerType === 'touch') {
      revealPanBtn();
      if (panMode) {
        touchPan = {
          id: e.pointerId,
          start: p,
          cam: { x: cam.x, y: cam.y },
          cell: cellAtPoint(p),
          moved: false,
          t: performance.now()
        };
        return;
      }
    }

    var idx = cellAtPoint(p);
    painting = true;
    strokeCells = [];
    lastCell = -1;
    if (idx >= 0) {
      if (paintOne(idx, true)) strokeCells.push(idx);
      lastCell = idx;
      refreshPalette();
      requestRender();
    }
  });

  el.canvas.addEventListener('pointermove', function (e) {
    if (!pointers.has(e.pointerId)) return;
    var p = pointFromEvent(e);
    pointers.set(e.pointerId, p);

    if (touchPan && touchPan.id === e.pointerId) {
      var tdx = p.x - touchPan.start.x;
      var tdy = p.y - touchPan.start.y;
      if (!touchPan.moved && tdx * tdx + tdy * tdy > 64) touchPan.moved = true;
      if (touchPan.moved) {
        cam.x = touchPan.cam.x + tdx;
        cam.y = touchPan.cam.y + tdy;
        cam.autoFit = false;
        clampCam();
        requestRender();
      }
      return;
    }

    if (pointers.size >= 2) { updatePinch(); return; }

    if (panning) {
      cam.x = panning.cam.x + (p.x - panning.start.x);
      cam.y = panning.cam.y + (p.y - panning.start.y);
      cam.autoFit = false;
      clampCam();
      requestRender();
      return;
    }

    if (!painting) return;
    var idx = cellAtPoint(p);
    if (idx < 0 || idx === lastCell) return;
    var stroke = strokeCells;
    var from = lastCell;
    if (from >= 0) {
      lineCells(from, idx, function (cell) {
        if (paintOne(cell, false)) stroke.push(cell);
      });
    } else if (paintOne(idx, false)) {
      stroke.push(idx);
    }
    lastCell = idx;
    refreshPalette();
    requestRender();
  });

  function releasePointer(e) {
    if (touchPan && touchPan.id === e.pointerId) {
      var wasTap = !touchPan.moved && performance.now() - touchPan.t < 700 && e.type === 'pointerup';
      var tapped = touchPan.cell;
      touchPan = null;
      if (wasTap && pointers.size <= 1) tapPaint(tapped);
    }
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) {
      if (panning) panning = null;
      if (painting) endStroke();
    }
    if (pointers.size === 1 && !painting) {
      /* pozwól kontynuować przesuwanie pozostałym palcem */
      var only = snapshotPointers()[0];
      if (only) panning = { start: only.p, cam: { x: cam.x, y: cam.y } };
      pinch = null;
    }
  }

  el.canvas.addEventListener('pointerup', releasePointer);
  el.canvas.addEventListener('pointercancel', releasePointer);
  el.canvas.addEventListener('pointerleave', function (e) {
    if (pointers.has(e.pointerId) && pointers.size >= 1 && e.buttons === 0) releasePointer(e);
  });
  el.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  el.canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    var p = pointFromEvent(e);
    var factor = Math.exp(-e.deltaY * 0.0016);
    zoomAt(p.x, p.y, factor);
  }, { passive: false });

  /* ------------------------------------------------------------ przyciski */

  el.undoBtn.addEventListener('click', function () {
    var stroke = undoStack.pop();
    if (!stroke) return;
    stroke.forEach(function (i) {
      if (!filled[i]) return;
      filled[i] = 0;
      remaining[level.cells[i]]++;
      mmPaintCell(i);
    });
    mm.dirty = true;
    moves = Math.max(0, moves - 1);
    refreshPalette();
    updateHud();
    requestRender();
    saveSoon();
  });

  el.hintBtn.addEventListener('click', function () {
    var n = level.size;
    var best = -1, bestDist = Infinity;
    var centreX = (view.w / 2 - cam.x) / cam.scale;
    var centreY = (view.h / 2 - cam.y) / cam.scale;
    if (remaining[selected] === 0) {
      for (var c = 0; c < remaining.length; c++) {
        if (remaining[c] > 0) { selectColour(c, false); break; }
      }
    }
    for (var i = 0; i < filled.length; i++) {
      if (filled[i] || level.cells[i] !== selected) continue;
      var cx = (i % n) + 0.5, cy = ((i / n) | 0) + 0.5;
      var d = (cx - centreX) * (cx - centreX) + (cy - centreY) * (cy - centreY);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    if (best < 0) {
      showToast('Ten kolor jest już skończony');
      return;
    }
    hintCell = best;
    hintAt = performance.now();
    /* dosuń widok, jeśli pole jest poza ekranem */
    var n2 = level.size;
    var hx = best % n2, hy = (best / n2) | 0;
    var px = cam.x + (hx + 0.5) * cam.scale;
    var py = cam.y + (hy + 0.5) * cam.scale;
    var margin = 60;
    if (px < margin || px > view.w - margin || py < margin || py > view.h - margin) {
      cam.x = view.w / 2 - (hx + 0.5) * cam.scale;
      cam.y = view.h / 2 - (hy + 0.5) * cam.scale;
      cam.autoFit = false;
      clampCam();
    }
    if (remaining[selected] > 1) {
      showHintText('Podpowiedź: szukaj numeru ' + (selected + 1) + ' (zostało ' + remaining[selected] + ')');
    }
    requestRender();
  });

  el.zoomIn.addEventListener('click', function () { zoomAt(view.w / 2, view.h / 2, 1.35); });
  el.zoomOut.addEventListener('click', function () { zoomAt(view.w / 2, view.h / 2, 1 / 1.35); });
  el.fitBtn.addEventListener('click', function () {
    centerFit();
    requestRender();
  });

  if (el.panBtn) {
    applyPanPref();
    updatePanBtn();
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) el.panBtn.hidden = false;
    el.panBtn.addEventListener('click', function () {
      panMode = !panMode;
      savePanPref();
      updatePanBtn();
      showToast(panMode ? 'Jeden palec przesuwa obrazek — dotknięcie maluje pole'
        : 'Przesunięcie palcem maluje pola');
    });
  }

  el.resetBtn.addEventListener('click', function () {
    if (!confirm('Wyczyścić cały obraz i zacząć od nowa?')) return;
    filled.fill(0);
    for (var i = 0; i < totals.length; i++) remaining[i] = totals[i];
    mmRepaintAll();
    undoStack = [];
    moves = 0;
    elapsed = 0;
    sessionStart = Date.now();
    selected = 0;
    hintCell = -1;
    refreshPalette();
    updateHud();
    requestRender();
    saveSoon();
    showToast('Obraz wyczyszczony');
  });

  /* ------------------------------------------------------------ wygrywanie */

  var finishedFlag = false;

  function finish() {
    if (finishedFlag) return;
    finishedFlag = true;
    saveNow();
    el.winStats.textContent = 'Czas: ' + formatTime(currentElapsed()) + ' · Ruchy: ' + moves +
      ' · ' + filled.length + ' pól';
    el.win.classList.remove('hidden');
  }

  el.winClose.addEventListener('click', function () { el.win.classList.add('hidden'); });
  el.againBtn.addEventListener('click', function () {
    el.win.classList.add('hidden');
    el.resetBtn.click();
  });
  el.nextBtn.addEventListener('click', function () {
    el.win.classList.add('hidden');
    loadLevel((levelIndex + 1) % LEVELS.length);
  });

  /* ------------------------------------------------------------ obrazki */

  function thumbURL(lv, bits) {
    var size = lv.size;
    var S = 120;
    var src = document.createElement('canvas');
    src.width = size; src.height = size;
    var sg = src.getContext('2d');
    var img = sg.createImageData(size, size);
    var d = img.data;
    var i, o, rgb;
    /* delikatny podgląd całości; pomalowane pola w pełnym kolorze */
    for (i = 0; i < bits.length; i++) {
      rgb = lv.palette[lv.cells[i]];
      o = i * 4;
      if (bits[i]) {
        d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2];
      } else {
        d[o] = 247 + (rgb[0] - 247) * 0.22;
        d[o + 1] = 243 + (rgb[1] - 243) * 0.22;
        d[o + 2] = 234 + (rgb[2] - 234) * 0.22;
      }
      d[o + 3] = 255;
    }
    sg.putImageData(img, 0, 0);
    var out = document.createElement('canvas');
    out.width = S; out.height = S;
    var g = out.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0, S, S);
    return out.toDataURL();
  }

  function bitsFromRecord(lv, rec) {
    if (!rec || !rec.f) return new Uint8Array(lv.size * lv.size);
    return decodeBits(rec.f, lv.size * lv.size);
  }

  function percentOf(lv, bits) {
    var c = 0;
    for (var i = 0; i < bits.length; i++) if (bits[i]) c++;
    return bits.length ? (c / bits.length) * 100 : 0;
  }

  function groupHead(text) {
    var h = document.createElement('div');
    h.className = 'grid-head';
    h.textContent = text;
    return h;
  }

  function makeCard(lv) {
    var all = readStore();
    var rec = all[lv.id];
    var bits = bitsFromRecord(lv, rec);
    var pct = percentOf(lv, bits);

    var card = document.createElement('div');
    card.className = 'card' + (lv === level ? ' active' : '') + (lv.custom ? ' card-custom' : '');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');

    var img = document.createElement('img');
    img.className = 'thumb';
    img.alt = '';
    img.src = thumbURL(lv, bits);

    var body = document.createElement('span');
    body.className = 'card-body';
    body.innerHTML = '<b></b><small>' + lv.size + '×' + lv.size + ' · ' + lv.palette.length +
      ' kolorów' + (rec && rec.done ? ' · ukończony' : '') + '</small>' +
      '<span class="card-bar"><i style="width:' + Math.round(pct) + '%"></i></span>';
    body.querySelector('b').textContent = lv.name;

    var pctEl = document.createElement('span');
    pctEl.className = 'card-pct';
    pctEl.textContent = Math.round(pct) + '%';

    card.appendChild(img);
    card.appendChild(body);
    card.appendChild(pctEl);

    function open() {
      closeLevels();
      loadLevel(LEVELS.indexOf(lv));
    }
    card.addEventListener('click', open);
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });

    if (lv.custom) {
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'card-del';
      del.setAttribute('aria-label', 'Usuń zdjęcie z biblioteki');
      del.title = 'Usuń z biblioteki';
      del.textContent = '×';
      del.addEventListener('click', function (e) {
        e.stopPropagation();
        removeCustomLevel(lv);
      });
      card.appendChild(del);
    }

    return card;
  }

  function renderCards() {
    el.levelGrid.innerHTML = '';
    var mine = LEVELS.filter(function (lv) { return lv.custom; });

    el.levelGrid.appendChild(groupHead('Wbudowane obrazki'));
    LEVELS.filter(function (lv) { return !lv.custom; }).forEach(function (lv) {
      el.levelGrid.appendChild(makeCard(lv));
    });

    el.levelGrid.appendChild(groupHead(mine.length ? 'Twoje zdjęcia (' + mine.length + ')' : 'Twoje zdjęcia'));
    if (!mine.length) {
      var empty = document.createElement('p');
      empty.className = 'grid-empty';
      empty.textContent = 'Nie masz jeszcze własnych zdjęć. Dodaj zdjęcie przyciskiem powyżej.';
      el.levelGrid.appendChild(empty);
    } else {
      mine.forEach(function (lv) { el.levelGrid.appendChild(makeCard(lv)); });
    }
  }

  function removeCustomLevel(lv) {
    if (!confirm('Usunąć „' + lv.name + '” z biblioteki? Postęp tego obrazka też zniknie.')) return;
    var idx = LEVELS.indexOf(lv);
    if (idx < 0) return;
    LEVELS.splice(idx, 1);
    var all = readStore();
    if (all[lv.id]) { delete all[lv.id]; writeStore(all); }
    storeCustomLevels();
    if (lv === level) {
      loadLevel(0);
    } else if (idx < levelIndex) {
      levelIndex--;
    }
    renderCards();
    showToast('Zdjęcie usunięte');
  }

  /* ------------------------------------------------------------ dodawanie zdjęć */

  function nameFromFile(name) {
    var base = String(name || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    if (!base) return 'Moje zdjęcie';
    return base.length > 32 ? base.slice(0, 32) + '…' : base;
  }

  function uniqueName(name) {
    var taken = {};
    LEVELS.forEach(function (lv) { taken[lv.name] = true; });
    if (!taken[name]) return name;
    var k = 2;
    while (taken[name + ' ' + k]) k++;
    return name + ' ' + k;
  }

  function newLevelId() {
    return 'photo-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function importPhotos(files) {
    var list = files.slice(0);
    if (!list.length) return;
    if (!window.PixelPhoto) {
      showToast('Nie można przetworzyć zdjęć w tej przeglądarce');
      return;
    }
    var mine = LEVELS.filter(function (lv) { return lv.custom; }).length;
    if (mine + list.length > MAX_PHOTOS) {
      showToast('Możesz mieć do ' + MAX_PHOTOS + ' zdjęć. Usuń stare i spróbuj znowu.');
      return;
    }

    var made = [], failed = 0;
    var colors = parseInt(el.photoColors.value, 10) || PHOTO_COLORS;
    var size = parseInt(el.photoSize.value, 10) || PHOTO_SIZE;
    el.addPhoto.disabled = true;

    function next(i) {
      if (i >= list.length) {
        el.addPhoto.disabled = false;
        el.addPhoto.textContent = '+ Dodaj zdjęcie';
        finishImport(made, failed);
        return;
      }
      el.addPhoto.textContent = 'Przetwarzam ' + (i + 1) + ' / ' + list.length + '…';
      var file = list[i];
      window.PixelPhoto.toLevel(file, {
        size: size,
        colors: colors,
        name: nameFromFile(file.name),
        id: newLevelId()
      }).then(function (lv) {
        lv.name = uniqueName(lv.name);
        LEVELS.push(lv);
        made.push(lv);
        next(i + 1);
      }, function () {
        failed++;
        next(i + 1);
      });
    }
    next(0);
  }

  function finishImport(made, failed) {
    if (!made.length) {
      showToast(failed ? 'Nie udało się odczytać zdjęcia. Spróbuj JPG albo PNG.' : 'Nie wybrano zdjęcia');
      return;
    }
    var stored = storeCustomLevels();
    renderCards();
    closeLevels();
    loadLevel(LEVELS.indexOf(made[0]));
    if (!stored) {
      showToast('Brak miejsca na zapis — obrazek zostanie do zamknięcia karty');
      return;
    }
    showToast(made.length === 1 ? 'Zdjęcie zamienione na obrazek' :
      'Dodano ' + made.length + ' obrazków' + (failed ? ', ' + failed + ' się nie udało' : ''));
  }

  el.addPhoto.addEventListener('click', function () { el.photoInput.click(); });
  el.photoInput.addEventListener('change', function () {
    var files = Array.prototype.slice.call(el.photoInput.files || []);
    el.photoInput.value = '';
    if (files.length) importPhotos(files);
  });

  /* wybór kolorów i rozmiaru pola pamiętamy w przeglądarce */

  var PHOTO_COLORS_ALLOWED = [16, 24, 32, 40];
  var PHOTO_SIZES_ALLOWED = [64, 80, 96, 128];

  function savePhotoPrefs() {
    var all = readStore();
    var ui = all[MM_PREF_KEY] || {};
    ui.pc = parseInt(el.photoColors.value, 10);
    ui.ps = parseInt(el.photoSize.value, 10);
    all[MM_PREF_KEY] = ui;
    writeStore(all);
  }

  function applyPhotoPrefs() {
    var ui = readStore()[MM_PREF_KEY] || {};
    if (PHOTO_COLORS_ALLOWED.indexOf(ui.pc) >= 0) el.photoColors.value = String(ui.pc);
    if (PHOTO_SIZES_ALLOWED.indexOf(ui.ps) >= 0) el.photoSize.value = String(ui.ps);
  }

  el.photoColors.addEventListener('change', savePhotoPrefs);
  el.photoSize.addEventListener('change', savePhotoPrefs);

  function openLevels() {
    renderCards();
    el.modal.classList.remove('hidden');
  }

  function closeLevels() {
    el.modal.classList.add('hidden');
    saveNow();
  }

  el.levelsBtn.addEventListener('click', openLevels);
  el.closeModal.addEventListener('click', closeLevels);
  el.modal.addEventListener('click', function (e) {
    if (e.target === el.modal) closeLevels();
  });

  /* ------------------------------------------------------------ link */

  function shareUrl() {
    return location.origin + location.pathname + '?o=' + level.id;
  }

  function syncUrl() {
    try {
      history.replaceState(null, '', location.pathname + '?o=' + level.id);
    } catch (e) { /* otwarte z pliku */ }
  }

  function levelFromUrl() {
    var m = /[?&]o=([^&#]*)/.exec(location.search);
    if (!m) return -1;
    var id = decodeURIComponent(m[1]);
    for (var i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === id) return i;
    return -1;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      document.body.removeChild(ta);
      if (ok) resolve(); else reject(new Error('copy'));
    });
  }

  el.shareBtn.addEventListener('click', function () {
    var url = shareUrl();
    var data = {
      title: 'Pikselowe kolorowanki',
      text: 'Pomaluj obrazek po numerach: ' + level.name,
      url: url
    };
    if (navigator.share) {
      navigator.share(data).catch(function () { /* użytkownik anulował */ });
      return;
    }
    copyText(url).then(function () {
      showToast('Link skopiowany. Wklej go, komu chcesz.');
    }, function () {
      showToast('Skopiuj link z paska adresu.');
    });
  });

  /* ------------------------------------------------------------ start */

  function recompute() {
    var n = level.size;
    totals = new Int32Array(level.palette.length);
    for (var i = 0; i < level.cells.length; i++) totals[level.cells[i]]++;
    remaining = new Int32Array(totals.length);
    for (var j = 0; j < totals.length; j++) remaining[j] = totals[j];
    for (var k = 0; k < filled.length; k++) {
      if (filled[k]) remaining[level.cells[k]]--;
    }
    for (var r = 0; r < remaining.length; r++) if (remaining[r] < 0) remaining[r] = 0;
  }

  function loadLevel(index) {
    levelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
    level = LEVELS[levelIndex];
    var n = level.size;
    var all = readStore();
    var rec = all[level.id];

    filled = new Uint8Array(n * n);
    if (rec && rec.f) {
      var bits = decodeBits(rec.f, n * n);
      for (var i = 0; i < bits.length; i++) filled[i] = bits[i] ? 1 : 0;
    }
    moves = rec && typeof rec.m === 'number' ? rec.m : 0;
    elapsed = rec && typeof rec.t === 'number' ? rec.t : 0;
    sessionStart = Date.now();
    undoStack = [];
    hintCell = -1;
    finishedFlag = false;
    el.win.classList.add('hidden');

    recompute();
    mmPrepare();

    selected = 0;
    for (var c = 0; c < remaining.length; c++) {
      if (remaining[c] > 0) { selected = c; break; }
    }

    buildPaletteUI();
    showHintText('Wybierz kolor, potem dotykaj pól z tym numerem');
    resize();
    centerFit();
    /* całe pole jest za drobne do dotykania i nie widać numerów — startujemy bliżej,
       tak żeby cyfry miały co najmniej ~10 px wysokości (przy wielu kolorach jeszcze bliżej) */
    var startScale = level.palette.length > 9 ? 24 : 20;
    if (cam.scale < startScale) {
      cam.scale = startScale;
      cam.autoFit = false;
      cam.x = view.w / 2 - (level.size * cam.scale) / 2;
      cam.y = view.h / 2 - (level.size * cam.scale) / 2;
      clampCam();
    }
    updateHud();
    requestRender();
    syncUrl();

    if (isComplete()) finishedFlag = true;
  }

  function resize() {
    var rect = el.stage.getBoundingClientRect();
    view.dpr = Math.min(3, window.devicePixelRatio || 1);
    view.w = Math.max(1, Math.round(rect.width));
    view.h = Math.max(1, Math.round(rect.height));
    el.canvas.width = Math.round(view.w * view.dpr);
    el.canvas.height = Math.round(view.h * view.dpr);
    if (cam.autoFit) centerFit();
    else clampCam();
    mmResize();
    requestRender();
  }

  if (window.ResizeObserver) {
    new ResizeObserver(function () { resize(); }).observe(el.stage);
  }
  window.addEventListener('orientationchange', function () {
    setTimeout(resize, 220);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeLevels(); el.win.classList.add('hidden'); return; }
    if (e.target && /input|textarea/i.test(e.target.tagName)) return;
    var step = 60;
    if (e.key === 'u' || e.key === 'U') { el.undoBtn.click(); }
    else if (e.key === 'h' || e.key === 'H') { el.hintBtn.click(); }
    else if (e.key === '+' || e.key === '=') { el.zoomIn.click(); }
    else if (e.key === '-' || e.key === '_') { el.zoomOut.click(); }
    else if (e.key === '0') { el.fitBtn.click(); }
    else if (e.key === 'm' || e.key === 'M') { setMmVisible(mmHidden()); }
    else if (e.key === 'ArrowLeft') { cam.x += step; cam.autoFit = false; clampCam(); requestRender(); }
    else if (e.key === 'ArrowRight') { cam.x -= step; cam.autoFit = false; clampCam(); requestRender(); }
    else if (e.key === 'ArrowUp') { cam.y += step; cam.autoFit = false; clampCam(); requestRender(); }
    else if (e.key === 'ArrowDown') { cam.y -= step; cam.autoFit = false; clampCam(); requestRender(); }
    else if (/^[1-9]$/.test(e.key)) {
      var idx = parseInt(e.key, 10) - 1;
      if (idx < level.palette.length) selectColour(idx, true);
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) saveNow();
    else requestRender();
  });
  window.addEventListener('beforeunload', saveNow);

  timerId = setInterval(function () {
    if (!document.hidden) updateTimer();
  }, 1000);

  loadCustomLevels();
  applyPhotoPrefs();
  applyMmCorner(mmPrefCorner(), true);
  setMmVisible(mmPrefVisible(), true);
  loadLevel(Math.max(0, levelFromUrl()));
})();
