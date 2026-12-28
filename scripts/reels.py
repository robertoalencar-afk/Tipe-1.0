"""Gera cenas de vídeo e falas dos Reels 058 e 059 no Vertex AI (gasta só o crédito do Google Cloud).
reels/cenas.json: {"cenas":[{id,prompt,refs?,inicio?,dur,res?,task?}], "voz":{...}}. Pula o que já existe em reels/out."""
import json,os,base64,time,urllib.request,urllib.error
from concurrent.futures import ThreadPoolExecutor
K=os.environ["VERTEX_API_KEY"]; H="https://aiplatform.googleapis.com"; PROJ="gen-lang-client-0587301968"
c=json.load(open("reels/cenas.json")); os.makedirs("reels/out",exist_ok=True)
URLS=[f"{H}/v1beta1/projects/{PROJ}/locations/global/interactions",f"{H}/v1beta1/interactions",f"{H}/v1/projects/{PROJ}/locations/global/interactions"]
def req(url,body):
    r=urllib.request.Request(url,data=json.dumps(body).encode(),headers={"x-goog-api-key":K,"Content-Type":"application/json"})
    try: return json.loads(urllib.request.urlopen(r,timeout=900).read())
    except urllib.error.HTTPError as e: return {"erro":e.code,"msg":e.read().decode(errors="replace")[:500]}
    except Exception as e: return {"erro":-1,"msg":str(e)[:300]}
def acha(o):
    if isinstance(o,dict):
        if isinstance(o.get("data"),str): yield o["data"]
        for v in o.values(): yield from acha(v)
    elif isinstance(o,list):
        for v in o: yield from acha(v)
def b64(p): return base64.b64encode(open(p,"rb").read()).decode()
def cena(x):
    out=f"reels/out/{x['id']}.mp4"
    if os.path.exists(out): return
    imgs=[x["inicio"]] if x.get("inicio") else x.get("refs",[])
    inp=[{"type":"text","text":(c.get("estilo","")+" " if x.get("estilo",True) else "")+x.get("prompt","")}]+[{"type":"image","mime_type":"image/jpeg","data":b64(p)} for p in imgs]
    if x.get("video"): inp=(inp if x.get("prompt") else [])+[{"type":"video","mime_type":"video/mp4","data":b64(x["video"])}]
    task=x.get("task") or ("image_to_video" if x.get("inicio") else "reference_to_video" if imgs else "text_to_video")
    rf={"type":"video","resolution":x.get("res","720p")}
    if task!="upscale": rf|={"aspect_ratio":"9:16","duration":f"{x.get('dur',6)}s"}
    body={"model":c["modelo"],"input":inp,"generation_config":{"video_config":{"task":task}},"response_format":rf}
    log=[]
    for u in URLS:
        for _ in range(4):
            r=req(u,body)
            if r.get("erro") not in (429,503): break
            time.sleep(40)
        if "erro" not in r: break
        log.append({"url":u.split(".com")[1],**r})
        if r["erro"] not in (401,403,404): break
    d=list(acha(r))
    if d: open(out,"wb").write(base64.b64decode(max(d,key=len)))
    json.dump({"ok":bool(d),"erros":log,"uso":r.get("usage"),"status":r.get("status")},open(f"reels/out/{x['id']}.json","w"),ensure_ascii=False,indent=1); print(x["id"],bool(d),str(log)[:600],flush=True)
def fala(v,i,txt):
    out=f"reels/out/voz-{v['id']}-{i:02d}.wav"
    if os.path.exists(out): return
    b={"contents":[{"role":"user","parts":[{"text":txt,"speech_metadata":{"style":v["estilo"]}}]}],"generationConfig":{"responseModalities":["AUDIO"],"speechConfig":{"voiceConfig":{"voice":v["voz"]}}}}
    for _ in range(4):
        r=req(f"{H}/v1/publishers/google/models/{v['modelo']}:generateContent",b)
        if r.get("erro")!=429: break
        time.sleep(35)
    if "erro" in r: print("voz",i,r,flush=True); return
    open(out,"wb").write(base64.b64decode(r["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])); time.sleep(4)
with ThreadPoolExecutor(3) as ex: list(ex.map(cena,c["cenas"]))
for v in c.get("vozes",[]):
    for i,t in enumerate(v["falas"],1): fala(v,i,t)
