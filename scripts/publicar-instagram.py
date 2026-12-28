"""Publica no Instagram @tipe.digital via Graph API.
POST=<nome em social-posts/> publica na hora. AGENDA=1 publica o que estiver em
social-posts/agenda.json: o post mais antigo já vencido (até 10 dias) e ainda não
publicado, no máximo 1 por execução e só se o último post do perfil tiver mais de
20 h. Assim um disparo perdido do cron do GitHub é recuperado no disparo seguinte,
sem publicar vários de uma vez.
Só entram na agenda posts aprovados por Roberto."""
import os, sys, json, time, datetime, urllib.request, urllib.parse
G = "https://graph.facebook.com/v21.0"
T = os.environ["IG_ACCESS_TOKEN"]
BASE = "https://tipe.digital/social/"
def call(path, params=None, post=False):
    p = dict(params or {}); p["access_token"] = T
    data = urllib.parse.urlencode(p).encode()
    url = f"{G}/{path}" + ("" if post else "?" + data.decode())
    try:
        return json.load(urllib.request.urlopen(urllib.request.Request(url, data=data if post else None)))
    except urllib.error.HTTPError as e:
        print("ERRO", e.code, e.read().decode()); sys.exit(1)
pg = call("1445302748676142", {"fields": "instagram_business_account"})
ig = (pg.get("instagram_business_account") or {}).get("id")
if not ig: print("Instagram não está ligado à Página Tipe."); sys.exit(1)
print("IG user id:", ig)
if os.environ.get("TESTE") == "true": sys.exit(0)
def espera(cid, n=60):
    for _ in range(n):
        s = call(cid, {"fields": "status_code"}).get("status_code")
        if s == "FINISHED": return
        if s == "ERROR": print("ERRO no processamento", cid, call(cid, {"fields": "status"})); sys.exit(1)
        time.sleep(5)
def item(f, carrossel, capa_ms=None):
    p = {"video_url": BASE + f, "media_type": "VIDEO"} if f.endswith(".mp4") else {"image_url": BASE + f}
    if carrossel: p["is_carousel_item"] = "true"
    elif f.endswith(".mp4"): p["media_type"] = "REELS"
    if capa_ms and p.get("media_type") == "REELS": p["thumb_offset"] = str(capa_ms)
    return p
def recentes():
    return call(f"{ig}/media", {"fields": "caption,timestamp", "limit": "25"}).get("data", [])
def legenda(nome):
    cfg = json.load(open(f"social-posts/{nome}.json")); return cfg, open(f"social-posts/{cfg['caption_file']}").read()
def ja_publicado(cap, rec):
    return any((m.get("caption") or "")[:80] == cap[:80] for m in rec)
def publicar(nome):
    cfg, cap = legenda(nome)
    if ja_publicado(cap, recentes()): print("Já publicado:", nome); return
    arqs = cfg["images"]
    if len(arqs) > 1:
        kids = []
        for f in arqs:
            k = call(f"{ig}/media", item(f, True), True)["id"]; espera(k); kids.append(k)
        cid = call(f"{ig}/media", {"media_type": "CAROUSEL", "children": ",".join(kids), "caption": cap}, True)["id"]
    else:
        p = item(arqs[0], False, cfg.get("capa_ms")); p["caption"] = cap; cid = call(f"{ig}/media", p, True)["id"]
    espera(cid)
    print("Publicado:", nome, call(f"{ig}/media_publish", {"creation_id": cid}, True))
if os.environ.get("AGENDA") == "1":
    agora = datetime.datetime.now(datetime.timezone.utc)
    rec = recentes()
    ultimo = max((datetime.datetime.strptime(m["timestamp"], "%Y-%m-%dT%H:%M:%S%z") for m in rec if m.get("timestamp")), default=None)
    if ultimo and agora - ultimo < datetime.timedelta(hours=20):
        print("Último post há menos de 20 h; nada a fazer."); sys.exit(0)
    for e in sorted(json.load(open("social-posts/agenda.json")), key=lambda e: e["quando"]):
        q = datetime.datetime.fromisoformat(e["quando"])
        if not (datetime.timedelta(0) <= agora - q < datetime.timedelta(days=10)): continue
        if ja_publicado(legenda(e["post"])[1], rec): continue
        publicar(e["post"]); break
    else:
        print("Nada vencido para publicar.")
else:
    publicar(os.environ["POST"])
