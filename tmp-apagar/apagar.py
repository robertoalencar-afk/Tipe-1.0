# Uso único (Roberto aprovou 18/12 16h15): apaga o c029 antigo SÓ depois que o c029b estiver no ar.
import os, sys, json, urllib.request, urllib.parse
G = "https://graph.facebook.com/v21.0"; T = os.environ["IG_ACCESS_TOKEN"]
def call(path, params=None, method="GET"):
    p = dict(params or {}); p["access_token"] = T
    q = urllib.parse.urlencode(p)
    req = urllib.request.Request(f"{G}/{path}?{q}", method=method)
    try: return json.load(urllib.request.urlopen(req))
    except urllib.error.HTTPError as e: print("ERRO", e.code, e.read().decode()); sys.exit(1)
ig = call("1445302748676142", {"fields": "instagram_business_account"})["instagram_business_account"]["id"]
m = call(f"{ig}/media", {"fields": "id,caption,timestamp,permalink", "limit": "10"})["data"]
for x in m: print(x["timestamp"], x["permalink"], (x.get("caption") or "")[:40].replace("\n"," "))
print("SO LISTAGEM")
