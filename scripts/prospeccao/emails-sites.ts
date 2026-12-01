/**
 * Completa o e-mail de contato dos restaurantes que têm site e ainda não têm e-mail.
 * Lê só a página inicial e a página de contato do próprio site (dado público da empresa),
 * respeita robots.txt, 1 site por vez e no máximo LIMITE sites por execução.
 * Nunca sobrescreve um e-mail existente e pula quem está na lista de supressão (crm_optout).
 *
 *   DATABASE_URL=postgres://... bun scripts/prospeccao/emails-sites.ts
 */
import { emailsDoHtml } from "../../src/lib/tipe/prospeccao";

const LIMITE = Number(process.env.LIMITE ?? 200);
const UA = "TipeBot/1.0 (+https://tipe.digital/legal/privacidade)";

async function baixar(url: string): Promise<string> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(8000) });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("html")) return "";
    return (await r.text()).slice(0, 600_000);
  } catch {
    return "";
  }
}

async function permitido(base: URL): Promise<boolean> {
  try {
    const r = await fetch(new URL("/robots.txt", base), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return true;
    let todos = false;
    for (const linha of (await r.text()).split("\n")) {
      const [k, ...v] = linha.split(":");
      const chave = k?.trim().toLowerCase();
      const valor = v.join(":").trim();
      if (chave === "user-agent") todos = valor === "*" || /tipebot/i.test(valor);
      else if (todos && chave === "disallow" && valor === "/") return false;
    }
    return true;
  } catch {
    return true;
  }
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("exige DATABASE_URL");
const { default: postgres } = await import("postgres");
const sql = postgres(url, { max: 1, ssl: url.includes("localhost") ? false : "require", onnotice: () => {} });
try {
  const bloqueio = new Set((await sql<{ value: string }[]>`select value from public.crm_optout where kind = 'email'`).map((r) => r.value));
  const alvos = await sql<{ id: string; website: string }[]>`
    select id, website from public.crm_prospects
     where email is null and website is not null and status in ('novo', 'em_contato')
       and website not ilike '%instagram.com%' and website not ilike '%facebook.com%' and website not ilike '%ifood%'
     order by score desc limit ${LIMITE}`;
  let achados = 0;
  for (const a of alvos) {
    let base: URL;
    try {
      base = new URL(a.website.startsWith("http") ? a.website : `https://${a.website}`);
    } catch {
      continue;
    }
    if (!(await permitido(base))) continue;
    let emails = emailsDoHtml(await baixar(base.href), base.href);
    for (const pagina of ["/contato", "/contact", "/fale-conosco"]) {
      if (emails.length) break;
      emails = emailsDoHtml(await baixar(new URL(pagina, base).href), base.href);
    }
    const email = emails.find((e) => !bloqueio.has(e));
    if (email) {
      await sql`update public.crm_prospects set email = ${email}, updated_at = now() where id = ${a.id} and email is null`;
      achados++;
    }
  }
  console.log(`sites lidos: ${alvos.length}, e-mails encontrados: ${achados}`);
} finally {
  await sql.end();
}
