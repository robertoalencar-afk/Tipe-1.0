"""Gera cenas de vídeo e falas dos Reels 058 e 059 no Vertex AI (gasta só o crédito do Google Cloud).
reels/cenas.json: {"cenas":[{id,prompt,refs?,inicio?,dur,res?,task?}], "vozes":[...]}. Pula o que já existe em reels/out."""
import json,os,base64,time,urllib.request,urllib.error
from concurrent.futures import ThreadPoolExecutor
K=os.environ["VERTEX_API_KEY"]; H="https://aiplatform.googleapis.com"; PROJ="gen-lang-client-0587301968"
c=json.load(open("reels/cenas.json")); os.makedirs("reels/out",exist_ok=True)
def req(url,body):
    r=urllib.request.Request(url,data=json.dumps(body).encode(),headers={"x-goog-api-key":K,"Content-Type":"application/json"})
    try: return json.loads(urllib.request.urlopen(r,timeout=900).read())
    except urllib.error.HTTPError as e: return {"erro":e.code,"msg":e.read().decode(errors="replace")[:500]}
    except Exception as e: return {"erro":-1,"msg":str(e)[:300]}
def b64(p): return base64.b64encode(open(p,"rb").read()).decode()
def img(p): return {"bytesBase64Encoded":b64(p),"mimeType":"image/png" if open(p,"rb").read(4)==b"\x89PNG" else "image/jpeg"}
def cena(x):
    out=f"reels/out/{x['id']}.mp4"
    if os.path.exists(out): return
    M=f"{H}/v1/projects/{PROJ}/locations/{c.get('regiao','us-central1')}/publishers/google/models/{x.get('modelo',c['modelo'])}"
    i={"prompt":(c.get("estilo","")+" " if x.get("estilo",True) else "")+x["prompt"]}
    if x.get("inicio"): i["image"]=img(x["inicio"])
    if x.get("fim"): i["lastFrame"]=img(x["fim"])
    if x.get("refs"): i["referenceImages"]=[{"image":img(p),"referenceType":"asset"} for p in x["refs"]]
    P={"aspectRatio":"9:16","durationSeconds":x.get("dur",8),"resolution":x.get("res","1080p"),"sampleCount":x.get("n",1),"personGeneration":"allow_adult","generateAudio":True,"negativePrompt":c.get("evitar","")}
    if "seed" in x: P["seed"]=x["seed"]
    for _ in range(4):
        r=req(M+":predictLongRunning",{"instances":[i],"parameters":P})
        if r.get("erro") not in (429,503): break
        time.sleep(45)
    op=r.get("name"); t=time.time()
    while op and not r.get("done") and "erro" not in r and time.time()-t<1500:
        time.sleep(12); r=req(M+":fetchPredictOperation",{"operationName":op})
    v=(r.get("response") or {}).get("videos",[])
    for k,y in enumerate(v): open(out if k==0 else out[:-4]+f"-{k+1}.mp4","wb").write(base64.b64decode(y["bytesBase64Encoded"]))
    print(x["id"],bool(v),"" if v else json.dumps(r,ensure_ascii=False)[:700],flush=True)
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
def foto(x):  # quadro inicial de uma cena, com o elenco aprovado como referência
    for k in range(1,x.get("n",1)+1):
        out=f"reels/quadros/{x['id']}-{k}.jpg"
        if os.path.exists(out): continue
        pt=[{"inlineData":{"mimeType":"image/jpeg","data":b64(p)}} for p in x.get("refs",[])]+[{"text":c.get("foto_estilo","")+" "+x["prompt"]}]
        for m in c["foto_modelos"]:
            for _ in range(3):
                r=req(f"{H}/v1/publishers/google/models/{m}:generateContent",{"contents":[{"role":"user","parts":pt}],"generationConfig":{"responseModalities":["TEXT","IMAGE"],"imageConfig":{"aspectRatio":"9:16","imageSize":"2K"}}})
                if r.get("erro") not in (429,503): break
                time.sleep(30)
            if "erro" not in r: break
        d=[y["inlineData"]["data"] for g in r.get("candidates",[]) for y in g.get("content",{}).get("parts",[]) if "inlineData" in y]
        print(x["id"],k,m,bool(d),"" if d else str(r)[:400],flush=True)
        if d: open(out,"wb").write(base64.b64decode(d[-1]))
