# Prospecção ativa de restaurantes

Máquina de leads outbound da Tipe, dentro da Central (Comercial > Prospecção). Não é um CRM à parte:
quando o restaurante responde e há um contato real, ele vira `restaurant_leads` e entra no funil
existente (o gatilho `crm_on_lead_created` cria oportunidade + tarefa).

## Fluxo

1. **Coleta** (`scripts/prospeccao/coletar-osm.ts`, workflow *Prospecção de restaurantes*): consulta o
   OpenStreetMap (Overpass) pelo município, normaliza telefone/site/Instagram, remove duplicados,
   pontua e grava em `crm_prospects`. Reexecutar atualiza dados e score, mas nunca mexe em status,
   cadência ou histórico. Toda segunda às 6h (Fortaleza) roda sozinha para Fortaleza, Caucaia, Eusébio, Aquiraz e Maracanaú; outras cidades pelo disparo manual.
2. **Fila do dia**: quem respondeu, os toques vencidos da cadência e os 20 melhores novos (ritmo sustentável).
3. **Cadência leve** (aprovada em 01/12/2026, conteúdo útil antes da venda): D0 WhatsApp oferecendo o guia
   gratuito `/guia/girar-mesas`, D4 WhatsApp com o simulador, D7 Instagram (seguir e curtir, sem DM), D10
   WhatsApp de encerramento. Quem responde recebe pronto o link do guia. Sem telefone, o canal cai para
   Instagram, e-mail ou visita. **WhatsApp sai só pelo número comercial da Tipe, (85) 3179-0290, pela Cloud
   API** (regra do Roberto, 14/12/2026): nunca por wa.me nem por WhatsApp pessoal. Botão "Enviar pelo WhatsApp
   da Tipe" na ficha, com confirmação: primeiro contato = modelo aprovado pela Meta (`tipe_prospeccao_guia`,
   `tipe_prospeccao_simulador`, `tipe_prospeccao_encerramento`, Marketing, pt_BR, textos em
   `MODELOS_PROSPECCAO` de `src/lib/tipe/prospeccao.ts`); depois que o restaurante responde, texto livre
   dentro da janela de 24 h. Bloqueia opt-out (`crm_optout` e conversa), limite diário
   `PROSPECCAO_WHATSAPP_LIMITE_DIA` (padrão 20), registra o toque e a conversa aparece em Central › WhatsApp,
   onde a Lebre responde. Liberar modelos: variável `WHATSAPP_PROSPECCAO_MODELOS=aprovados` no ambiente
   producao + Publicar. Exige forma de pagamento na conta de mensagens da Meta.
4. **E-mail automático**: nos dias úteis às 9h10 (Fortaleza) o `tipe-cron` chama
   `/api/public/prospeccao/email-diario`, que manda o lote do dia (D0/D3/D8, até `PROSPECCAO_EMAIL_LIMITE_DIA`,
   padrão 30). Quem responde o e-mail sai da sequência e vai para o topo da fila; "SAIR" vira opt-out.
   Desliga com `PROSPECCAO_EMAIL_AUTO=0`.
5. **Mais e-mails**: depois da coleta, `scripts/prospeccao/emails-sites.ts` lê a página inicial e a de contato
   do site de cada restaurante (respeita robots.txt) e grava o e-mail público que achar.
6. **Relatório diário** (workflow *Relatório do comercial*, 7h40): só contagens, sem dados pessoais.
7. **Conversão**: "Interessado" pede nome, cargo e e-mail do contato e cria o lead no funil.

## Score (0 a 100) e faixas

Tipo de casa (serviço à mesa), canal de contato (celular/WhatsApp > fixo), Instagram, site, e-mail,
polo gastronômico (Varjota/Meireles/Mucuripe, Aldeota, Praia de Iracema, Cocó, Papicu), atende à noite,
cozinha de salão, nota/avaliações (quando houver Google Places). Rede/franquia e falta de canal perdem pontos.
Faixa A ≥ 65, B ≥ 45, C < 45. Regras em `src/lib/tipe/prospeccao.ts` (`pontuar`), com testes.

## Fontes

- **OpenStreetMap** (padrão): gratuito, licença ODbL, atribuição "© colaboradores do OpenStreetMap" na tela.
  Cobertura de telefone/horário é parcial; o score já considera isso.
- **Google Places API** (próximo passo, opcional): traz telefone, nota e nº de avaliações com mais cobertura.
  Exige chave e cartão no Google Cloud (há crédito mensal gratuito). Só ativar com o ok do Roberto.
  O esquema já tem `rating`, `reviews_count` e `source = 'google_places'`.
- Não raspar o Google Maps (viola os termos).

## LGPD

- Só dados públicos de empresa. Base legal: legítimo interesse (art. 7º, IX) para contato B2B.
- Toda mensagem escrita oferece a saída ("responda SAIR"). "Pediu para não receber" ou "Não contatar mais"
  grava telefone, e-mail, Instagram e a referência da fonte em `crm_optout`; a coleta pula esses registros.
- Retenção: descartados e opt-outs sem lead somem após 12 meses (`crm_prospects_retencao()`, chamada a cada coleta).
  A lista de supressão guarda só a chave, não o restante dos dados.
- Acesso: founder ou equipe interna com a seção Comercial, sempre com 2FA; escrita só pelo servidor.

## Rodar à mão

```bash
CIDADE=Fortaleza UF=CE DDD=85 bun scripts/prospeccao/coletar-osm.ts            # só CSV/JSON em prospeccao-saida/
GRAVAR=1 DATABASE_URL=postgres://... bun scripts/prospeccao/coletar-osm.ts      # grava no banco
```

## Diagnóstico do funil (02/12/2026) e ajustes

Medido em produção (relatório só leitura + teste de fumaça `scripts/comercial/teste-funil-producao.cjs`):

- Formulário do site funciona (envio real ok), mas **nunca entrou lead real** pelo site: só 2 leads de QA (10/11).
- O Cloudflare Web Analytics já estava ligado no domínio, mas o **CSP bloqueava o script** dele: zero medição de visitas. Liberado `static.cloudflareinsights.com` / `cloudflareinsights.com` (sem cookies).
- E-mail frio: só 32 endereços públicos na base (de 1.433); 18 enviados, 1 falha. O Resend nunca mandou evento de entrega (tabela `email_events` vazia) → falta cadastrar o webhook no Resend com `RESEND_WEBHOOK_SECRET` no Worker.
- WhatsApp: o canal que funciona (3 conversas, 1 demo quente vinda do site), mas a demo **não virava lead** porque o CRM exigia e-mail. Migração 0102 deixa o e-mail opcional e recupera essas conversas.
- Base: 169 restaurantes A/B com WhatsApp e 158 com Instagram, nenhum toque manual desde 23/11.

Mudanças: `/ig` (link da bio, marca origem Instagram), WhatsApp com mensagem por origem, formulário com 4 campos obrigatórios, 1º e-mail frio curto sem imagem com o guia, relatório diário com entregabilidade e motivo de falha.
