import json,os,urllib.request,urllib.error
K=os.environ["VERTEX_API_KEY"]; H="https://aiplatform.googleapis.com"; P="projects/gen-lang-client-0587301968/locations/"
def req(u,b):
    r=urllib.request.Request(H+u,data=json.dumps(b).encode(),headers={"x-goog-api-key":K,"Content-Type":"application/json"})
    try: return urllib.request.urlopen(r,timeout=120).read().decode()[:300]
    except urllib.error.HTTPError as e: return f"ERRO {e.code} "+" ".join(e.read().decode(errors="replace").split())[:260]
    except Exception as e: return str(e)[:200]
g={"contents":[{"role":"user","parts":[{"text":"A domino falls on a wooden table."}]}],"generationConfig":{"responseModalities":["VIDEO"]}}
print("omni gc |",req("/v1beta1/publishers/google/models/gemini-omni-1.2-flash:generateContent",g))
# nome de operação inexistente: só confere se o método aceita a chave, sem gerar vídeo
for m in ["veo-3.1-generate-001","veo-3.1-fast-generate-001","veo-3.1-lite-generate-001","veo-4.0-generate-001","veo-3.0-generate-001"]:
    for pre in ["/v1/publishers/google/models/",f"/v1/{P}global/publishers/google/models/",f"/v1/{P}us-central1/publishers/google/models/"]:
        print(m,pre[-45:],"|",req(pre+m+":predictLongRunning",{"instances":[],"parameters":{}}))
