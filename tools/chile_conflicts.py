"""Build the boundary conflicts of web/chile/conflictos/ from the author's Google My Maps on historianostrum.com/mapas
(CC BY 4.0, Alejandro López Parra). Each map's KML is downloaded and converted to GeoJSON with its own names, colours
and descriptions; the geometry is only re-encoded (Z dropped, 5 decimals).

Usage: python tools/chile_conflicts.py
"""
import html, json, re, subprocess, xml.etree.ElementTree as ET
from chile_atlas import OUT, UA, rounded

MAPS = [  # (id, My Maps id) in the order of historianostrum.com/mapas
    ('atacama', '1pNTDTaz5q5CI_e1pWTdnsP1ksT9OE4Y'), ('tacna', '1gdG7xI82yLK3ENpXnSGmYXZ_JZaFK1Q'),
    ('puna', '1o1HnHhMqeTwOrddqQ9khOyWWGE2Q7Kw'), ('tierra-del-fuego-1893', '17gOeeX1t45i-aKTg4EFgkizuu20himE'),
    ('laudo-1902', '1PGv-7TVxpKqy4p_u-yDEoAuDmR3BgXw'), ('alto-palena', '1rRqNQAqglHXPpkWmCDxm67g5EURZGZ0'),
    ('laguna-del-desierto', '12oYn8ZbaeWYE49Ozf-w4KNC4l0Qpqw0'), ('beagle', '1KEfKE2DWL4Ybh90tDVMi-unAHVpRhhc'),
    ('campo-de-hielo-sur', '1D_ikk4fBa9n7NxatM4irmh4gRoZ6SiI'), ('plataforma-austral', '1j3-6MnMfcZIDO3QhVM5b6ommdN31Kss'),
    ('antartica', '15BriD6AJmTqngq24c7RRDRfAycxEjhs'),
]
K = '{http://www.opengis.net/kml/2.2}'


def color(kml):  # KML aabbggrr -> ('#rrggbb', alpha)
    kml = (kml or '').strip()
    return ('#' + kml[6:8] + kml[4:6] + kml[2:4], round(int(kml[0:2], 16) / 255, 2)) if len(kml) == 8 else (None, None)


def text(desc):  # My Maps descriptions are HTML: plain text with line breaks
    return html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'<br\s*/?>', '\n', desc or ''))).strip() or None


def coords(el):
    return [[float(v) for v in c.split(',')[:2]] for c in el.text.split()]


def convert(kml):
    root = ET.fromstring(kml)
    styles = {}
    for s in root.iter(K + 'Style'):
        line, poly = s.find(f'{K}LineStyle/{K}color'), s.find(f'{K}PolyStyle/{K}color')
        icon = s.find(f'{K}IconStyle/{K}color')
        styles['#' + s.get('id')] = {'stroke': color(line.text if line is not None else None)[0], 'fill': color(poly.text if poly is not None else icon.text if icon is not None else None)}
    for m in root.iter(K + 'StyleMap'):
        normal = next((p.findtext(K + 'styleUrl') for p in m.iter(K + 'Pair') if p.findtext(K + 'key') == 'normal'), None)
        if normal in styles: styles['#' + m.get('id')] = styles[normal]
    feats = []

    def walk(el, folder):
        for ch in el:
            if ch.tag == K + 'Folder': walk(ch, ch.findtext(K + 'name'))
            elif ch.tag == K + 'Document': walk(ch, folder)
            elif ch.tag == K + 'Placemark':
                st = styles.get(ch.findtext(K + 'styleUrl'), {})
                fill, alpha = st.get('fill') or (None, None)
                g = {}
                for poly in ch.iter(K + 'Polygon'):
                    rings = [coords(r) for r in poly.iter(K + 'coordinates')]  # outer first, then the holes, as KML writes them
                    g.setdefault('MultiPolygon', []).append([rounded(r) for r in rings])
                for ls in ch.iter(K + 'LineString'): g.setdefault('MultiLineString', []).append(rounded(coords(ls.find(K + 'coordinates'))))
                for pt in ch.iter(K + 'Point'): g.setdefault('MultiPoint', []).append(rounded(coords(pt.find(K + 'coordinates'))[0]))
                for t, cs in g.items():
                    props = {k: v for k, v in {'id': f'f{len(feats)}', 'nombre': (ch.findtext(K + 'name') or '').strip() or None, 'carpeta': folder,
                             'descripcion': text(ch.findtext(K + 'description')), 'fill': fill if t != 'MultiLineString' else (st.get('stroke') or fill),
                             'stroke': st.get('stroke') or fill, 'opacidad': alpha if t == 'MultiPolygon' and alpha is not None else None}.items() if v is not None}
                    feats.append({'type': 'Feature', 'properties': props, 'geometry': {'type': t, 'coordinates': cs}})
    walk(root, None)
    return root.find(f'{K}Document/{K}name').text.strip(), text(root.findtext(f'{K}Document/{K}description')), feats


if __name__ == '__main__':
    (OUT / 'conflictos').mkdir(parents=True, exist_ok=True)
    index = []
    for cid, mid in MAPS:
        kml = subprocess.run(['curl', '-fsSL', '-A', UA, '--max-time', '120', f'https://www.google.com/maps/d/kml?mid={mid}&forcekml=1'], capture_output=True, check=True).stdout
        title, desc, feats = convert(kml)
        assert feats, cid
        (OUT / 'conflictos' / f'{cid}.geojson').write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
        index.append({k: v for k, v in {'id': cid, 'titulo': title, 'descripcion': desc, 'mapa': f'https://www.google.com/maps/d/viewer?mid={mid}'}.items() if v})
        print(cid, len(feats), title)
    (OUT / 'conflictos.json').write_text(json.dumps(index, ensure_ascii=False, indent=0), encoding='utf-8')
