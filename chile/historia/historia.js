// Chile historical borders: one map per milestone (the author's thesis and atlas) and who governed Chile on that date (Wikidata).
// Data built by tools/chile_atlas.py into ../data/hitos.json, ../data/gobernantes.json and ../data/geo/*.geojson.
(async () => {
  const { $, T, esc, loc, get, tabs, viewer, legend, maps, timeline, busy, fail } = window.Chile;
  tabs('historia');
  const v = viewer(), m = maps(v, (f) => '../data/geo/' + f);
  const [H, { periodos: R }] = await Promise.all([get('../data/hitos.json'), get('../data/gobernantes.json')]);

  // ---------- Who governed on the milestone's date: every Wikidata term that overlaps it ----------
  const lo = (d) => (d.length === 4 ? d + '-01-01' : d.length === 7 ? d + '-01' : d);
  const hi = (d) => (!d ? '9999' : d.length === 4 ? d + '-12-31' : d.length === 7 ? d + '-31' : d);
  const rulersAt = (h) => {
    const exact = /^\d{4}-\d{2}-\d{2}$/.test(h.fecha), first = exact ? h.fecha : h.anio + '-01-01', last = exact ? h.fecha : h.anio + '-12-31';
    return R.filter((t) => lo(t.desde) <= last && (t.hasta && t.hasta.length === 10 && t.desde !== t.hasta ? t.hasta > first : hi(t.hasta) >= first)); // on a handover day only the one who comes in
  };
  const day = (d) => (d.length === 4 ? d : new Date(lo(d) + 'T12:00:00Z').toLocaleDateString(loc, { timeZone: 'UTC', year: 'numeric', month: 'long', ...(d.length === 10 ? { day: 'numeric' } : {}) }));
  const ROLE = { gobernador: 'Gobernador y capitán general de Chile', director: 'Director supremo de Chile', presidente: 'Presidente de Chile' };
  const file = (f) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(f.replace(/ /g, '_'));
  const rulerHtml = (t) => `<div class="ruler">${t.imagen
    ? `<a href="${file(t.imagen)}" target="_blank" rel="noopener" title="${esc(T('Retrato en Wikimedia Commons'))}"><img loading="lazy" alt="${esc(t.nombre)}" src="https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(t.imagen)}?width=160"></a>`
    : '<span class="ph"></span>'}<div><b><a href="https://www.wikidata.org/wiki/${t.qid}" target="_blank" rel="noopener">${esc(loc === 'en' && t.name ? t.name : t.nombre)}</a></b><br>`
    + `<span>${esc(T(ROLE[t.cargo]))}</span><br><span class="muted">${day(t.desde)} – ${t.hasta ? day(t.hasta) : esc(T('sin fecha de término'))}</span></div></div>`;

  let token = 0;
  timeline(H, (h) => h.fecha, async (h, i) => {
    const mine = ++token;
    $('hito').innerHTML = `<h2>${esc(h.titulo)}</h2><div><span class="date">${esc(h.fecha)}</span>${h.region ? ' · ' + esc(h.region) : ''}</div>`
      + (h.resumen ? `<p>${esc(h.resumen)}</p>` : '') + (h.nota ? `<p class="muted">${esc(h.nota)}</p>` : '')
      + (h.fuentes ? `<ul class="src">${h.fuentes.map(([kind, title, url]) => `<li>${esc(kind)}: <a href="${esc(url)}" target="_blank" rel="noopener">${esc(title)}</a></li>`).join('')}</ul>` : '');
    $('capas').innerHTML = '';
    const rs = rulersAt(h);
    $('rulers').innerHTML = rs.length ? rs.map(rulerHtml).join('') : `<p class="muted">${esc(T('Wikidata no registra quién ocupaba el cargo en esta fecha.'))}</p>`;
    busy(true);
    try {
      const gj = await m.show(h.geo);
      if (mine !== token) return; // another milestone was chosen meanwhile
      $('capas').innerHTML = legend(gj); busy(false);
    } catch (e) { if (mine === token) fail(e); }
    for (const k of [i + 1, i - 1, i + 2]) if (H[k]) m.fetchGeo(H[k].geo).catch(() => {}); // the neighbours are downloaded ahead
  });
})();
