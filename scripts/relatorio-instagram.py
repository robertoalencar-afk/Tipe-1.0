"""Relatório dos últimos posts do @tipe.digital (alcance, salvamentos, compartilhamentos, interações).
Sai no resumo da execução do workflow "Relatório do Instagram" e no log. Usa IG_ACCESS_TOKEN."""
import os, json, urllib.request, urllib.parse
G = "https://graph.facebook.com/v21.0"; T = os.environ["IG_ACCESS_TOKEN"]
def call(path, **p):
    p["access_token"] = T
    try: return json.load(urllib.request.urlopen(f"{G}/{path}?{urllib.parse.urlencode(p)}"))
    except urllib.error.HTTPError as e: return {"erro": e.read().decode()[:200]}
ig = call("1445302748676142", fields="instagram_business_account")["instagram_business_account"]["id"]
conta = call(ig, fields="followers_count,media_count")
linhas = [f"Seguidores: {conta.get('followers_count')} · posts: {conta.get('media_count')}", "",
          "| Data (UTC) | Post | Tipo | Curt. | Coment. | Alcance | Salv. | Compart. | Interações | Salv./alcance | Compart./alcance |", "|---|---|---|---|---|---|---|---|---|---|---|"]
erros = []
for m in call(f"{ig}/media", fields="id,caption,media_type,timestamp,permalink,like_count,comments_count", limit="20").get("data", []):
    ins = call(f"{m['id']}/insights", metric="reach,saved,shares,total_interactions")
    if "erro" in ins and not erros: erros.append(f"Insights indisponíveis (1º erro): {ins['erro']}")
    v = {d["name"]: d["values"][0]["value"] for d in ins.get("data", [])}
    r = v.get("reach") or 0
    pct = lambda k: f"{100*v.get(k,0)/r:.1f}%" if r else "—"
    tit = (m.get("caption") or "").split("\n")[0][:45].replace("|", "/")
    linhas.append(f"| {m['timestamp'][:16]} | [{tit}]({m['permalink']}) | {m['media_type']} | {m.get('like_count','—')} | {m.get('comments_count','—')} | {r} | {v.get('saved','—')} | {v.get('shares','—')} | {v.get('total_interactions','—')} | {pct('saved')} | {pct('shares')} |")
out = "\n".join(linhas + ([""] + erros if erros else [])); print(out)
if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a").write("## Instagram @tipe.digital\n\n" + out + "\n")
