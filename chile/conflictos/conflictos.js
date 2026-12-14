// Chile's boundary conflicts, one map each, from the author's maps on historianostrum.com/mapas (CC BY 4.0).
// Data built by tools/chile_conflicts.py into ../data/conflictos.json and ../data/conflictos/*.geojson.
(async () => {
  const { C, $, T, esc, get, tabs, viewer, legend, maps, busy, fail } = window.Chile;
  tabs('conflictos');
  const v = viewer(), m = maps(v, (id) => `../data/conflictos/${id}.geojson`);
  const L = await get('../data/conflictos.json');
  const sel = $('conflicto');
  sel.innerHTML = L.map((c) => `<option value="${c.id}">${esc(c.titulo)}</option>`).join('');
  let gj = null, token = 0;
  const box = (g) => { // every coordinate of the map, for the camera
    let b = [180, 90, -180, -90];
    const add = ([x, y]) => (b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]);
    for (const { geometry: { type, coordinates: cs } } of g.features) (type === 'MultiPoint' ? cs : type === 'MultiLineString' ? cs.flat() : cs.flat(2)).forEach(add);
    return b;
  };
  const show = async (id) => {
    const c = L.find((x) => x.id === id) || L[0], mine = ++token;
    sel.value = c.id; history.replaceState(null, '', '#' + c.id);
    $('info').innerHTML = (c.descripcion ? `<p>${esc(c.descripcion).replace(/\n/g, '<br>')}</p>` : '')
      + `<p class="muted"><a href="${esc(c.mapa)}" target="_blank" rel="noopener">${esc(T('Mapa original en Google My Maps'))}</a></p>`;
    $('capas').innerHTML = ''; $('elemento').innerHTML = '';
    busy(true);
    try {
      const g = await m.show(c.id);
      if (mine !== token) return;
      gj = g; busy(false);
      // the legend lists the folders of the map (each with the colour of its first element), not each of its placemarks
      $('capas').innerHTML = legend({ features: g.features.map((f) => ({ ...f, properties: { ...f.properties, nombre: f.properties.carpeta || f.properties.nombre } })) });
      const b = box(g), pad = Math.max(0.5, (b[2] - b[0]) * 0.15);
      v.camera.flyTo({ duration: 1.5, destination: b[1] < -75 // a map that reaches the pole (Antarctica) is seen from straight above it; a rectangle over the pole sends the camera elsewhere
        ? C.Cartesian3.fromDegrees((b[0] + b[2]) / 2, -78, 7e6)
        : C.Rectangle.fromDegrees(b[0] - pad * 3, b[1] - pad, b[2] + pad, b[3] + pad) }); // more room on the left, under the panel
    } catch (e) { if (mine === token) fail(e); }
  };
  sel.onchange = () => show(sel.value);
  new C.ScreenSpaceEventHandler(v.scene.canvas).setInputAction((e) => { // a click on a line, area or landmark shows its name and description
    const p = v.scene.pick(e.position), f = p && gj && gj.features.find((x) => x.properties.id === p.id);
    $('elemento').innerHTML = f ? `<h3>${esc(f.properties.nombre || f.properties.carpeta || '')}</h3>${f.properties.descripcion ? `<p>${esc(f.properties.descripcion).replace(/\n/g, '<br>')}</p>` : ''}` : '';
  }, C.ScreenSpaceEventType.LEFT_CLICK);
  addEventListener('hashchange', () => show(location.hash.slice(1)));
  show(location.hash.slice(1));
})();
