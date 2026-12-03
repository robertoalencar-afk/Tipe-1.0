# Lebre: respostas presas aos dados (análise de 02/12/2026)

## O que aconteceu
Na Central, a pergunta "Quais clientes estão em implantação?" recebeu "Nenhum. O checklist do cliente
'Restaurante aguardando implantação' está zerado: 0/0 etapas". O painel mostrava 5 restaurantes
cadastrados, 4 ativos e o aviso "Restaurante aguardando implantação".

## Causa
1. A consulta estava certa: trouxe o restaurante em implantação com "0/0 etapas do checklist".
2. Quem escreveu a resposta foi um modelo pequeno e gratuito (Rota da Lebre). Ele leu "0/0" como
   "zerado", respondeu "Nenhum" e trocou o título do aviso pelo nome do cliente.
3. Nada conferia a resposta da IA contra os dados. A instrução "não invente" era só texto no prompt.
4. Texto ambíguo nos dados: "0/0 etapas" (checklist nunca criado) e o aviso sem o nome do cliente.
5. Pergunta sem consulta correspondente recebia duas consultas quaisquer e a IA "respondia" assim mesmo.

## Proteções (src/lib/tipe/lebre-conferencia.ts)
- Pergunta direta de dado (quais, quantos, lista, tem algum) na Central: resposta montada só com o
  resultado da consulta, sem IA, com "Confira em ..." no fim.
- Resposta escrita pela IA (resumo, explicação, avisos) é conferida: "nenhum" com itens na consulta
  ou número que não está nos dados derruba a resposta e a Lebre devolve os dados exatos do banco.
- Sem consulta que responda: a Lebre diz que não tem o dado e lista o que sabe responder.
- Gestão: resposta da IA sem proposta de ação que cite número fora do contexto vira "não tenho certeza".
  Perguntas comuns do salão seguem respondidas por regra (lebre-regras.ts, sem IA).
- Dados mais claros: implantação diz a etapa real e "checklist da Central ainda não começou";
  avisos vão como "Aviso: título (cliente)"; o card da Visão geral mostra o nome do cliente.

## Testes
src/lib/tipe/lebre-conferencia.test.ts: o caso real, perguntas comuns da Central e da Gestão,
normalização de números. Nova consulta da Central deve vir com `vazio` e `onde`, e ganhar teste aqui.
