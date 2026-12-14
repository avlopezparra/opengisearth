// The Strait of Magellan: its events and the legal evolution of sovereignty over it, as the author's thesis explains them.
// ../data/estrecho.json comes from the thesis (each event with its pages and a short quote); the map behind each event is the
// territory of Chile at the closest earlier milestone of the borders history (../data/hitos.json).
(async () => {
  const { C, $, T, esc, get, tabs, viewer, draw, remove, legend, maps, timeline, busy, fail } = window.Chile;
  tabs('estrecho');
  const STRAIT = C.Rectangle.fromDegrees(-88, -56.5, -62, -49.5); // wider to the west: the panel covers the left of the globe
  const v = viewer([-88, -56.5, -62, -49.5]), m = maps(v, (f) => '../data/geo/' + f);
  const [E, H] = await Promise.all([get('../data/estrecho.json'), get('../data/hitos.json')]);
  $('referencia').textContent = E.referencia;
  $('conclusiones').innerHTML = E.conclusiones.map((c) => `<li>${esc(c)}</li>`).join('');
  const MAPS = H.filter((h) => !/^(documentos|lectura|paposo)-/.test(h.id)); // the territorial milestones, not the documents that only keep the last map
  const context = (e) => MAPS.filter((h) => h.anio <= e.anio).pop() || MAPS[0];
  let token = 0, pin = [];
  timeline(E.hitos, (e) => e.fecha, async (e) => {
    const mine = ++token, h = context(e);
    $('hito').innerHTML = `<h2>${esc(e.titulo)}</h2><div><span class="date">${esc(e.fecha)}</span> · ${esc(e.tipo)}</div><p>${esc(e.resumen)}</p>`
      + (e.juridico ? `<p><b>${esc(T('Alcance jurídico'))}:</b> ${esc(e.juridico)}</p>` : '')
      + (e.cita ? `<blockquote>«${esc(e.cita)}»</blockquote>` : '')
      + `<p class="muted">${esc(T('Tesis, páginas'))} ${esc(e.paginas.join(', '))} · ${esc(T('Mapa de contexto'))}: <a href="../historia/index.html${location.search}#${h.id}">${esc(h.titulo)} (${esc(h.fecha)})</a></p>`;
    $('capas').innerHTML = '';
    remove(v, pin); pin = [];
    if (e.lugar) { // the place of the event; most were placed by their name, not from coordinates in the thesis
      pin = draw(v, { features: [{ properties: { fill: '#ffd27f' }, geometry: { type: 'MultiPoint', coordinates: [e.lugar] } }] });
      const p = C.Cartographic.fromDegrees(...e.lugar);
      v.camera.flyTo({ destination: C.Rectangle.contains(STRAIT, p) ? STRAIT : C.Rectangle.fromDegrees(e.lugar[0] - 8, e.lugar[1] - 6, e.lugar[0] + 8, e.lugar[1] + 6), duration: 1.2 });
    }
    busy(true);
    try {
      const gj = await m.show(h.geo);
      if (mine !== token) return;
      busy(false);
      $('capas').innerHTML = (e.lugar ? `<li><i class="pt" style="background:#ffd27f;border-color:#fff"></i>${esc(T(e.lugarAprox ? 'Lugar del hecho (ubicación aproximada)' : 'Lugar del hecho (coordenadas de la tesis)'))}</li>` : '') + legend(gj);
    } catch (err) { if (mine === token) fail(err); }
  });
})();
