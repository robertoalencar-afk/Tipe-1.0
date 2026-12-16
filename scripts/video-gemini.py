import json, os, base64, urllib.request, urllib.error, time
K = os.environ["GEMINI_API_KEY"]; c = json.load(open("video.json")); B = "https://generativelanguage.googleapis.com/v1beta"
os.makedirs("gemini-video", exist_ok=True); log = []
def req(url, body=None, raw=False):
    r = urllib.request.Request(url, data=json.dumps(body).encode() if body else None, headers={"x-goog-api-key": K, "Content-Type": "application/json"})
    try:
        d = urllib.request.urlopen(r, timeout=900).read(); return d if raw else json.loads(d)
    except urllib.error.HTTPError as e: return {"erro": e.code, "msg": e.read().decode()[:800]}
def acha(o, k):
    if isinstance(o, dict):
        if k in o and isinstance(o[k], str): yield o[k]
        for v in o.values(): yield from acha(v, k)
    elif isinstance(o, list):
        for v in o: yield from acha(v, k)
def limpa(o):
    if isinstance(o, dict): return {k: ("<%d chars>" % len(v) if k == "data" and isinstance(v, str) else limpa(v)) for k, v in o.items()}
    if isinstance(o, list): return [limpa(v) for v in o]
    return o
for cena in c["cenas"]:
    nome = cena["id"]; r = None
    for m in c["modelos"]:
        r = req(f"{B}/interactions", {"model": m, "input": cena["prompt"], "response_format": {"type": "video", "aspect_ratio": c.get("formato", "9:16")}})
        if not (isinstance(r, dict) and r.get("erro") in (400, 404)): break
    json.dump(limpa(r), open(f"gemini-video/{nome}-resposta.json", "w"), ensure_ascii=False, indent=1)
    if "erro" in r: log.append({"cena": nome, "erro": r}); continue
    dados = list(acha(r, "data"))
    if dados:
        open(f"gemini-video/{nome}.mp4", "wb").write(base64.b64decode(max(dados, key=len))); log.append({"cena": nome, "ok": "data", "modelo": m}); continue
    uris = [u for u in acha(r, "uri") if "files/" in u]
    if uris:
        f = uris[0].split("files/")[1].split(":")[0].split("?")[0]
        for _ in range(90):
            s = req(f"{B}/files/{f}")
            if s.get("state") in ("ACTIVE", "FAILED"): break
            time.sleep(10)
        v = req(uris[0] if "download" in uris[0] else f"{B}/files/{f}:download?alt=media", raw=True)
        if isinstance(v, bytes): open(f"gemini-video/{nome}.mp4", "wb").write(v); log.append({"cena": nome, "ok": "uri", "modelo": m})
        else: log.append({"cena": nome, "erro_download": v})
    else: log.append({"cena": nome, "sem_video": True})
json.dump(log, open(f"gemini-video/log-{int(time.time())}.json", "w"), ensure_ascii=False, indent=1); print(log)
