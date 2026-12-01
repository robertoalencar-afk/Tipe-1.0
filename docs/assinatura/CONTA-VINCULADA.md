# Conta do estabelecimento vinculada à assinatura

Regra única no banco: `restaurant_access(rid)` (migração 0036) devolve `full`, `grace` ou `blocked`.

| Situação | Estado |
|---|---|
| Isenta (empresas virtuais `teste-tipe`, `bistro-teste`, `bar-teste`, ou cortesia marcada no backoffice) | full |
| Ativa | full |
| Teste grátis dentro do prazo | full |
| Teste acabou com cartão cadastrado (aguardando 1ª cobrança) | grace por 7 dias |
| Teste acabou sem cartão | blocked |
| Pagamento atrasado (fatura recusada) | grace por 7 dias a partir do 1º aviso, depois blocked |
| Cancelada | grace até o fim do período pago (ou do teste), depois blocked |
| Suspensa pela TIPE | blocked |

**Conta bloqueada:** não abre mesa, conta nem pedido novo (gatilhos em `pdv_orders` e `table_bill_items`, valem para garçom, balcão, totem, pedido pela mesa e PDV integrado). Mesa que já tem conta aberta continua e o cliente sempre paga o que deve: nenhum pagamento é recusado pela assinatura. Módulos (`restaurant_has_module`) desligam. No painel, só Início, Caixa, Histórico, Relatórios, Recebimentos e Assinatura ficam abertos.

**Módulos por plano:** `plan_catalog.included_modules` (backoffice › Planos). Linha em `restaurant_modules` vence o plano (suspenso/cancelado desliga mesmo se o plano incluir). `guest` é módulo contratável.

**Ciclo no painel (dono):** escolher plano até ativar a cobrança; ativar com cartão (Pagar.me); trocar cartão em atraso; reativar depois de cancelar; cancelar sozinho (motivo + digitar CANCELAR). Sem chaves do Pagar.me, o botão leva ao WhatsApp da TIPE.

**Webhook:** status só muda pelo que é reconsultado na API do Pagar.me. Fatura paga → ativa; fatura recusada → atraso; assinatura cancelada → cancelada; assinatura "active" sem fatura paga não libera nada.

**Backoffice (founder com 2FA):** estado de acesso por restaurante, filtro "Carência ou bloqueio", isenção com motivo, estender teste (até 180 dias), módulos incluídos em cada plano. Toda mudança de status/plano/isenção vai para `subscription_events`.

Testes: `tests/db/assinatura.sql` (31 cenários) e `src/lib/tipe/assinatura.test.ts`.

## Contratação com pagamento na hora (migração 0099)

`/cadastro` ("Aderir à Tipe", layout Vitrine: foto do salão fixa à esquerda, três passos à direita e barra com o total) escolhe o plano, cria a conta e cobra na hora a **1ª mensalidade + implantação** (`plan_catalog.setup_price`; desde 01/12/2026 está em 0 em todos os planos, promoção por tempo limitado). Não há teste grátis: com `PAGARME_SECRET_KEY` ligada, `signupRestaurant` zera o `trial_ends_at` e a conta fica bloqueada até o primeiro pagamento. Dono com restaurante já criado usa `/cadastro?pagar=<slug>` (link em Assinatura, "Pagar com Pix").

- Pix e Google Pay geram um pedido avulso no Pagar.me da TIPE (`plano-pagamento.functions.ts`), registrado em `plan_payments` com chave de idempotência.
- A conta só ativa por `settle_plan_payment`, chamada depois de reconsultar o pedido na API (webhook `/api/public/pagarme/webhook` ou a tela de espera do Pix). Valor pago diferente do cobrado vai para `review` e não libera nada. Toda confirmação entra em `subscription_events`.
- Sem cartão recorrente (`manual_billing`), a mensalidade vence em `current_period_end`; depois disso, 7 dias de carência e bloqueio. Pagar de novo soma um mês ao período.
- Apple Pay aparece sem selo de piloto (decisão de 01/12/2026), mas o fluxo real no navegador ainda precisa do merchant ID da Apple Developer. Google Pay exige `PAGARME_TIPE_ACCOUNT_ID` (variável `acc_...`) e `GOOGLE_PAY_MERCHANT_ID`.
- Sem `PAGARME_SECRET_KEY`, a tela avisa que o pagamento on-line ainda não foi ligado e deixa seguir para o painel (o teste do banco continua valendo só nesse caso).

Testes: `tests/db/assinatura-pix.sql` e `src/lib/tipe/plano-pagamento.test.ts`.
