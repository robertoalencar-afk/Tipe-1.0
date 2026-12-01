// Publicação agendada do @tipe.digital pela Graph API, chamada pelo agendador tipe-cron (a cada 5 min).
// Fonte: social-posts/agenda.json (só posts aprovados pelo Roberto) + social-posts/<post>.json/.txt.
// Mídia pública em https://tipe.digital/social/<arquivo>.
// Sem estado: cada post só é tentado nos primeiros 5 min de cada meia hora após o horário (até 6 h),
// então duas chamadas nunca processam o mesmo post ao mesmo tempo; antes de publicar confere as
// legendas recentes para nunca repetir.
const G = "https://graph.facebook.com/v21.0";
const PAGINA = "1445302748676142";
const BASE = "https://tipe.digital/social/";

type Entrada = { quando: string; post: string };
type Post = { type?: string; images: string[]; caption_file: string };

const AGENDA = import.meta.glob("/social-posts/agenda.json", {
  eager: true,
  import: "default",
}) as Record<string, Entrada[]>;
const POSTS = import.meta.glob("/social-posts/*.json", {
  eager: true,
  import: "default",
}) as Record<string, Post>;
const LEGENDAS = import.meta.glob("/social-posts/*.txt", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

export function postDaVez(
  agora: Date,
  agenda: Entrada[] = Object.values(AGENDA)[0] ?? [],
): Entrada | null {
  for (const e of agenda) {
    const atraso = (agora.getTime() - new Date(e.quando).getTime()) / 60000;
    if (atraso >= 0 && atraso < 360 && atraso % 30 < 5) return e;
  }
  return null;
}

async function call(
  token: string,
  path: string,
  params: Record<string, string> = {},
  post = false,
) {
  const q = new URLSearchParams({ ...params, access_token: token });
  const res = post
    ? await fetch(`${G}/${path}`, { method: "POST", body: q })
    : await fetch(`${G}/${path}?${q}`);
  const j = (await res.json()) as Record<string, unknown>;
  if (!res.ok) throw new Error(`graph ${res.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j;
}

async function espera(token: string, id: string) {
  for (let i = 0; i < 90; i++) {
    const s = (await call(token, id, { fields: "status_code" }))["status_code"];
    if (s === "FINISHED") return;
    if (s === "ERROR") throw new Error(`processamento falhou ${id}`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`processamento demorou demais ${id}`);
}

function item(f: string, carrossel: boolean): Record<string, string> {
  const video = f.endsWith(".mp4");
  const p: Record<string, string> = video
    ? { video_url: BASE + f, media_type: carrossel ? "VIDEO" : "REELS" }
    : { image_url: BASE + f };
  if (carrossel) p["is_carousel_item"] = "true";
  return p;
}

export async function publicarAgendado(agora = new Date()) {
  const token = process.env["IG_ACCESS_TOKEN"];
  if (!token) return { ok: false, motivo: "sem IG_ACCESS_TOKEN" };
  const e = postDaVez(agora);
  if (!e) return { ok: true, nada: true };
  const cfg = POSTS[`/social-posts/${e.post}.json`];
  const cap = LEGENDAS[`/social-posts/${cfg?.caption_file}`];
  if (!cfg || !cap) throw new Error(`post ${e.post} sem arquivo ou legenda`);
  const pg = await call(token, PAGINA, { fields: "instagram_business_account" });
  const ig = (pg["instagram_business_account"] as { id?: string } | undefined)?.id;
  if (!ig) throw new Error("Instagram não está ligado à Página Tipe");
  const recentes = ((await call(token, `${ig}/media`, { fields: "caption", limit: "12" }))[
    "data"
  ] ?? []) as { caption?: string }[];
  if (recentes.some((m) => (m.caption ?? "").slice(0, 80) === cap.slice(0, 80)))
    return { ok: true, post: e.post, ja: true };
  let cid: string;
  if (cfg.images.length > 1) {
    const filhos: string[] = [];
    for (const f of cfg.images) {
      const k = String((await call(token, `${ig}/media`, item(f, true), true))["id"]);
      await espera(token, k);
      filhos.push(k);
    }
    cid = String(
      (
        await call(
          token,
          `${ig}/media`,
          { media_type: "CAROUSEL", children: filhos.join(","), caption: cap },
          true,
        )
      )["id"],
    );
  } else {
    cid = String(
      (
        await call(
          token,
          `${ig}/media`,
          { ...item(cfg.images[0] ?? "", false), caption: cap },
          true,
        )
      )["id"],
    );
  }
  await espera(token, cid);
  const pub = await call(token, `${ig}/media_publish`, { creation_id: cid }, true);
  return { ok: true, post: e.post, media: pub["id"] };
}
