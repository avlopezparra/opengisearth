// Chile historical borders: one Chile polygon per milestone (the author's thesis and atlas) and who governed Chile on that date (Wikidata).
// Data built by tools/chile_atlas.py into data/hitos.json, data/gobernantes.json and data/geo/*.geojson.
(async () => {
  const C = Cesium, $ = (id) => document.getElementById(id), T = window.T || ((s) => s), loc = window.OGE_LANG === 'en' ? 'en' : 'es-CL';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const viewer = new C.Viewer('globe', {
    baseLayer: new C.ImageryLayer(new C.UrlTemplateImageryProvider({ // the same default imagery as the main app
      url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', maximumLevel: 14,
      credit: 'Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)' })),
    baseLayerPicker: false, geocoder: false, sceneModePicker: false, timeline: false, animation: false, fullscreenButton: false,
    homeButton: false, navigationHelpButton: false, infoBox: false, selectionIndicator: false,
  });
  viewer.camera.setView({ destination: C.Rectangle.fromDegrees(-100, -62, -45, 2) });
  const FILL = C.Color.fromCssColorString('#e53935').withAlpha(0.45), LINE = C.Color.fromCssColorString('#ff5252');

  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); });
  const [H, { periodos: R }] = await Promise.all([get('data/hitos.json'), get('data/gobernantes.json')]);

  // ---------- Polygons: downloaded once, built on first use and kept hidden while they are not the milestone shown ----------
  const json = new Map(), built = new Map(); // file -> Promise of its GeoJSON / of its { fill, line } primitives
  const fetchGeo = (f) => { if (!json.has(f)) json.set(f, get('data/geo/' + f).catch((e) => { json.delete(f); throw e; })); return json.get(f); };
  // Each feature keeps the name and colours of the source: the territory of Chile, overlaps, other jurisdictions, claimed lines, documented points.
  const color = (c, d) => (c ? C.Color.fromCssColorString(c) : d);
  const build = (f) => {
    if (!built.has(f)) built.set(f, fetchGeo(f).then((gj) => {
      const fills = [], lines = [], points = new C.PointPrimitiveCollection(), ring = (r) => C.Cartesian3.fromDegreesArray(r.flat());
      const line = (r, c, width) => lines.push(new C.GeometryInstance({ geometry: new C.GroundPolylineGeometry({ positions: ring(r), width }), attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(c) } }));
      for (const { properties: p, geometry: g } of gj.features) {
        const fill = color(p.fill, FILL), stroke = color(p.stroke, color(p.fill, LINE));
        if (g.type === 'MultiPolygon') for (const poly of g.coordinates) {
          fills.push(new C.GeometryInstance({ geometry: new C.PolygonGeometry({ polygonHierarchy: new C.PolygonHierarchy(ring(poly[0]), poly.slice(1).map((h) => new C.PolygonHierarchy(ring(h)))) }),
            attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(fill.withAlpha(p.opacidad ?? 0.45)) } }));
          for (const r of poly) line(r, stroke, 2);
        }
        if (g.type === 'MultiLineString') for (const r of g.coordinates) line(r, color(p.fill, stroke), 3); // in the thesis layers «fill» is the line colour and «stroke» the label ink
        if (g.type === 'MultiPoint') for (const [x, y] of g.coordinates) points.add({ position: C.Cartesian3.fromDegrees(x, y), color: fill, pixelSize: 10, outlineColor: C.Color.WHITE, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY });
      }
      const prims = [viewer.scene.primitives.add(points)];
      if (fills.length) prims.push(viewer.scene.groundPrimitives.add(new C.GroundPrimitive({ geometryInstances: fills, appearance: new C.PerInstanceColorAppearance({ flat: true, translucent: true }) })));
      if (lines.length) prims.push(viewer.scene.groundPrimitives.add(new C.GroundPolylinePrimitive({ geometryInstances: lines, appearance: new C.PolylineColorAppearance() })));
      return prims;
    }).catch((e) => { built.delete(f); throw e; }));
    return built.get(f);
  };
  const showOnly = (f) => {
    for (const [k, p] of built) p.then((prims) => { for (const x of prims) x.show = k === f; }, () => {});
    while (built.size > 8) { // the oldest built maps go
      const [k, p] = built.entries().next().value; if (k === f) break;
      built.delete(k); p.then((prims) => { for (const x of prims) (viewer.scene.groundPrimitives.contains(x) ? viewer.scene.groundPrimitives : viewer.scene.primitives).remove(x); }, () => {});
    }
  };
  const legend = (gj) => { const seen = new Set(); return gj.features.filter((ft) => ft.properties.nombre && !seen.has(ft.properties.nombre) && seen.add(ft.properties.nombre))
    .map(({ properties: p, geometry: g }) => `<li><i style="background:${g.type === 'MultiLineString' ? 'none' : esc(p.fill || '#e53935')};border-color:${esc((g.type === 'MultiLineString' ? p.fill || p.stroke : p.stroke || p.fill) || '#ff5252')}"${g.type === 'MultiPoint' ? ' class="pt"' : ''}></i>${esc(p.nombre)}</li>`).join(''); };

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

  // ---------- Timeline ----------
  const slider = $('slider'), play = $('play');
  slider.max = H.length - 1;
  let idx = -1, token = 0, timer = null;
  async function go(i) {
    i = Math.max(0, Math.min(H.length - 1, i));
    if (i === idx) return;
    idx = i; const h = H[i], mine = ++token;
    slider.value = i; $('year').textContent = h.fecha;
    history.replaceState(null, '', '#' + h.id);
    $('hito').innerHTML = `<h2>${esc(h.titulo)}</h2><div><span class="date">${esc(h.fecha)}</span>${h.region ? ' · ' + esc(h.region) : ''}</div>`
      + (h.resumen ? `<p>${esc(h.resumen)}</p>` : '') + (h.nota ? `<p class="muted">${esc(h.nota)}</p>` : '')
      + (h.fuentes ? `<ul class="src">${h.fuentes.map(([kind, title, url]) => `<li>${esc(kind)}: <a href="${esc(url)}" target="_blank" rel="noopener">${esc(title)}</a></li>`).join('')}</ul>` : '');
    $('capas').innerHTML = '';
    const rs = rulersAt(h);
    $('rulers').innerHTML = rs.length ? rs.map(rulerHtml).join('') : `<p class="muted">${esc(T('Wikidata no registra quién ocupaba el cargo en esta fecha.'))}</p>`;
    $('busy').hidden = false; $('busy').textContent = T('Cargando…');
    try {
      const [gj] = await Promise.all([fetchGeo(h.geo), build(h.geo)]);
      if (mine !== token) return; // another milestone was chosen meanwhile
      showOnly(h.geo); $('capas').innerHTML = legend(gj); $('busy').hidden = true;
    } catch (e) { if (mine === token) $('busy').textContent = T('No se pudo cargar el mapa') + ': ' + e.message; }
    for (const k of [i + 1, i - 1, i + 2]) if (H[k]) fetchGeo(H[k].geo).catch(() => {}); // the neighbours are downloaded ahead
  }
  $('prev').onclick = () => go(idx - 1);
  $('next').onclick = () => go(idx + 1);
  slider.oninput = () => go(+slider.value);
  play.onclick = () => {
    if (timer) { clearInterval(timer); timer = null; play.textContent = T('Reproducir'); return; }
    play.textContent = T('Pausa');
    timer = setInterval(() => (idx >= H.length - 1 ? play.onclick() : go(idx + 1)), 3000);
  };
  document.addEventListener('keydown', (e) => { if (e.target.tagName !== 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) go(idx + (e.key === 'ArrowLeft' ? -1 : 1)); });
  const fromHash = () => go(Math.max(0, H.findIndex((h) => '#' + h.id === location.hash))); // links to a milestone: opengisearth.com/chile/#laudo-1902
  addEventListener('hashchange', fromHash);
  fromHash();
})();
