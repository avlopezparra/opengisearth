// Shared by the pages of opengisearth.com/chile/: the globe, drawing styled GeoJSON, its legend, the timeline bar and the tabs.
window.Chile = (() => {
  const C = Cesium, $ = (id) => document.getElementById(id), T = window.T || ((s) => s), loc = window.OGE_LANG === 'en' ? 'en' : 'es-CL';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); });

  // Tabs: the four sections of /chile/, the current one marked (pages live one folder below /chile/)
  const TABS = [['historia', 'Fronteras de Chile'], ['regiones', 'Atlas regional'], ['conflictos', 'Conflictos limítrofes'], ['estrecho', 'Estrecho de Magallanes']];
  const tabs = (here) => {
    const nav = $('tabs'); if (!nav) return;
    nav.innerHTML = `<a class="home" href="../index.html${location.search}" title="${esc(T('Chile en OpenGISEarth'))}">OpenGISEarth</a>` + TABS.map(([id, name]) => `<a href="../${id}/index.html${location.search}"${id === here ? ' class="on"' : ''}>${esc(T(name))}</a>`).join('');
  };

  // Base maps: the same ones as the main app (app.js), the choice kept between visits
  const tiles = (url, maximumLevel, credit) => () => new C.UrlTemplateImageryProvider({ url, maximumLevel, credit });
  const BASES = [
    ['s2', 'Sentinel-2: satélite libre, 10 m (borroso de cerca)', tiles('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', 14, 'Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)')],
    ['esri', 'Esri World Imagery (alta resolución; sujeta a los términos de Esri)', tiles('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 19, 'Imágenes: Esri, Maxar, Earthstar Geographics y la comunidad de usuarios SIG')],
    ['topo', 'OpenTopoMap (mapa de relieve)', tiles('https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 17, '© OpenStreetMap, SRTM · estilo © OpenTopoMap (CC-BY-SA)')],
    ['osm', 'OpenStreetMap estándar', tiles('https://tile.openstreetmap.org/{z}/{x}/{y}.png', 19, '© OpenStreetMap')],
    ['cyclosm', 'CyclOSM (ciclista)', tiles('https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', 19, '© OpenStreetMap · estilo CyclOSM')],
    ['hot', 'Humanitario', tiles('https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', 19, '© OpenStreetMap · estilo Humanitario (HOT)')],
  ];
  const pref = (k, d) => localStorage.getItem('oge.chile.' + k) ?? d, keep = (k, x) => localStorage.setItem('oge.chile.' + k, x);

  const viewer = (rect = [-100, -62, -45, 2]) => {
    const baseOf = (id) => (BASES.find((b) => b[0] === id) || BASES[0])[2]();
    const v = new C.Viewer('globe', {
      baseLayer: new C.ImageryLayer(baseOf(pref('base', 's2'))),
      baseLayerPicker: false, geocoder: false, sceneModePicker: false, timeline: false, animation: false, fullscreenButton: false,
      homeButton: false, navigationHelpButton: false, infoBox: false, selectionIndicator: false,
    });
    v.camera.setView({ destination: C.Rectangle.fromDegrees(...rect) });
    // Own layers menu: base map, 3D terrain (the main app's terrain.js, which reads these same control ids) and sunlight
    const menu = document.createElement('div');
    menu.id = 'capasMenu';
    menu.innerHTML = `<button id="capasBtn" type="button" aria-expanded="false">${esc(T('Capas'))}</button><div id="capasBox" hidden>
      <label>${esc(T('Mapa base'))} <select id="baseImagery">${BASES.map(([id, name]) => `<option value="${id}">${esc(T(name))}</option>`).join('')}</select></label>
      <label><input id="layerTerrain" type="checkbox"> ${esc(T('Relieve 3D'))}</label>
      <label class="small">${esc(T('Exageración del relieve'))} <input id="exaggeration" type="range" min="1" max="3" step="0.1"> <span id="exaggerationVal"></span></label>
      <label><input id="layerSun" type="checkbox"> ${esc(T('Luz del sol (día y noche)'))}</label>
      <a href="../../index.html${location.search}">${esc(T('Más capas en OpenGISEarth'))}</a></div>`;
    document.body.append(menu);
    const btn = $('capasBtn'), box = $('capasBox');
    btn.onclick = () => { box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); };
    const sel = $('baseImagery'), ter = $('layerTerrain'), ex = $('exaggeration'), sun = $('layerSun');
    sel.value = pref('base', 's2'); ter.checked = pref('relieve', '1') === '1'; ex.value = pref('exageracion', '1'); sun.checked = pref('sol', '0') === '1';
    sel.onchange = () => { v.imageryLayers.remove(v.imageryLayers.get(0)); v.imageryLayers.add(new C.ImageryLayer(baseOf(sel.value)), 0); keep('base', sel.value); };
    ter.addEventListener('change', () => keep('relieve', ter.checked ? '1' : '0'));
    ex.addEventListener('change', () => keep('exageracion', ex.value));
    const syncSun = () => { v.scene.globe.enableLighting = sun.checked; keep('sol', sun.checked ? '1' : '0'); };
    sun.onchange = syncSun; syncSun();
    window.OGE = { viewer: v, $ };
    document.head.append(Object.assign(document.createElement('script'), { src: '../../terrain.js?v=20261214d' }));
    return v;
  };

  // A FeatureCollection of Multi* geometries whose properties carry nombre, fill, stroke and opacidad, drawn with those colours.
  // properties.id, when present, becomes the pick id, so that a click can tell which feature was hit.
  const FILL = C.Color.fromCssColorString('#e53935'), LINE = C.Color.fromCssColorString('#ff5252');
  const color = (c, d) => (c ? C.Color.fromCssColorString(c) : d);
  const draw = (v, gj) => {
    const fills = [], lines = [], points = new C.PointPrimitiveCollection(), ring = (r) => C.Cartesian3.fromDegreesArray(r.flat());
    const line = (r, c, width, id) => lines.push(new C.GeometryInstance({ id, geometry: new C.GroundPolylineGeometry({ positions: ring(r), width }), attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(c) } }));
    for (const { properties: p, geometry: g } of gj.features) {
      if (!g) continue;
      const fill = color(p.fill, FILL), stroke = color(p.stroke, color(p.fill, LINE)), id = p.id;
      if (g.type === 'MultiPolygon') for (const poly of g.coordinates) {
        fills.push(new C.GeometryInstance({ id, geometry: new C.PolygonGeometry({ polygonHierarchy: new C.PolygonHierarchy(ring(poly[0]), poly.slice(1).map((h) => new C.PolygonHierarchy(ring(h)))) }),
          attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(fill.withAlpha(p.opacidad ?? 0.45)) } }));
        for (const r of poly) line(r, stroke, 2, id);
      }
      if (g.type === 'MultiLineString') for (const r of g.coordinates) line(r, color(p.fill, stroke), 3, id); // in the thesis layers «fill» is the line colour and «stroke» the label ink
      if (g.type === 'MultiPoint') for (const [x, y] of g.coordinates) points.add({ id, position: C.Cartesian3.fromDegrees(x, y), color: fill, pixelSize: 10, outlineColor: C.Color.WHITE, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY });
    }
    const prims = [v.scene.primitives.add(points)];
    if (fills.length) prims.push(v.scene.groundPrimitives.add(new C.GroundPrimitive({ geometryInstances: fills, appearance: new C.PerInstanceColorAppearance({ flat: true, translucent: true }) })));
    if (lines.length) prims.push(v.scene.groundPrimitives.add(new C.GroundPolylinePrimitive({ geometryInstances: lines, appearance: new C.PolylineColorAppearance() })));
    return prims;
  };
  const remove = (v, prims) => { for (const x of prims) (v.scene.groundPrimitives.contains(x) ? v.scene.groundPrimitives : v.scene.primitives).remove(x); };
  const legend = (gj) => { const seen = new Set(); return gj.features.filter((ft) => ft.geometry && ft.properties.nombre && !seen.has(ft.properties.nombre) && seen.add(ft.properties.nombre))
    .map(({ properties: p, geometry: g }) => `<li><i style="background:${g.type === 'MultiLineString' ? 'none' : esc(p.fill || '#e53935')};border-color:${esc((g.type === 'MultiLineString' ? p.fill || p.stroke : p.stroke || p.fill) || '#ff5252')}"${g.type === 'MultiPoint' ? ' class="pt"' : ''}></i>${esc(p.nombre)}</li>`).join(''); };

  // Maps of one file each, built once and kept hidden while another is shown; the oldest go after eight.
  const maps = (v, urlOf) => {
    const json = new Map(), built = new Map();
    const fetchGeo = (f) => { if (!json.has(f)) json.set(f, get(urlOf(f)).catch((e) => { json.delete(f); throw e; })); return json.get(f); };
    const build = (f) => { if (!built.has(f)) built.set(f, fetchGeo(f).then((gj) => draw(v, gj)).catch((e) => { built.delete(f); throw e; })); return built.get(f); };
    const show = async (f) => {
      const [gj] = await Promise.all([fetchGeo(f), build(f)]);
      for (const [k, p] of built) p.then((prims) => { for (const x of prims) x.show = k === f; }, () => {});
      while (built.size > 8) { const [k, p] = built.entries().next().value; if (k === f) break; built.delete(k); p.then((prims) => remove(v, prims), () => {}); }
      return gj;
    };
    return { fetchGeo, show };
  };

  // Timeline bar: ◀ label ▶, slider, Play, arrow keys, and #id in the address for links to one step.
  const timeline = (items, label, go) => {
    const slider = $('slider'), play = $('play');
    slider.max = items.length - 1;
    let idx = -1, timer = null;
    const to = (i) => { i = Math.max(0, Math.min(items.length - 1, i)); if (i === idx) return; idx = i; slider.value = i; $('year').textContent = label(items[i]); history.replaceState(null, '', '#' + items[i].id); go(items[i], i); };
    $('prev').onclick = () => to(idx - 1);
    $('next').onclick = () => to(idx + 1);
    slider.oninput = () => to(+slider.value);
    play.onclick = () => {
      if (timer) { clearInterval(timer); timer = null; play.textContent = T('Reproducir'); return; }
      play.textContent = T('Pausa');
      timer = setInterval(() => (idx >= items.length - 1 ? play.onclick() : to(idx + 1)), 3500);
    };
    document.addEventListener('keydown', (e) => { if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) to(idx + (e.key === 'ArrowLeft' ? -1 : 1)); });
    const fromHash = () => to(Math.max(0, items.findIndex((x) => '#' + x.id === location.hash)));
    addEventListener('hashchange', fromHash);
    fromHash();
  };
  const busy = (on, text = T('Cargando…')) => { const b = $('busy'); if (b) { b.hidden = !on; b.textContent = text; } };
  const fail = (e) => busy(true, T('No se pudo cargar el mapa') + ': ' + e.message);

  return { C, $, T, esc, loc, get, tabs, viewer, draw, remove, legend, maps, timeline, busy, fail };
})();
