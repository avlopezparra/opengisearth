"""Build the data of the Chile historical borders viewer (web/chile/).

1. Milestones and one Chile polygon per milestone, copied from the author's atlas (made with Codex):
   <atlas>/dist/continuidad.js and <atlas>/dist/continuidad/*.geojson. Geometry is only re-encoded
   (Z dropped, coordinates rounded to 5 decimals, about 1 m), never redrawn.
2. Rulers: governors (capitán general de Chile, Q61985935), supreme directors (Q7155734) and presidents
   (Q466956) from Wikidata, with start/end dates, their precision and the P18 image.

Usage: python tools/chile_atlas.py [path to the atlas folder]
"""
import json, re, subprocess, sys, urllib.parse
from pathlib import Path

ATLAS = Path(sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\janit\Documents\Codex\work\fronteras-chile\atlas')
OUT = Path(__file__).resolve().parent.parent / 'web' / 'chile' / 'data'
POSITIONS = {'Q61985935': 'gobernador', 'Q7155734': 'director', 'Q466956': 'presidente'}
UA = 'OpenGISEarth-build/1.0 (https://opengisearth.com)'


def rounded(c):
    return [rounded(x) for x in c] if isinstance(c[0], list) else [round(c[0], 5), round(c[1], 5)]


MULTI = {'Polygon': 'MultiPolygon', 'LineString': 'MultiLineString', 'Point': 'MultiPoint'}


def parts(g, out):  # GeometryCollections flattened into one Multi* geometry per kind: {'MultiPolygon': [...], ...}
    if g is None: return out
    t = g['type']
    if t == 'GeometryCollection':
        for x in g['geometries']: parts(x, out)
    elif t in MULTI: out.setdefault(MULTI[t], []).append(g['coordinates'])
    elif t in MULTI.values(): out.setdefault(t, []).extend(g['coordinates'])
    return out


def features(ft):  # each source feature keeps only its name and colours; its geometry is only re-encoded
    p = ft['properties']
    style = {k: v for k, v in {'nombre': p.get('title') or p.get('nombre') or p.get('name'), 'fill': p.get('fill'), 'stroke': p.get('stroke') or p.get('tinta'),
                               'opacidad': p.get('fill-opacity')}.items() if v is not None}
    return [{'type': 'Feature', 'properties': style, 'geometry': {'type': t, 'coordinates': [rounded(c) for c in cs]}}
            for t, cs in parts(ft['geometry'], {}).items()]


def milestones():
    src = (ATLAS / 'dist' / 'continuidad.js').read_text(encoding='utf-8-sig')
    entries = json.loads(re.search(r'=\s*(\[.*\])\s*;\s*$', src, re.S).group(1))
    (OUT / 'geo').mkdir(parents=True, exist_ok=True)
    out, done = [], set()
    for e in entries:
        if e['id'].startswith('archivo-'): continue  # «Documentos de AAAA»: no milestone of their own
        f = e['archivoContinuidad']
        dst = OUT / 'geo' / f
        if f not in done:
            done.add(f)
            gj = json.loads((ATLAS / 'dist' / 'continuidad' / f).read_text(encoding='utf-8-sig'))
            feats = [x for ft in gj['features'] for x in features(ft)]
            assert feats, f'{f}: no geometry'
            dst.write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, separators=(',', ':')), encoding='utf-8')
        out.append({k: v for k, v in {
            'id': e['id'], 'anio': e['fechaOrden'], 'fecha': e.get('fecha') or e.get('intervalo') or str(e['fechaOrden']),
            'titulo': e['titulo'], 'region': e.get('region'), 'resumen': e.get('resumen'), 'nota': e.get('notaContinuidad'),
            'fuentes': [x for x in e.get('fuentes', []) if len(x) > 2 and str(x[2]).startswith('http')] or None, 'geo': f,
        }.items() if v})
    assert [m['anio'] for m in out] == sorted(m['anio'] for m in out)
    return out


def sparql(q):
    r = subprocess.run(['curl', '-fsS', '-G', 'https://query.wikidata.org/sparql', '--data-urlencode', 'query=' + q,
                        '-H', 'Accept: application/sparql-results+json', '-A', UA, '--max-time', '120'], capture_output=True, check=True)
    return json.loads(r.stdout)['results']['bindings']


def rulers():
    rows = sparql('''SELECT ?pos ?p ?es ?en ?start ?sp ?end ?ep ?img WHERE {
  VALUES ?pos { %s }
  ?p p:P39 ?st . ?st ps:P39 ?pos ; wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank)
  ?st pqv:P580 [ wikibase:timeValue ?start ; wikibase:timePrecision ?sp ] .
  OPTIONAL { ?st pqv:P582 [ wikibase:timeValue ?end ; wikibase:timePrecision ?ep ] }
  OPTIONAL { ?p rdfs:label ?es FILTER(LANG(?es) = "es") } OPTIONAL { ?p rdfs:label ?en FILTER(LANG(?en) = "en") }
  OPTIONAL { ?p wdt:P18 ?img }
}''' % ' '.join('wd:' + q for q in POSITIONS))
    v = lambda r, k: r[k]['value'] if k in r else None
    day = lambda t, p: t[:4 if p <= 9 else 7 if p == 10 else 10]  # year, month or day, as precise as Wikidata says
    terms = {}
    for r in rows:
        qid, pos = v(r, 'p').rsplit('/', 1)[1], v(r, 'pos').rsplit('/', 1)[1]
        start, end = day(v(r, 'start'), int(v(r, 'sp'))), v(r, 'end') and day(v(r, 'end'), int(v(r, 'ep')))
        key = (qid, pos, start, end)
        if key in terms: continue  # one row per image: the first is kept
        img = v(r, 'img')
        terms[key] = {k: x for k, x in {'qid': qid, 'cargo': POSITIONS[pos], 'nombre': v(r, 'es') or v(r, 'en') or qid, 'name': v(r, 'en'),
                      'desde': start, 'hasta': end, 'imagen': img and urllib.parse.unquote(img.rsplit('/', 1)[1])}.items() if x}
    return sorted(terms.values(), key=lambda t: t['desde'])


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    m = milestones()
    (OUT / 'hitos.json').write_text(json.dumps(m, ensure_ascii=False, indent=0), encoding='utf-8')
    r = rulers()
    assert len(r) > 50, 'Wikidata answered too few terms'
    (OUT / 'gobernantes.json').write_text(json.dumps({'fuente': 'Wikidata (CC0): P39 con P580/P582 y P18', 'cargos': POSITIONS, 'periodos': r}, ensure_ascii=False, indent=0), encoding='utf-8')
    print(len(m), 'milestones,', len({x['geo'] for x in m}), 'polygons,', len(r), 'terms')
