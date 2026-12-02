/**
 * Avisos da Central ("Precisa da sua atenção") para a Lebre do fundador: entender o pedido
 * de apagar um aviso, escolher qual, e sugerir a solução de cada tipo. Sem IA: regras puras,
 * testadas em avisos-lebre.test.ts.
 */

export type AvisoLebre = {
  /** Id estável do aviso (ex.: "email:<uuid>", "wa:<uuid>"). */
  id: string;
  /** Texto como aparece na Lebre (ex.: "E-mail com falha de entrega (prospeccao) (x@y.com)"). */
  texto: string;
  /** Onde se resolve (seção da Central). */
  onde?: string | undefined;
};

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** "apague essa notificação", "remove o aviso", "pode limpar as pendências", "ignora esse alerta"... */
export function pedidoApagarAviso(pergunta: string) {
  const p = sem(pergunta);
  const verbo =
    /\b(apag\w*|exclu\w*|remov\w*|dispens\w*|limp\w*|ignor\w*|arquiv\w*|tir\w*|some\w*|sum\w*|delet\w*|descart\w*|resolvid\w*|marc\w* como (lid|resolvid)\w*)\b/;
  const alvo = /\b(notifica\w*|aviso\w*|alerta\w*|pendenci\w*|isso|essa|esse|esta|este)\b/;
  return verbo.test(p) && alvo.test(p);
}

/** Palavras que identificam um aviso: e-mails, nomes e termos do texto (3 letras ou mais). */
function termos(texto: string) {
  const base = sem(texto);
  const emails = base.match(/[a-z0-9._-]+@[a-z0-9.-]+/g) ?? [];
  return [...emails, ...base.split(/[^a-z0-9]+/)].filter(
    (t) =>
      t.length >= 3 &&
      ![
        "prospeccao",
        "falha",
        "entrega",
        "aviso",
        "resposta",
        "sem",
        "com",
        "para",
        "das",
        "dos",
        "mail",
        "www",
      ].includes(t),
  );
}

/**
 * Qual aviso apagar. "todas/todos" = todos; um aviso só = ele; senão o que tiver termos citados
 * na pergunta (e-mail, nome, tipo). Sem nenhum que case, devolve ambiguo para a Lebre perguntar.
 */
export function escolherAvisos(pergunta: string, avisos: AvisoLebre[]) {
  if (!avisos.length) return { alvos: [] as AvisoLebre[], ambiguo: false };
  const p = sem(pergunta);
  if (/\b(todas|todos|tudo)\b/.test(p)) return { alvos: avisos, ambiguo: false };
  if (avisos.length === 1) return { alvos: avisos, ambiguo: false };
  const pontos = avisos.map((a) => ({
    a,
    n: termos(a.texto).filter((t) => p.includes(t)).length,
  }));
  const max = Math.max(...pontos.map((x) => x.n));
  if (max === 0) return { alvos: [] as AvisoLebre[], ambiguo: true };
  return { alvos: pontos.filter((x) => x.n === max).map((x) => x.a), ambiguo: false };
}

/** O que resolve cada tipo de aviso, para a Lebre já sugerir o caminho. */
export function solucaoDoAviso(id: string) {
  const tipo = id.split(":")[0];
  switch (tipo) {
    case "email":
      return "Confira se o endereço está certo (erro de digitação ou caixa inexistente). Se estiver errado, corrija o contato do lead e reenvie pela Caixa de e-mail; se o endereço não existe mais, bloqueie ou tire esse contato da cadência e apague o aviso.";
    case "wa":
      return "Responda a conversa no WhatsApp da Central; a Lebre pode escrever o rascunho da resposta.";
    case "lead":
      return "Faça o primeiro contato com o lead (WhatsApp ou e-mail) e mova a oportunidade de etapa no funil.";
    case "prop":
      return "Retome a proposta com o restaurante e atualize a etapa no funil.";
    case "task":
      return "Conclua a tarefa ou mude a data dela em Comercial > Tarefas.";
    case "sub":
      return "Fale com o restaurante sobre o pagamento da assinatura em atraso (Restaurantes > Assinaturas).";
    case "impl":
      return "Siga o próximo passo da implantação em Restaurantes > Implantações.";
    case "pdv":
      return "Veja o erro em Restaurantes > Integrações e reconecte o PDV; enquanto isso os pedidos seguem pelo Lançamento TIPE.";
    case "wd":
      return "Pague os saques de garçom por Pix em Financeiro > Saques e marque como pagos.";
    default:
      return "Abra o item pela lista para ver o detalhe.";
  }
}

/** Some com o aviso apagado enquanto o fato for o mesmo; volta se acontecer de novo depois. */
export function semDispensados<T extends { id: string; em: string }>(
  itens: T[],
  dispensados: { aviso_id: string; dispensado_em: string }[],
) {
  const quando = new Map(dispensados.map((d) => [d.aviso_id, d.dispensado_em]));
  return itens.filter((a) => {
    const d = quando.get(a.id);
    return !d || new Date(a.em).getTime() > new Date(d).getTime();
  });
}
