# Padrão visual: Central e Gestão andam juntas

Regra do Roberto (17/11/2026): a Central Tipe e o Tipe Gestão têm o mesmo visual e se movem juntos. Mudou um, muda o outro.

Os dois usam o mesmo `Shell` (`src/components/tipe/painel/Shell.tsx`) e os mesmos componentes de `painel/ui` (Kpi, Painel, Tabela, Segmentado, StatusBadge, Esqueleto, Aviso). Ficam iguais por construção:

- exceção pedida pelo Roberto (02/12/2026): a Gestão usa `layout="lateral"` (barra lateral fixa com todos os grupos: Dia a dia, Caixa e vendas, Cardápio e mesas, Equipe, Restaurante, Ajuda; no topo, caminho da página e os mesmos botões redondos). A Central segue com o cabeçalho de pílulas. Cores, tokens, Lebre e componentes continuam iguais;
- Gestão: no primeiro acesso de cada pessoa, o guia da Lebre (`GuiaLebre`, passos em `src/lib/tipe/guia-gestao.ts`) abre tela por tela, só as que ela pode ver; dá para rever em Como funciona ou no menu da conta;
- Central, desde 02/12/2026: o mesmo padrão do CRM (`/crm`): cabeçalho com a marca em pílula, um grupo do menu por pílula (até 5 grupos a partir de 1024 px; com mais, a partir de 1280 px) e as páginas do grupo ativo em pílulas menores logo abaixo;
- botões redondos à direita: busca (Ctrl+K), ações rápidas (+, só com atalhos que a pessoa pode abrir), Lebre e avatar com o menu da conta (Sair);
- cartão de contexto em pílula à direita da subnavegação (Gestão: logo e nome do restaurante; Central: marca Tipe e papel); no celular ele fica no topo da gaveta, que mostra todos os grupos;
- Lebre só no botão "Conversar com a Lebre" do topo, com o número de avisos; sem sino e sem Lebre flutuante (Central e Gestão). Ao abrir, a Lebre lista cada aviso pelo nome; no Início, um destaque mostra a primeira pendência com "Resolver";
- cores do tema `crm-theme` (fundo claro acinzentado, cartões brancos, azul-marinho e turquesa), aplicado no `<html>` pelo `Shell`; espaçamentos e cores sempre pelos tokens (nunca cor fixa).

Ao criar tela nova em qualquer um dos dois: use `painel/ui`, não crie tabela, cartão ou aba próprios. O teste `padrao-paineis.test.ts` falha se um dos dois deixar de usar o `Shell` ou a Lebre.