os.makedirs("reels/quadros",exist_ok=True)
with ThreadPoolExecutor(4) as ex: list(ex.map(foto,c.get("fotos",[])))
with ThreadPoolExecutor(6) as ex: list(ex.map(cena,c["cenas"]))
for v in c.get("vozes",[]):
    for i,t in enumerate(v["falas"],1): fala(v,i,t)

def ouvir(p):  # confere falas e defeitos assistindo ao clipe
    o=p+".txt"
    if os.path.exists(o): return
    mt="audio/wav" if p.endswith("wav") else "video/mp4"
    q=("Você é diretor de criação exigente. Assista a este Reel vertical para donos de restaurante. 1) Transcreva as falas com tempo. 2) As legendas batem com as falas e entram na hora? 3) O som de fundo: parece restaurante de verdade, tem palavra inteligível em inglês, chiado ou incomoda a voz? E o olhar do cliente de camisa azul: em algum segundo fica estrábico ou torto? Volume das falas entre cenas, estalos, cortes bruscos, palavra engolida, música? 4) Defeitos visíveis em velocidade normal, com tempo. 5) A história é clara e tem graça? Diga as 3 correções mais importantes." if "conf-" in p else "") or "Transcreva exatamente cada fala em português com o tempo de início e fim em segundos (uma casa decimal). Diga com rigor: o sotaque é do BRASIL ou de PORTUGAL (vogais fechadas, sílabas engolidas)? Há mistura? Alguma palavra é dita de modo estranho (atenção a freezer)? A boca se mexe só durante a fala, ou continua se mexendo antes ou depois dela? Dê nota de 0 a 10 para sotaque, pronúncia e sincronia labial. "+("" if mt=="audio/wav" else "Depois liste, com tempo, qualquer defeito visual (mãos, objetos que surgem ou somem, física errada, texto ou marca visível) e se há música.")+" Responda curto."
    for m in ["gemini-3.8-flash","gemini-3.5-flash","gemini-2.5-flash"]:
        r=req(f"{H}/v1/publishers/google/models/{m}:generateContent",{"contents":[{"role":"user","parts":[{"inlineData":{"mimeType":mt,"data":b64(p)}},{"text":q}]}]})
        if "erro" not in r: break
    try: t=m+"\n"+"".join(y.get("text","") for y in r["candidates"][0]["content"]["parts"])
    except Exception: print("ouvir",p,str(r)[:300],flush=True); return
    open(o,"w").write(t)
import glob
with ThreadPoolExecutor(4) as ex: list(ex.map(ouvir,sorted(glob.glob("reels/out/*.mp4")+glob.glob("reels/out/*.wav"))))

def comparar(x):  # várias tomadas lado a lado, sem dizer qual já foi reprovada
    pt=[]
    for n,p in enumerate(x["arquivos"],1): pt+=[{"text":f"Tomada {n}:"},{"inlineData":{"mimeType":"audio/wav" if p.endswith("wav") else "audio/mp3" if p.endswith("mp3") else "video/mp4","data":b64(p)}}]
    for m in ["gemini-3-pro-preview","gemini-2.5-pro","gemini-3.8-flash"]:
        r=req(f"{H}/v1/publishers/google/models/{m}:generateContent",{"contents":[{"role":"user","parts":pt+[{"text":x["pergunta"]}]}]})
        if "erro" not in r: break
    try: t=m+"\n"+"".join(y.get("text","") for y in r["candidates"][0]["content"]["parts"])
    except Exception: t=str(r)[:500]
    open(f"reels/out/comp-{x['id']}.txt","w").write(t)
for x in c.get("comparar",[]): comparar(x)
