// Lebre do cliente (cardápio da mesa e fila de espera). Pública, sem login: só lê o cardápio público
// do restaurante. Proteções: limite por IP, cota diária por restaurante (um restaurante não esgota a
// Lebre dos outros), chave colada nunca vai para a IA, respostas prontas antes de qualquer IA e, na IA,
// só provedores que não treinam com os dados (a pergunta do cliente pode ter dado pessoal).

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  limparResposta,
  perguntaComHistorico,
  pratosNaResposta,
  promptCliente,
  respostaRapida,
  type ContextoCliente,
  type ItemCliente,
} from "./lebre-cliente";
import { readMenuConfig } from "./menu-intelligence";

const Slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{2,64}$/);
const Texto = z.string().trim().min(1).max(400);

export type RespostaCliente = { resposta: string; pratos: string[] };

const OCUPADA = {
  pt: "Estou atendendo muita gente agora. Tente de novo em alguns segundos ou chame o garçom.",
  en: "I'm helping a lot of people right now. Try again in a few seconds or call the waiter.",
  es: "Estoy atendiendo a mucha gente ahora. Intenta de nuevo en unos segundos o llama al mesero.",
} as const;
const COTA = {
  pt: "Por hoje já respondi tudo o que podia por aqui. O garçom te ajuda com qualquer dúvida do cardápio.",
  en: "I've answered all I could for today. The waiter can help with any menu question.",
  es: "Por hoy ya respondí todo lo que podía. El mesero te ayuda con cualquier duda del menú.",
} as const;

export const perguntarLebreCliente = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        slug: Slug,
        onde: z.enum(["mesa", "fila"]),
        idioma: z.enum(["pt", "en", "es"]).default("pt"),
        pergunta: Texto,
        historico: z
          .array(z.object({ de: z.enum(["cliente", "lebre"]), texto: z.string().max(900) }))
          .max(8)
          .default([]),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<RespostaCliente> => {
    const { enforceRate, clientIp } = await import("./security.server");
    await enforceRate(`lebre-cliente:${data.slug}:${clientIp()}`, 10, 60, data.slug);
    const integ = await import("./lebre-integracoes");
    if (integ.pareceSegredo(data.pergunta))
      return {
        resposta:
          "Por segurança, não envie senhas, chaves ou dados de cartão por aqui. Posso ajudar com o cardápio.",
        pratos: [],
      };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as SupabaseClient;
    const { data: r } = await db
      .from("restaurants")
      .select("id, name")
      .eq("slug", data.slug)
      .maybeSingle();
    if (!r) throw new Error("Restaurante não encontrado.");
    const [cats, items] = await Promise.all([
      db.from("pdv_menu_categories").select("id, name").eq("restaurant_id", r.id),
      db
        .from("pdv_menu_items")
        .select("code, name, price, description, allergens, badge, category_id, menu_config")
        .eq("restaurant_id", r.id)
        .eq("available", true)
        .order("position"),
    ]);
    if (cats.error || items.error) throw new Error("Não foi possível ler o cardápio.");
    const nomeCat = new Map((cats.data ?? []).map((c) => [c.id as string, c.name as string]));
    const itens: ItemCliente[] = (items.data ?? []).map((i) => {
      const cfg = readMenuConfig(i.menu_config);
      return {
        code: i.code as string,
        nome: i.name as string,
        preco: Number(i.price),
        categoria: nomeCat.get(i.category_id as string) ?? "Cardápio",
        descricao: i.description as string | null,
        alergenicos: (i.allergens as string[] | null) ?? [],
        dietas: cfg.diets,
        selo: i.badge as string | null,
        indicacaoLebre: Boolean(cfg.lebrePick),
      };
    });
    const ctx: ContextoCliente = { restaurante: r.name as string, onde: data.onde, itens };

    // Respostas prontas não gastam IA nem a cota do restaurante.
    const pronta = respostaRapida(data.pergunta, ctx, data.idioma);
    if (pronta) return { resposta: pronta, pratos: pratosNaResposta(pronta, itens) };

    const { data: cota, error: erroCota } = await db.rpc("lebre_consume", {
      p_scope: `cliente:${data.slug}`,
      p_kind: "public",
    });
    if (erroCota) console.error("lebre_cliente_cota", erroCota.message);
    else if (!(cota as { allowed?: boolean } | null)?.allowed)
      return { resposta: COTA[data.idioma], pratos: [] };

    const { askAI, AIUnavailable } = await import("./ai.server");
    try {
      const bruto = await askAI({
        system: promptCliente(ctx, data.idioma),
        question: perguntaComHistorico(data.pergunta, data.historico),
        maxTokens: 350,
        tarefa: "rapida",
        esperaMaxMs: 6_000,
      });
      const resposta = limparResposta(bruto);
      return { resposta, pratos: pratosNaResposta(resposta, itens) };
    } catch (e) {
      if (!(e instanceof AIUnavailable)) console.error("lebre_cliente", (e as Error).message);
      return { resposta: OCUPADA[data.idioma], pratos: [] };
    }
  });
