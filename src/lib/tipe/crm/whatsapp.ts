// Integração preparada com a WhatsApp Business Platform (Cloud API oficial da Meta).
// Só usa os canais oficiais: verificação do webhook (hub.challenge), assinatura
// X-Hub-Signature-256 com o App Secret e envio pela Graph API. Nada de automação de
// WhatsApp Web ou bibliotecas não oficiais.
//
// O endpoint do webhook persiste mensagens e status no Supabase; o envio é feito
// exclusivamente no servidor. Tokens e segredos nunca devem chegar ao navegador.

export const GRAPH_VERSION = "v26.0";

export type WaConfig = {
  token?: string | undefined;
  appSecret?: string | undefined;
  verifyToken?: string | undefined;
  phoneNumberId?: string | undefined;
};

/** Resposta a um botão ou ao formulário nativo (WhatsApp Flow). */
export type WaInterativo =
  | { tipo: "botao"; id: string; titulo: string }
  | { tipo: "formulario"; token: string; dados: Record<string, unknown> };

/** Conversa aberta por anúncio "clique para o WhatsApp" (campo referral da Meta). */
export type WaAnuncio = { id?: string | undefined; titulo?: string | undefined; tipo?: string | undefined };

export type WaInbound = {
  kind: "message";
  interativo?: WaInterativo | undefined;
  anuncio?: WaAnuncio | undefined;
  from: string;
  name?: string | undefined;
  text: string;
  /** A Meta avisou que chegou algo, mas não entrega o conteúdo à API (tipo "unsupported"). */
  semConteudo?: boolean | undefined;
  waMessageId: string;
  at: string;
  phoneNumberId: string;
};
export type WaStatus = {
  kind: "status";
  waMessageId: string;
  status: "sent" | "delivered" | "read" | "failed";
  at: string;
  recipient: string;
  error?: string | undefined;
};
export type WaEvent = WaInbound | WaStatus;

/** GET do webhook: a Meta envia hub.mode=subscribe, hub.verify_token e hub.challenge. */
export function verifySubscription(
  params: URLSearchParams,
  verifyToken: string | undefined,
): { ok: true; challenge: string } | { ok: false; status: number } {
  if (!verifyToken) return { ok: false, status: 503 };
  if (params.get("hub.mode") !== "subscribe" || params.get("hub.verify_token") !== verifyToken)
    return { ok: false, status: 403 };
  return { ok: true, challenge: params.get("hub.challenge") ?? "" };
}

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Confere X-Hub-Signature-256 (HMAC-SHA256 do corpo cru com o App Secret), em tempo constante. */
export async function validSignature(
  rawBody: string,
  header: string | null,
  appSecret: string,
): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const got = header.slice(7);
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

// Formato publicado pela Meta para o campo "messages" do webhook (só o que usamos).
type MetaValue = {
  metadata?: { phone_number_id?: string } | undefined;
  contacts?: { wa_id: string; profile?: { name?: string } }[] | undefined;
  messages?:
    | {
        from: string;
        id: string;
        timestamp: string;
        type: string;
        text?: { body?: string };
        button?: { text?: string };
        referral?: { source_type?: string; source_id?: string; headline?: string; source_url?: string };
        interactive?: {
          type?: string;
          button_reply?: { id?: string; title?: string };
          list_reply?: { id?: string; title?: string };
          nfm_reply?: { response_json?: string; body?: string };
        };
      }[]
    | undefined;
  statuses?:
    | {
        id: string;
        status: string;
        timestamp: string;
        recipient_id: string;
        errors?: { title?: string }[];
      }[]
    | undefined;
};
type Payload = {
  object?: string | undefined;
  entry?: { changes?: { field?: string | undefined; value?: MetaValue | undefined }[] }[];
};

const STATUSES = ["sent", "delivered", "read", "failed"] as const;

/**
 * Texto mostrado na Central quando a Meta manda o tipo "unsupported" (erro 131051):
 * o WhatsApp não entrega o conteúdo à API oficial. Acontece com códigos de
 * verificação enviados por outras empresas (Amazon, bancos), enquetes etc.
 * O conteúdo não existe em lugar nenhum do nosso lado; só dá para pedir de novo por outro canal.
 */
export const AVISO_SEM_CONTEUDO =
  "[Mensagem que o WhatsApp não libera para a Central. Se for um código de verificação (Amazon, banco etc.), peça o código por SMS, e-mail ou ligação.]";

/** Mensagens antigas gravadas como "[unsupported]" ganham o aviso legível na tela. */
export function textoLegivel(body: string | null | undefined): string {
  return body === "[unsupported]" ? AVISO_SEM_CONTEUDO : String(body ?? "");
}

type MetaInteractive = NonNullable<NonNullable<MetaValue["messages"]>[number]["interactive"]>;

