# Cadastro do restaurante pelo WhatsApp (formulário nativo)

Quem escreve no WhatsApp comercial e diz que quer aderir ("quero contratar", "como faço para aderir?")
recebe da Lebre um botão **Preencher cadastro** que abre um formulário do próprio WhatsApp (WhatsApp Flow).

1. Formulário com 4 campos: CNPJ, nome, e-mail e número de mesas. O plano sai das mesas, como no /cadastro.
2. A Tipe busca razão social e endereço pelo CNPJ (BrasilAPI, grátis) e pergunta com botões
   **Está certo ✅** / **Preciso corrigir ❌**.
3. "Está certo" manda o link `tipe.digital/cadastro?wa=...` com tudo preenchido: falta aceitar os termos e pagar.
   "Preciso corrigir" reabre o formulário preenchido, com um campo de endereço (para unidade com endereço diferente do CNPJ).
4. O lead nasce no CRM (quente), com atividade "Formulário de cadastro preenchido" e, no "Está certo",
   a tarefa "Acompanhar adesão".

O link vale 7 dias. O formulário é estático (sem endpoint), então não precisa de chave de criptografia.
Sem o Flow publicado, a Lebre manda o link do /cadastro no lugar do formulário.

## Passo a passo no Meta (uma vez só)

1. Abra o **WhatsApp Manager**: business.facebook.com › WhatsApp Manager › **Ferramentas da conta** › **Flows**.
2. **Criar Flow**: nome `Aderir à Tipe`, categoria **Inscrever-se** (Sign up), modelo **Padrão/Nenhum**.
3. No editor, apague o JSON que aparece e cole o conteúdo de [`flow-cadastro.json`](./flow-cadastro.json). Confira a prévia à direita.
4. **Salvar** e depois **Publicar**. (Flow publicado não pode ser editado; para mudar, use "Clonar".)
5. Copie o **ID do Flow** (número que aparece na lista de Flows).
6. GitHub › repositório › Settings › Environments › **producao** › Variables › **New variable**:
   `WHATSAPP_FLOW_CADASTRO_ID` = o ID copiado.
7. Rode o workflow **Deploy** (ou espere o próximo merge). Teste mandando "quero aderir" para (85) 3179-0290.

Teste antes de publicar (opcional): deixe o Flow em rascunho, crie também a variável
`WHATSAPP_FLOW_CADASTRO_MODO` = `draft` e rode o Deploy. Depois de publicar, apague essa variável.

Código: `src/lib/tipe/crm/cadastro-whatsapp.ts` (regras e JSON do Flow), `cadastro-whatsapp.server.ts`
(CNPJ, envio e banco), migração `0103_whatsapp_cadastro.sql`. O teste garante que o JSON deste diretório
é o mesmo do código.
