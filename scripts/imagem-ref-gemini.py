"""Gera imagens com Gemini usando imagens de referência. imagens.json: {"modelo","base","cenas":{nome:{"texto","refs":[...],"aspecto"}},"versoes"}"""
import base64, json, os, time, urllib.request, urllib.error
cfg = json.load(open("imagens.json")); key = os.environ["GEMINI_API_KEY"]
model = cfg.get("modelo", "gemini-3-pro-image-preview"); os.makedirs("gemini-img", exist_ok=True)
for nome, c in cfg["cenas"].items():
    parts = [{"inlineData": {"mimeType": "image/png", "data": base64.b64encode(open(r, "rb").read()).decode()}} for r in c.get("refs", [])]
    parts.append({"text": cfg.get("base", "") + c["texto"]})
    for v in range(1, cfg.get("versoes", 1) + 1):
        body = {"contents": [{"parts": parts}], "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": c.get("aspecto", "4:5")}}}
        req = urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                                     data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": key})
        for tent in range(3):
            try:
                out = json.load(urllib.request.urlopen(req, timeout=280))
                img = next(p["inlineData"]["data"] for p in out["candidates"][0]["content"]["parts"] if "inlineData" in p)
                open(f"gemini-img/{nome}-v{v}.jpg", "wb").write(base64.b64decode(img)); print("ok", nome, v); break
            except urllib.error.HTTPError as e:
                print("erro", e.code, nome, v, e.read().decode()[:300]); time.sleep(20)
            except Exception as e:
                print("erro", nome, v, str(e)[:300]); time.sleep(10)
