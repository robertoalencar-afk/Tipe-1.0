// Conferência das respostas da Lebre (Central e Gestão).
//
// Causa do erro de 02/12/2026: na Central, "Quais clientes estão em implantação?" mandou
// para um modelo pequeno os dados certos (1 restaurante em implantação, checklist 0/0) e
// ele respondeu "Nenhum", trocando o título do aviso ("Restaurante aguardando implantação")
// pelo nome do cliente. Nada conferia a resposta contra os dados.
//
// Regras daqui:
// 1. Pergunta direta de dado (quais, quantos, lista) é respondida pelo próprio resultado da
//    consulta, sem IA. A IA não tem como errar o que ela não escreve.
// 2. Quando a IA escreve (resumo, explicação, rascunho), a resposta é conferida: número que
//    não está nos dados ou "nenhum" quando os dados têm itens derruba a resposta da IA e
//    a Lebre devolve os dados do banco, avisando.
// 3. Sem dado para responder, a Lebre diz que não sabe e onde olhar. Nunca deduz.

export type ResultadoConsulta = {
  k: string;
  titulo: string;
  linhas: string[];
  /** true quando a consulta não achou nada (a linha única é só o aviso de vazio). */
  vazio: boolean;
  /** Onde conferir na Central. */
  onde?: string | undefined;
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Pede explicação, opinião, rascunho ou ação: aí a IA escreve (e é conferida). */
const PEDE_IA =
  /\b(por que|porque|como (eu |faco|resolvo|melhoro|posso)|explique|explica|o que (eu )?(faco|devo)|sugira|sugest|ideia|analise|compare|resumo|resum[ae]|semana|executivo|relatorio|escreva|prepare|redija|rascunho|e-?mail|mensagem|aviso|avisos|notificac|botao|apague|apagar)\b/;

/** Pergunta direta de dado: quais, quantos, lista, tem algum, quem está... */
const PERGUNTA_DIRETA =
  /\b(quais?|quantos?|quantas?|lista|liste|listar|mostre|mostra|tem algum|tem alguma|ha algum|ha alguma|existe|quem (esta|sao|e)|qual (e|o|a)|me (diga|fala|mostra)|status|situacao)\b/;

export function perguntaDireta(pergunta: string): boolean {
  const q = semAcento(pergunta);
  if (q.length > 160) return false;
  if (PEDE_IA.test(q)) return false;
  return PERGUNTA_DIRETA.test(q) || q.split(/\s+/).length <= 4;
}

/** Resposta montada só com o que veio do banco. */
export function respostaDosDados(resultados: ResultadoConsulta[], prefixo = ""): string {
  const blocos = resultados.map((r) => {
    const linhas = r.linhas.map((l) => `- ${l}`).join("\n");
    return `**${r.titulo}**\n${linhas}${r.onde ? `\n\nConfira em ${r.onde}.` : ""}`;
  });
  return `${prefixo}${blocos.join("\n\n")}`;
}

/** Números citados num texto, normalizados (1.234,56 → 1234.56; 0/0 → 0 e 0). */
export function numerosDe(texto: string): string[] {
  const achados = texto.match(/\d[\d.,]*/g) ?? [];
  const saida: string[] = [];
  for (const bruto of achados) {
    const limpo = bruto.replace(/[.,]+$/, "");
    if (!limpo) continue;
    // Formato brasileiro: ponto de milhar, vírgula decimal.
    let n = limpo;
    if (/^[\d.]*,\d{1,2}$/.test(n)) n = n.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, "");
    else if (/^\d+\.\d+\.\d+/.test(n) || /,/.test(n)) {
      // datas (02.12.2026) ou listas "1,2,3": cada parte vale.
      saida.push(
        ...n
          .split(/[.,]/)
          .filter(Boolean)
          .map((p) => String(Number(p))),
      );
      continue;
    }
    const v = Number(n);
    if (Number.isFinite(v)) saida.push(String(v));
  }
  return saida;
}

/** Números da resposta que não aparecem nos dados nem na pergunta. */
export function numerosSemFonte(resposta: string, fonte: string): string[] {
  const conhecidos = new Set(numerosDe(fonte));
  // Números "de língua" que não são dado: um, primeiro passo, 24h, 7 dias, 30 dias.
  for (const n of ["0", "1", "2", "24", "7", "30", "100"]) conhecidos.add(n);
  const ano = new Date().getFullYear();
  conhecidos.add(String(ano));
  conhecidos.add(String(ano - 1));
  return [...new Set(numerosDe(resposta).filter((n) => !conhecidos.has(n)))];
}

const NEGA = /(^|[\s*_>:-])(nenhum|nenhuma|nao ha|nao existe|nao tem|ninguem|zero|0\s+[a-z])/;

/**
 * A resposta nega ("nenhum", "não há") um assunto em que a consulta achou itens?
 * Só vale quando todas as consultas usadas acharam algo: num resumo, "nenhum erro de PDV"
 * pode ser verdade mesmo com implantações na fila.
 */
export function negaDadosExistentes(resposta: string, resultados: ResultadoConsulta[]): boolean {
  if (!resultados.length || resultados.some((r) => r.vazio)) return false;
  return NEGA.test(semAcento(resposta));
}

export type Conferencia = { ok: true } | { ok: false; motivo: string };

/** Confere a resposta escrita pela IA contra os dados que ela recebeu. */
export function conferirResposta(
  resposta: string,
  fonte: string,
  resultados: ResultadoConsulta[],
  pergunta = "",
): Conferencia {
  if (!resposta.trim()) return { ok: false, motivo: "resposta vazia" };
  if (negaDadosExistentes(resposta, resultados))
    return { ok: false, motivo: "disse que não havia itens, mas a consulta achou" };
  const soltos = numerosSemFonte(resposta, `${fonte}\n${pergunta}`);
  if (soltos.length) return { ok: false, motivo: `números sem fonte: ${soltos.join(", ")}` };
  return { ok: true };
}

export const NAO_SEI_CENTRAL =
  "Não tenho esse dado nas consultas que posso fazer agora, então não vou chutar. Posso responder sobre implantações, restaurantes que precisam de atenção, leads e funil, WhatsApp, receita dos últimos 30 dias e erros de integração.";

export const NAO_SEI_GESTAO =
  "Não tenho certeza disso com os dados que vejo agora, então prefiro não chutar. Posso dizer as mesas abertas, o valor em aberto, os pagamentos aguardando confirmação, a equipe e o cardápio.";
