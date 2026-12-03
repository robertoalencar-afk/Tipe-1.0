import json, re, os, urllib.request, urllib.parse
c = json.load(open('falas.json')); UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36'}
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read()
os.makedirs('musica', exist_ok=True); lista = []
for pg in c['musica']:
    try:
        h = get(pg).decode('utf8', 'ignore')
    except Exception as e:
        lista.append({'pagina': pg, 'erro': str(e)}); continue
    urls = sorted(set(re.findall(r'https://assets\.mixkit\.co/music/[^"\'\s]+?\.mp3', h)))
    titulos = re.findall(r'<h2[^>]*item-grid-card__title[^>]*>\s*([^<]+?)\s*</h2>', h)
    lista.append({'pagina': pg, 'urls': urls[:12], 'titulos': titulos[:12]})
    for u in urls[:6]:
        f = 'musica/' + u.rstrip('/').split('/')[-1]
        if not os.path.exists(f):
            try: open(f, 'wb').write(get(u))
            except Exception as e: print('falhou', u, e)
os.makedirs('ambiente', exist_ok=True)
for q in c['ambiente']:
    api = 'https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode({'action': 'query', 'generator': 'search', 'gsrsearch': q + ' filetype:audio', 'gsrnamespace': 6, 'gsrlimit': 6, 'prop': 'imageinfo', 'iiprop': 'url|extmetadata|size', 'format': 'json'})
    try:
        d = json.loads(get(api))
    except Exception as e:
        lista.append({'ambiente': q, 'erro': str(e)}); continue
    for p in (d.get('query', {}).get('pages', {}) or {}).values():
        ii = p['imageinfo'][0]; m = ii.get('extmetadata', {})
        item = {'titulo': p['title'], 'url': ii['url'], 'licenca': m.get('LicenseShortName', {}).get('value'), 'autor': re.sub('<[^>]+>', '', m.get('Artist', {}).get('value', ''))[:80], 'bytes': ii.get('size')}
        lista.append(item)
        if ii.get('size', 0) < 30_000_000:
            f = 'ambiente/' + re.sub(r'[^\w.-]', '_', p['title'][5:])
            try: open(f, 'wb').write(get(ii['url']))
            except Exception as e: print('falhou', ii['url'], e)
json.dump(lista, open('fontes-audio.json', 'w'), ensure_ascii=False, indent=1)
