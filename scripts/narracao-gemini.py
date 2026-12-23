import json, os, time, base64, urllib.request, urllib.error, urllib.parse
# Com VERTEX_API_KEY o gasto sai do crédito do Google Cloud (Vertex AI); sem ela, usa a chave do AI Studio.
VK = os.environ.get("VERTEX_API_KEY", ""); K = VK or os.environ["GEMINI_API_KEY"]; c = json.load(open("gemini.json"))
B = "https://aiplatform.googleapis.com/v1/publishers/google" if VK else "https://generativelanguage.googleapis.com/v1beta"
os.makedirs("gemini-audio", exist_ok=True); log = []
def req(url, body=None):
    r = urllib.request.Request(url, data=json.dumps(body).encode() if body else None, headers={"x-goog-api-key": K, "Content-Type": "application/json"})
    try: return json.loads(urllib.request.urlopen(r, timeout=180).read())
    except urllib.error.HTTPError as e: return {"erro": e.code, "msg": e.read().decode()[:600]}
v = {} if os.path.exists("gemini-audio/vozes-pt-BR.json") else req(B + "/voices?" + urllib.parse.urlencode({"language_code": "pt-BR", "page_size": 100}))
v and json.dump(v, open("gemini-audio/vozes-pt-BR.json", "w"), ensure_ascii=False, indent=1)
for voz in c["vozes"]:
    os.makedirs(f"gemini-audio/{c.get('prefixo', '')}{voz}", exist_ok=True)
    for i, txt in enumerate(c["cenas"], 1):
        if c.get("so_cenas") and i not in c["so_cenas"]: continue
        time.sleep(c.get("pausa", 0))
        body = {"contents": [{"role": "user", "parts": [{"text": txt, "speech_metadata": {"style": c["estilo"]}}]}],
                "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {"voice": voz}}}}
        r = req(f"{B}/models/{c['modelo']}:generateContent", body)
        for _ in range(4):
            if r.get("erro") != 429: break
            time.sleep(35); r = req(f"{B}/models/{c['modelo']}:generateContent", body)
        if "erro" in r:  # formato antigo
            body["contents"][0]["parts"] = [{"text": c["estilo_texto"] + "\n\n" + txt}]
            body["generationConfig"]["speechConfig"] = {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voz}}}
            r2 = req(f"{B}/models/{c['modelo']}:generateContent", body)
            if "erro" in r2: log.append({"voz": voz, "cena": i, "erro1": r, "erro2": r2}); continue
            r = r2
        p = r["candidates"][0]["content"]["parts"][0]["inlineData"]
        raw = base64.b64decode(p["data"]); ext = "wav" if raw[:4] == b"RIFF" else "pcm"
        open(f"gemini-audio/{c.get('prefixo', '')}{voz}/{i:02d}.{ext}", "wb").write(raw); log.append({"voz": voz, "cena": i, "mime": p.get("mimeType"), "bytes": len(raw)})
json.dump(log, open(f"gemini-audio/log-{int(time.time())}.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(log, ensure_ascii=False)[:3000])
