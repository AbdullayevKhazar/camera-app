// Inlined into the existing standalone viewer. Only IDs and review annotations persist.
export function createReview(
  win,
  {
    $,
    canvases,
    labels,
    groups,
    recipes,
    collections,
    collectionOf,
    source,
    stage,
    render,
    cancel,
    status,
    view,
    setMode,
    selectRight,
  },
) {
  const { document, URL, Blob } = win;
  const key = 'frame.lut-review.v1';
  const cards = [...$('choices').children];
  const ids = new Set(recipes.filter(Boolean).map((r) => r.id));
  const decisions = [...$('decision').options].map((o) => o.value);
  let all = true,
    favorites = false,
    current = 0,
    visible = [],
    records = new Map();
  const active = () => recipes[current - 1]?.id;
  const empty = () => ({ decision: decisions[0], favorite: false, note: '' });
  function parse(text) {
    const obj = JSON.parse(text);
    if (obj.version !== 1 || !Array.isArray(obj.profiles) || obj.profiles.length > ids.size)
      throw Error();
    const next = new Map();
    for (const row of obj.profiles) {
      const { id, decision, favorite, note } = row;
      if (
        !ids.has(id) ||
        next.has(id) ||
        !decisions.includes(decision) ||
        typeof favorite !== 'boolean' ||
        typeof note !== 'string' ||
        note.length > 400
      )
        throw Error();
      next.set(id, { decision, favorite, note });
    }
    return next;
  }
  const serialize = () =>
    JSON.stringify(
      { version: 1, profiles: [...records].map(([id, value]) => ({ id, ...value })) },
      null,
      2,
    );
  const message = (s) => ($('saveStatus').textContent = s);
  try {
    const text = win.localStorage.getItem(key);
    if (text) records = parse(text);
    message('Reviews saved locally when available. Export a backup before moving this file.');
  } catch {
    message('Local reviews unavailable. Use JSON export to keep decisions.');
  }
  function save(imported = false) {
    try {
      win.localStorage.setItem(key, serialize());
      message(
        (imported ? 'Imported and saved' : 'Saved locally') +
          ' · ' +
          records.size +
          ' profile records',
      );
    } catch {
      message('Session only. Export review JSON to keep changes.');
    }
  }
  for (const group of new Set(groups)) $('filter').add(new win.Option(group, group));
  function refresh() {
    const query = $('search').value.trim().toLowerCase();
    const filter = $('filter').value;
    const group = collectionOf(current);
    for (const b of collections)
      b.setAttribute('aria-pressed', all ? b.id === 'all' : b.textContent === group);
    $('choices').classList.toggle('all', all);
    visible = [];
    let count = 0;
    for (const b of cards) {
      const i = Number(b.dataset.id),
        recipe = recipes[i - 1],
        review = records.get(recipe?.id);
      const belongs = collectionOf(i);
      b.hidden = all
        ? i !== 0 &&
          (!recipe ||
            (filter && filter !== belongs) ||
            (favorites && !review?.favorite) ||
            ![recipe.name, recipe.id, labels[i], belongs].join(' ').toLowerCase().includes(query))
        : belongs !== group && !(i === 0 && group === 'Soft Portrait');
      if (all && (recipe || i === 0)) b.dataset.group = i === 0 ? 'Reference' : belongs;
      else delete b.dataset.group;
      const tag = [
        review?.favorite ? '★' : '',
        review && review.decision !== decisions[0] ? review.decision : '',
      ]
        .filter(Boolean)
        .join(' ');
      if (tag) b.dataset.review = tag;
      else delete b.dataset.review;
      if (!b.hidden) {
        count++;
        if (recipe) visible.push(i);
      }
    }
    $('choices').style.setProperty('--columns', group === 'Original' ? 6 : Math.max(count, 1));
    $('resultCount').textContent = (all ? 'All' : group) + ' · ' + visible.length + ' profiles';
    $('favorites').setAttribute('aria-pressed', favorites);
    $('next').disabled = $('previous').disabled = !visible.length;
  }
  function select(i) {
    current = i;
    $('record').hidden = !active();
    $('reviewName').textContent = labels[i];
    const r = records.get(active()) ?? empty();
    $('decision').value = r.decision;
    $('favorite').setAttribute('aria-pressed', r.favorite);
    $('note').value = r.note;
    refresh();
    captions();
  }
  function update() {
    if (!active()) return;
    records.set(active(), {
      decision: $('decision').value,
      favorite: $('favorite').getAttribute('aria-pressed') === 'true',
      note: $('note').value,
    });
    save();
    refresh();
  }
  $('favorite').onclick = () => {
    $('favorite').setAttribute(
      'aria-pressed',
      $('favorite').getAttribute('aria-pressed') !== 'true',
    );
    update();
  };
  $('note').oninput = $('decision').onchange = update;
  $('saveReviews').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([serialize()], { type: 'application/json' }));
    a.download = 'frame-lut-reviews.json';
    a.click();
    win.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('loadReviews').onclick = () => $('reviewFile').click();
  $('reviewFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 256 * 1024) throw Error();
      const next = parse(await file.text());
      for (const [id, row] of next) records.set(id, row);
      select(current);
      save(true);
    } catch {
      message('Invalid review file. Decisions unchanged.');
    }
  };
  function filterAll() {
    all = true;
    refresh();
  }
  $('search').oninput = $('filter').onchange = filterAll;
  $('favorites').onclick = () => {
    favorites = !favorites;
    filterAll();
  };
  function browse(button) {
    favorites = false;
    $('filter').value = $('search').value = '';
    all = button.id === 'all';
    if (all) refresh();
    return all;
  }
  function step(direction) {
    if (!visible.length) return;
    const i = visible.indexOf(current);
    $('after').value =
      visible[
        i < 0
          ? direction > 0
            ? 0
            : visible.length - 1
          : (i + direction + visible.length) % visible.length
      ];
    selectRight();
  }
  $('next').onclick = () => step(1);
  $('previous').onclick = () => step(-1);
  document.addEventListener('keydown', (e) => {
    if (
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.target.closest('input,textarea,select,[contenteditable]')
    )
      return;
    if (['[', ']', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      step(e.key === '[' || e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  const extra = [];
  function captions() {
    $('left').dataset.caption = '1 · ' + labels[Number($('before').value)];
    $('right').dataset.caption = '2 · ' + labels[Number($('after').value)];
    for (const { pane, menu, index } of extra)
      pane.dataset.caption = index + ' · ' + labels[Number(menu.value)];
  }
  function updateLayout() {
    stage.classList.toggle('multi', extra.length > 0);
    $('addView').disabled = extra.length === 2;
    $('removeView').hidden = !extra.length;
    captions();
    view();
    status();
  }
  function remove() {
    const item = extra.pop();
    cancel(item.canvas);
    canvases.pop();
    item.pane.remove();
    item.menu.remove();
    updateLayout();
  }
  function clearExtra() {
    while (extra.length) remove();
  }
  function redraw(item) {
    render(item.canvas, Number(item.menu.value), source);
  }
  function refreshExtra() {
    for (const item of extra) redraw(item);
  }
  $('removeView').onclick = remove;
  $('addView').onclick = () => {
    if (extra.length === 2) return;
    if (stage.classList.contains('wipe')) setMode(false);
    const menu = document.createElement('select'),
      pane = document.createElement('div'),
      canvas = document.createElement('canvas');
    const index = canvases.length + 1;
    menu.setAttribute('aria-label', 'View ' + index);
    labels.forEach((label, i) => menu.add(new win.Option(index + ' · ' + label, i)));
    const used = [current, Number($('before').value), ...extra.map((e) => Number(e.menu.value))];
    menu.value = visible.find((i) => !used.includes(i)) ?? 0;
    $('compareTools').append(menu);
    pane.className = 'pane';
    pane.append(canvas);
    stage.append(pane);
    const item = { menu, pane, canvas, index };
    extra.push(item);
    canvases.push(canvas);
    menu.onchange = () => {
      captions();
      redraw(item);
    };
    updateLayout();
    redraw(item);
  };

  const right = canvases[1];
  const mask = document.createElement('canvas');
  mask.id = 'mask';
  mask.hidden = true;
  $('right').append(mask);
  const align = () => {
    mask.style.cssText = right.style.cssText;
  };
  let ready = false;
  function preparing() {
    ready = false;
    mask.hidden = true;
    $('sample').textContent = 'Point at the graded view';
    if ($('inspect').open) {
      $('counts').textContent = 'Updating…';
      $('hist').hidden = true;
    }
  }
  function inspect() {
    ready = true;
    draw();
  }
  const linear = Array.from({ length: 256 }, (_, i) =>
    i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4,
  );
  function draw() {
    mask.hidden = true;
    if (!$('inspect').open || !ready) {
      mask.width = 0;
      return;
    }
    const { width: w, height: h } = right;
    const image = right.getContext('2d').getImageData(0, 0, w, h),
      d = image.data;
    const rgb = $('channel').value === 'RGB';
    const bins = Array.from({ length: rgb ? 3 : 1 }, () => new Uint32Array(256));
    const hi = $('high').checked,
      lo = $('low').checked;
    let highs = 0,
      lows = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i],
        g = d[i + 1],
        b = d[i + 2];
      if (rgb) {
        bins[0][r]++;
        bins[1][g]++;
        bins[2][b]++;
      } else
        bins[0][Math.round(255 * (0.2126 * linear[r] + 0.7152 * linear[g] + 0.0722 * linear[b]))]++;
      const high = Math.max(r, g, b) === 255,
        low = Math.min(r, g, b) === 0;
      if (high) highs++;
      if (low) lows++;
      if (hi || lo) {
        d[i] = hi && high ? 255 : 0;
        d[i + 1] = 30;
        d[i + 2] = lo && low ? 255 : 0;
        d[i + 3] = d[i] || d[i + 2] ? 190 : 0;
      }
    }
    if (hi || lo) {
      mask.width = w;
      mask.height = h;
      mask.getContext('2d').putImageData(image, 0, 0);
      align();
      mask.hidden = false;
    } else mask.width = 0;
    const pct = (n) => ((100 * n) / (w * h)).toFixed(2) + '%';
    $('counts').textContent = 'Highlights ' + pct(highs) + ' · Shadows ' + pct(lows);
    const hist = $('hist');
    hist.hidden = false;
    const g = hist.getContext('2d');
    g.clearRect(0, 0, hist.width, hist.height);
    g.globalCompositeOperation = 'lighter';
    const peak = Math.max(...bins.map((v) => Math.max(...v)));
    bins.forEach((v, i) => {
      g.fillStyle = rgb ? ['#f43c39', '#30cf59', '#3572ff'][i] : '#e9bb91';
      v.forEach((n, x) => g.fillRect(3 * x, 128, 3, -128 * Math.sqrt(n / peak)));
    });
  }
  $('inspect').ontoggle = $('high').onchange = $('low').onchange = $('channel').onchange = draw;
  stage.addEventListener('pointermove', (e) => {
    if (!ready || !$('inspect').open) return;
    const rect = right.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) * right.width) / rect.width),
      y = Math.floor(((e.clientY - rect.top) * right.height) / rect.height);
    const pane = $('right').getBoundingClientRect();
    if (
      x < 0 ||
      y < 0 ||
      x >= right.width ||
      y >= right.height ||
      e.clientX < pane.left ||
      e.clientX >= pane.right ||
      e.clientY < pane.top ||
      e.clientY >= pane.bottom
    )
      return;
    const at = (c) => c.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3).join(' ');
    $('sample').textContent = x + ', ' + y + ' · Original ' + at(source) + ' → Graded ' + at(right);
  });
  return { select, browse, captions, clearExtra, refreshExtra, preparing, inspect, align };
}
