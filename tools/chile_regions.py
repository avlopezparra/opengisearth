"""Build the data of the Chile regional atlas (web/chile/data/regiones.json and regiones.geojson).

Geometry: the 16 Chilean regions of the author's Natural Earth fork (border redone with LSIB,
natural_earth_fix/out/chl_arg_per_bol_10m_regiones.geojson), with Magallanes and Aysén taken from
campo_hielo_sur/geojson/versiones/acuerdo_1998_seccion_B_chilena.geojson: the 1998 Agreement plus the
Chilean position in Section B, which puts the Southern Patagonian Ice Field in Magallanes. Magallanes also gets the
Chilean Antarctic Territory, the Chilean polygon of the fork's ne_10m_admin_0_antarctic_claims (90° W to 53° W, from 60° S).
Facts: Wikidata (capital, population, area, regional governor, flag, coat of arms, creation) and the
History section of the Spanish and English Wikipedia articles (their lead when they have none).

Usage: python tools/chile_regions.py [storymap_geojson folder]
"""
import json, re, shapefile, subprocess, sys, urllib.parse
from pathlib import Path
from chile_atlas import OUT, UA, parts, rounded

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else r'D:\Claude\storymap_geojson')
FORK = SRC / 'natural_earth_fix' / 'out' / 'chl_arg_per_bol_10m_regiones.geojson'
CHS = SRC / 'campo_hielo_sur' / 'geojson' / 'versiones' / 'acuerdo_1998_seccion_B_chilena.geojson'
ANT = SRC / 'natural_earth_fix' / 'build_fork' / '10m_cultural' / 'ne_10m_admin_0_antarctic_claims'
HISTORY = {'es': 'Historia', 'en': 'History'}
SWAP = {'CL-MA': 'Región de Magallanes y de la Antártica Chilena', 'CL-AI': 'Región de Aysén'}
COLORS = ['#e57373', '#f06292', '#ba68c8', '#9575cd', '#7986cb', '#64b5f6', '#4fc3f7', '#4dd0e1', '#4db6ac', '#81c784', '#aed581', '#dce775', '#fff176', '#ffd54f', '#ffb74d', '#ff8a65']


def curl(url):
    return json.loads(subprocess.run(['curl', '-fsSL', '-A', UA, '--max-time', '60', url], capture_output=True, check=True).stdout)


def best(claims, pid):  # the preferred value, else the latest by point in time (P585), else the first normal one
    cs = [c for c in claims.get(pid, []) if c['rank'] != 'deprecated' and c['mainsnak'].get('datavalue')]
    if not cs: return None
    pref = [c for c in cs if c['rank'] == 'preferred']
    if pref: return pref[0]
    return max(cs, key=lambda c: c.get('qualifiers', {}).get('P585', [{}])[0].get('datavalue', {}).get('value', {}).get('time', ''))


def current(claims, pid):  # holders with no end date (P582)
    return [c for c in claims.get(pid, []) if c['rank'] != 'deprecated' and c['mainsnak'].get('datavalue') and 'P582' not in c.get('qualifiers', {})]


def antarctic():  # the Chilean Antarctic Territory, as one more polygon of Magallanes
    r = shapefile.Reader(str(ANT), encoding='utf-8')
    (s,) = [s for rec, s in zip(r.iterRecords(), r.iterShapes()) if rec['sov_a3'] == 'CHL']
    return parts(json.loads(json.dumps(s.__geo_interface__)), {})['MultiPolygon']  # tuples to lists


def history(lang, title):  # the article's History section (subsections as '### ' lines), else its lead, as plain text
    t = curl(f'https://{lang}.wikipedia.org/w/api.php?' + urllib.parse.urlencode({'action': 'query', 'prop': 'extracts', 'explaintext': 1, 'exsectionformat': 'wiki', 'format': 'json', 'formatversion': 2, 'titles': title}))['query']['pages'][0].get('extract', '')
    m = re.search(rf'^== {HISTORY[lang]} ==$(.*?)(?=^== |\Z)', t, re.M | re.S)
    if not m: return {'extracto': t.split('\n==', 1)[0].strip() or None}
    out = re.sub(r'^=+ (.*?) =+$', r'### \1', m.group(1).strip(), flags=re.M)
    return {'historia': re.sub(r'\n{2,}', '\n', out) or None}


