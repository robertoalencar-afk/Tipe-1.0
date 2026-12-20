#!/usr/bin/env python3
"""Desliga ou religa o número do WhatsApp da Tipe na Cloud API (Meta).

Roda no GitHub Actions (workflow "Registro do WhatsApp"), com WHATSAPP_TOKEN e
WHATSAPP_PHONE_NUMBER_ID do ambiente producao. Nunca imprime o token.

ACAO:
  status          mostra o estado do número
  desligar        tira o número da API (libera para o app WhatsApp Business)
  pedir_codigo    pede código de verificação por ligação (para religar)
  confirmar_codigo confirma o código recebido (CODIGO)
  religar         registra de novo na API com o PIN de 6 dígitos (PIN)
"""
import json, os, sys, urllib.request, urllib.error

GRAPH = "https://graph.facebook.com/v26.0"
TOKEN = os.environ.get("WHATSAPP_TOKEN", "")
PNID = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "")
ACAO = os.environ.get("ACAO", "status")
PIN = os.environ.get("PIN", "").strip()
CODIGO = os.environ.get("CODIGO", "").strip()


def req(method, path, data=None):
    body = json.dumps(data).encode() if data is not None else None
    h = {"Authorization": f"Bearer {TOKEN}"}
    if body:
        h["Content-Type"] = "application/json"
    r = urllib.request.Request(f"{GRAPH}/{path}", data=body, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        print("Erro da Meta:", e.read().decode()[:800])
        sys.exit(1)


if not TOKEN or not PNID:
    sys.exit("Faltam WHATSAPP_TOKEN/WHATSAPP_PHONE_NUMBER_ID no ambiente producao.")

campos = "display_phone_number,verified_name,code_verification_status,status,platform_type,is_on_biz_app"
if ACAO == "status":
    print(json.dumps(req("GET", f"{PNID}?fields={campos}"), ensure_ascii=False, indent=2))
elif ACAO == "desligar":
    print(req("POST", f"{PNID}/deregister", {}))
elif ACAO == "pedir_codigo":
    print(req("POST", f"{PNID}/request_code", {"code_method": "VOICE", "language": "pt_BR"}))
elif ACAO == "confirmar_codigo":
    if not CODIGO.isdigit():
        sys.exit("Informe o código recebido.")
    print(req("POST", f"{PNID}/verify_code", {"code": CODIGO}))
elif ACAO == "religar":
    if not (PIN.isdigit() and len(PIN) == 6):
        sys.exit("Informe um PIN de 6 dígitos.")
    print(req("POST", f"{PNID}/register", {"messaging_product": "whatsapp", "pin": PIN}))
else:
    sys.exit(f"Ação desconhecida: {ACAO}")
print(json.dumps(req("GET", f"{PNID}?fields={campos}"), ensure_ascii=False, indent=2))