function lerInterativo(i: MetaInteractive | undefined): WaInterativo | undefined {
  if (!i) return undefined;
  const r = i.button_reply ?? i.list_reply;
  if ((i.type === "button_reply" || i.type === "list_reply") && r?.id)
    return { tipo: "botao", id: String(r.id).slice(0, 200), titulo: String(r.title ?? "").slice(0, 100) };
  if (i.type === "nfm_reply" && typeof i.nfm_reply?.response_json === "string") {
    try {
      const j = JSON.parse(i.nfm_reply.response_json) as Record<string, unknown>;
      if (j && typeof j === "object" && !Array.isArray(j)) {
        const { flow_token, ...dados } = j;
        return { tipo: "formulario", token: typeof flow_token === "string" ? flow_token : "", dados };
      }
    } catch {
      /* resposta malformada: vira mensagem comum */
    }
  }
  return undefined;
}

/** Converte o corpo do webhook em eventos simples (mensagens de texto e status de entrega). */
export function parseWebhook(body: Payload): WaEvent[] {
  if (body.object !== "whatsapp_business_account") return [];
  const out: WaEvent[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages" || !change.value) continue;
      const v = change.value;
      const phoneNumberId = String(v.metadata?.phone_number_id ?? "");
      const names = new Map<string, string>(
        (v.contacts ?? []).map((c) => [String(c.wa_id), String(c.profile?.name ?? "")]),
      );
      for (const m of v.messages ?? []) {
        const interativo = m.type === "interactive" ? lerInterativo(m.interactive) : undefined;
        const text =
          m.type === "text"
            ? String(m.text?.body ?? "")
            : m.type === "button"
              ? String(m.button?.text ?? "")
              : interativo?.tipo === "botao"
                ? interativo.titulo
                : interativo?.tipo === "formulario"
                  ? "[Formulário de cadastro enviado]"
                  : m.type === "unsupported"
                    ? AVISO_SEM_CONTEUDO
                    : `[${m.type}]`;
        const ref = m.referral;
        const anuncio: WaAnuncio | undefined =
          ref && (ref.source_type === "ad" || ref.source_type === "post")
            ? {
                tipo: String(ref.source_type),
                ...(ref.source_id ? { id: String(ref.source_id).slice(0, 80) } : {}),
                ...(ref.headline ? { titulo: String(ref.headline).slice(0, 120) } : {}),
              }
            : undefined;
        out.push({
          kind: "message",
          ...(interativo ? { interativo } : {}),
          ...(anuncio ? { anuncio } : {}),
          ...(m.type === "unsupported" ? { semConteudo: true } : {}),
          from: String(m.from),
          name: names.get(String(m.from)) || undefined,
          text,
          waMessageId: String(m.id),
          at: new Date(Number(m.timestamp) * 1000).toISOString(),
          phoneNumberId,
        });
      }
      for (const s of v.statuses ?? []) {
        const status = STATUSES.find((x) => x === s.status);
        if (!status) continue;
        out.push({
          kind: "status",
          waMessageId: String(s.id),
          status,
          at: new Date(Number(s.timestamp) * 1000).toISOString(),
          recipient: String(s.recipient_id),
          error: s.errors?.[0]?.title,
        });
      }
    }
  }
  return out;
}

/** Envio oficial de texto. Fora da janela de 24h a Meta exige modelo aprovado (sendTemplate). */
export async function sendText(
  cfg: { token: string; phoneNumberId: string },
  to: string,
  body: string,
  fetcher: typeof fetch = fetch,
) {
  return graph(
    cfg,
    { messaging_product: "whatsapp", to, type: "text", text: { body, preview_url: false } },
    fetcher,
  );
}

/** Mensagem interativa (botões de resposta ou formulário nativo). Só dentro da janela de 24 h. */
export async function sendInteractive(
  cfg: { token: string; phoneNumberId: string },
  to: string,
  interactive: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
) {
  return graph(cfg, { messaging_product: "whatsapp", to, type: "interactive", interactive }, fetcher);
}

/** Vídeo por link público (MP4 H.264, até 16 MB). Só dentro da janela de 24 h. */
export async function sendVideo(
  cfg: { token: string; phoneNumberId: string },
  to: string,
  link: string,
  caption: string,
  fetcher: typeof fetch = fetch,
) {
  return graph(
    cfg,
    { messaging_product: "whatsapp", to, type: "video", video: { link, caption: caption.slice(0, 1024) } },
    fetcher,
  );
}

export async function sendTemplate(
  cfg: { token: string; phoneNumberId: string },
  to: string,
  name: string,
  params: string[],
  fetcher: typeof fetch = fetch,
) {
  return graph(
    cfg,
    {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name,
        language: { code: "pt_BR" },
        components: params.length
          ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }]
          : [],
      },
    },
    fetcher,
  );
}

async function graph(
  cfg: { token: string; phoneNumberId: string },
  payload: unknown,
  fetcher: typeof fetch,
) {
  const res = await fetcher(
    `https://graph.facebook.com/${GRAPH_VERSION}/${cfg.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    messages?: { id: string }[];
    error?: { message?: string | undefined; code?: number | undefined };
  };
  if (!res.ok)
    return {
      ok: false as const,
      error: json.error?.message ?? `Falha ${res.status}`,
      code: json.error?.code,
      retry: res.status === 429 || res.status >= 500,
    };
  return { ok: true as const, id: json.messages?.[0]?.id ?? "" };
}

export const STATUS_LABEL: Record<WaStatus["status"], string> = {
  sent: "Enviada",
  delivered: "Entregue",
  read: "Lida",
  failed: "Falhou",
};