def regions():
    fork = json.loads(FORK.read_text(encoding='utf-8'))
    chs = {f['properties']['nombre']: f['geometry'] for f in json.loads(CHS.read_text(encoding='utf-8'))['features']}
    regs = sorted((f for f in fork['features'] if f['properties']['adm0_a3'] == 'CHL'), key=lambda f: -f['properties']['latitude'])
    assert len(regs) == 16, len(regs)
    qids = [f['properties']['wikidataid'] for f in regs]
    ents = curl('https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode({'action': 'wbgetentities', 'ids': '|'.join(qids), 'props': 'claims|labels|sitelinks', 'languages': 'es|en', 'sitefilter': 'eswiki|enwiki', 'format': 'json'}))['entities']
    val = lambda c: c and c['mainsnak']['datavalue']['value']
    refs = {val(c)['id'] for e in ents.values() for pid in ('P36', 'P6') for c in ([best(e['claims'], pid)] if pid == 'P36' else current(e['claims'], pid)) if c}
    labels = curl('https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode({'action': 'wbgetentities', 'ids': '|'.join(sorted(refs)), 'props': 'labels', 'languages': 'es|en', 'format': 'json'}))['entities']
    label = lambda q: {'qid': q, 'es': labels[q]['labels'].get('es', {}).get('value'), 'en': labels[q]['labels'].get('en', {}).get('value')}
    feats, facts = [], []
    for i, f in enumerate(regs):
        p, q = f['properties'], f['properties']['wikidataid']
        e, iso = ents[q], p['iso_3166_2']
        geom = chs[SWAP[iso]] if iso in SWAP else f['geometry']
        g = parts(geom, {})
        if iso == 'CL-MA': g['MultiPolygon'] += antarctic()
        g = {k: [rounded(c) for c in v] for k, v in g.items()}
        assert list(g) == ['MultiPolygon'], iso
        name = e['labels'].get('es', {}).get('value') or p['name_es']
        feats.append({'type': 'Feature', 'properties': {'id': iso, 'nombre': name, 'fill': COLORS[i], 'stroke': '#ffffff', 'opacidad': 0.4}, 'geometry': {'type': 'MultiPolygon', 'coordinates': g['MultiPolygon']}})
        pop, area, cap = best(e['claims'], 'P1082'), best(e['claims'], 'P2046'), best(e['claims'], 'P36')
        wiki = {}
        for lang in ('es', 'en'):
            t = e.get('sitelinks', {}).get(lang + 'wiki', {}).get('title')
            if t:
                wiki[lang] = {'titulo': t, **history(lang, t), 'url': f'https://{lang}.wikipedia.org/wiki/' + urllib.parse.quote(t.replace(' ', '_'))}
        facts.append({k: v for k, v in {
            'id': iso, 'qid': q, 'nombre': name, 'name': e['labels'].get('en', {}).get('value'), 'color': COLORS[i],
            'capital': cap and label(val(cap)['id']),
            'poblacion': pop and {'valor': int(float(val(pop)['amount'])), 'fecha': (pop.get('qualifiers', {}).get('P585', [{}])[0].get('datavalue', {}).get('value', {}).get('time') or '')[1:5] or None},
            'superficie': area and round(float(val(area)['amount'])),
            'gobernador': [label(val(c)['id']) for c in current(e['claims'], 'P6')] or None,
            'bandera': val(best(e['claims'], 'P41')), 'escudo': val(best(e['claims'], 'P94')),
            'creacion': (val(best(e['claims'], 'P571')) or {}).get('time', '')[1:5] or None,
            'wikipedia': wiki or None,
        }.items() if v})
    return {'type': 'FeatureCollection', 'features': feats}, facts


if __name__ == '__main__':
    gj, facts = regions()
    (OUT / 'regiones.geojson').write_text(json.dumps(gj, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    (OUT / 'regiones.json').write_text(json.dumps(facts, ensure_ascii=False, indent=0), encoding='utf-8')
    print(len(facts), 'regions;', sum('wikipedia' in f for f in facts), 'with Wikipedia;', sum(bool(f.get('wikipedia', {}).get('es', {}).get('historia')) for f in facts), 'with a History section;', sum('gobernador' in f for f in facts), 'with a governor')
