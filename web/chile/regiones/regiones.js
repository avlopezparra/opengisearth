// Chile regional atlas: the 16 regions (author's Natural Earth fork, Southern Ice Field in Magallanes) with Wikidata and Wikipedia facts.
// Data built by tools/chile_regions.py into ../data/regiones.geojson and ../data/regiones.json.
(async () => {
  const { C, $, T, esc, loc, get, tabs, viewer, draw, remove } = window.Chile;
  tabs('regiones');
  const v = viewer([-90, -57, -60, -17]), en = loc === 'en';
  const [gj, R] = await Promise.all([get('../data/regiones.geojson'), get('../data/regiones.json')]);
  draw(v, gj);
  const sel = $('region');
  sel.innerHTML = R.map((r) => `<option value="${r.id}">${esc(en && r.name ? r.name : r.nombre)}</option>`).join('');
  const lab = (x) => esc((en ? x.en : x.es) || x.es || x.en || x.qid);
  const wd = (x) => `<a href="https://www.wikidata.org/wiki/${x.qid}" target="_blank" rel="noopener">${lab(x)}</a>`;
  const img = (f, alt) => f && `<a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(f.replace(/ /g, '_'))}" target="_blank" rel="noopener"><img alt="${esc(alt)}" title="${esc(alt)}" src="https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f)}?width=120"></a>`;
  const num = (n) => n.toLocaleString(loc);
  let marked = [];
  const show = (id, fly = true) => {
    const r = R.find((x) => x.id === id), f = gj.features.find((x) => x.properties.id === id);
    if (!r) return;
    sel.value = id; history.replaceState(null, '', '#' + id);
    remove(v, marked); // the chosen region is outlined in yellow
    marked = draw(v, { type: 'FeatureCollection', features: [{ ...f, properties: { id, stroke: '#ffd27f', fill: '#ffd27f', opacidad: 0.15 } }] });
    const w = (en && r.wikipedia?.en) || r.wikipedia?.es;
    $('ficha').innerHTML = `<h2><a href="https://www.wikidata.org/wiki/${r.qid}" target="_blank" rel="noopener">${esc(en && r.name ? r.name : r.nombre)}</a></h2>`
      + `<div class="emblems">${[img(r.bandera, T('Bandera')), img(r.escudo, T('Escudo'))].filter(Boolean).join('')}</div><dl class="facts">`
      + (r.capital ? `<dt>${esc(T('Capital'))}</dt><dd>${wd(r.capital)}</dd>` : '')
      + (r.poblacion ? `<dt>${esc(T('Población'))}</dt><dd>${num(r.poblacion.valor)}${r.poblacion.fecha ? ` (${r.poblacion.fecha})` : ''}</dd>` : '')
      + (r.superficie ? `<dt>${esc(T('Superficie'))}</dt><dd>${num(r.superficie)} km²</dd>` : '')
      + (r.gobernador ? `<dt>${esc(T('Gobernador regional'))}</dt><dd>${r.gobernador.map(wd).join(', ')}</dd>` : '')
      + (r.creacion ? `<dt>${esc(T('Creación'))}</dt><dd>${esc(r.creacion)}</dd>` : '') + '</dl>'
      + (w ? (w.historia ? `<h3>${esc(T('Historia'))}</h3>` + w.historia.split('\n').map((l) => l.startsWith('### ') ? `<h4>${esc(l.slice(4))}</h4>` : `<p>${esc(l)}</p>`).join('') : `<p>${esc(w.extracto || '')}</p>`)
        + `<p class="muted"><a href="${esc(w.url)}" target="_blank" rel="noopener">${esc(T('Seguir leyendo en Wikipedia'))}</a></p>` : '');
    if (fly) { const b = turfBox(f.geometry); if (b[1] < -75) b[1] = -62; /* Magallanes reaches the pole with the Antarctic Territory: frame its American part and the Peninsula */ v.camera.flyTo({ destination: C.Rectangle.fromDegrees(b[0] - 1, b[1] - 1, b[2] + 1, b[3] + 1), duration: 1.2 }); }
  };
  const turfBox = (g) => { let b = [180, 90, -180, -90]; for (const poly of g.coordinates) for (const [x, y] of poly[0]) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; return b; };
  sel.onchange = () => show(sel.value);
  new C.ScreenSpaceEventHandler(v.scene.canvas).setInputAction((e) => { const p = v.scene.pick(e.position); if (p && typeof p.id === 'string') show(p.id, false); }, C.ScreenSpaceEventType.LEFT_CLICK);
  show(R.find((x) => '#' + x.id === location.hash)?.id || 'CL-MA', !!location.hash);
})();
