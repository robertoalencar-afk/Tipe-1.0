# Implantação pela Lebre no WhatsApp

Depois que o Pagar.me confirma o pagamento do plano (`settle_plan_payment` = `paid`), a Lebre
acompanha a implantação do restaurante pelo WhatsApp oficial (85) 3179-0290.

## Como funciona

1. **Início** (`iniciarImplantacao`, chamado em `plano-pagamento.server.ts`): acha a conversa do
   cadastro pelo WhatsApp (mesmo e-mail do dono) ou usa o WhatsApp informado no `/cadastro`.
   Cria a linha em `wa_implantacoes` (uma por restaurante, idempotente) e marca a conversa como
   etapa `cliente`.
2. **Boas-vindas**: ensina o login (`tipe.digital/entrar` + e-mail da conta). Senha nunca vai pelo
   WhatsApp: quem não criou ou esqueceu recebe o link `tipe.digital/esqueci-a-senha`, que manda um
   link seguro para o e-mail. Botões: Começar agora, Ajuda com o login, Falar com a equipe.
3. **Passo a passo**: cardápio, mesas e QR Codes, conta de recebimento, equipe, logomarca. A Lebre
   confere no banco o que já foi feito e explica só o próximo passo.
4. **Lembretes** (agendador `tipe-cron`, rota `/api/public/implantacao/lembretes`, a cada 5 min):
   1, 3, 7 e 14 dias depois das boas-vindas, só do que falta, de segunda a sábado das 9h às 19h
   (Fortaleza), e nunca para quem falou com a Lebre nas últimas 20 h. Tudo pronto: mensagem de
   parabéns e status `concluida`.
5. **Dúvidas**: a Lebre responde como suporte (IA gratuita da Rota da Lebre, com os fatos da Tipe
   e o guia da Gestão). Cobrança, erro, reclamação, "cancelar" ou pedido de pessoa: a conversa vai
   para a Central (`precisa_humano`) e vira tarefa no CRM.
6. "Parar de receber" pausa a implantação e entra no opt-out comum.

## Janela de 24 h e modelos da Meta

Dentro da janela (cliente escreveu há menos de 24 h) a Lebre manda texto e botões. Fora dela só
sai modelo aprovado. Sem a variável `WHATSAPP_IMPLANTACAO_MODELOS=aprovados` (GitHub, ambiente
`producao`), as boas-vindas ficam guardadas e o agendador tenta de hora em hora por 3 dias.

Modelos (idioma **Português (BR)**), criados em 03/12/2026 e cadastrados no WhatsApp Manager ›
Modelos de mensagem. Textos exatos em `MODELOS_IMPLANTACAO` (`src/lib/tipe/crm/implantacao-whatsapp.ts`):

| Nome | Categoria | Variáveis | Botões de resposta rápida |
| --- | --- | --- | --- |
| `tipe_implantacao_inicio` | Utilidade | nome, restaurante | Começar agora · Ajuda com o login · Falar com a equipe |
| `tipe_implantacao_lembrete` | Marketing (a Meta não aceitou como Utilidade) | nome, restaurante, o que falta | Começar agora · Falar com a equipe |
| `tipe_implantacao_concluida` | Utilidade | nome, restaurante | (nenhum) |

A primeira versão (`tipe_implantacao_boas_vindas`, com links de login e senha no texto) foi
rejeitada pela Meta na hora. Por isso o modelo de início não traz links: o passo a passo do login
sai em texto quando a pessoa toca **Ajuda com o login** ou **Começar agora** (janela aberta).

Depois de aprovados: criar a variável `WHATSAPP_IMPLANTACAO_MODELOS` = `aprovados` no ambiente
`producao` e rodar **Publicar**. Envio de modelo exige forma de pagamento cadastrada no WhatsApp
Manager.
