// Monta o JSON de segredos do Worker a partir das variáveis de ambiente presentes
// (no GitHub Actions elas vêm dos segredos do ambiente "producao").
//   node scripts/deploy/segredos.mjs app  | wrangler secret bulk
//   node scripts/deploy/segredos.mjs cron | wrangler secret bulk --config cron-worker/wrangler.jsonc
//   node scripts/deploy/segredos.mjs email | wrangler secret bulk --config email-worker/wrangler.jsonc
const LISTAS = {
  app: [
    "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY",
    "ANTHROPIC_API_KEY", "ANTHROPIC_MODEL", "RESEND_API_KEY", "RESEND_WEBHOOK_SECRET", "EMAIL_FROM",
    "CRON_SECRET", "TIPE_ENCRYPTION_KEY",
    "PAGARME_SECRET_KEY", "PAGARME_PUBLIC_KEY", "PAGARME_WEBHOOK_SECRET", "PAGARME_TIPE_RECIPIENT_ID", "PAGARME_TIPE_ACCOUNT_ID", "TIPE_PLATFORM_FEE_PERCENT",
    "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AI_TOKEN", "GOOGLE_PAY_MERCHANT_ID",
    "CLOUDFLARE_AI_MODEL", "CLOUDFLARE_AI_DAILY_LIMIT",
    "GROQ_API_KEY", "GROQ_MODEL", "GROQ_VISION_MODEL", "GROQ_EXTRA_MODELS", "LEBRE_CLAUDE_FALLBACK",
    "GEMINI_API_KEY", "GEMINI_MODEL", "GEMINI_FAST_MODEL", "MISTRAL_API_KEY", "MISTRAL_MODEL",
    "NVIDIA_API_KEY", "NVIDIA_MODEL", "OPENROUTER_API_KEY", "OPENROUTER_MODEL",
    "WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_RESERVA_MODELOS", "WHATSAPP_IMPLANTACAO_MODELOS", "WHATSAPP_PROSPECCAO_MODELOS", "PROSPECCAO_WHATSAPP_LIMITE_DIA", "WHATSAPP_FLOW_CADASTRO_ID", "WHATSAPP_FLOW_CADASTRO_MODO",
    "EMAIL_INBOUND_SECRET",
    "GITHUB_SCANNER_TOKEN", "IG_ACCESS_TOKEN",
    "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT",
  ],
  cron: ["CRON_SECRET"],
  email: ["EMAIL_INBOUND_SECRET"],
};
// Segredo do recebimento de e-mail (Worker de e-mail -> site). Se não foi definido à mão, deriva-se do
// CRON_SECRET por HMAC: o mesmo valor sai nos dois Workers a cada publicação e nada novo precisa ser cadastrado.
if (!process.env.EMAIL_INBOUND_SECRET && process.env.CRON_SECRET) {
  const { createHmac } = await import("node:crypto");
  process.env.EMAIL_INBOUND_SECRET = createHmac("sha256", process.env.CRON_SECRET).update("tipe-email-inbound-v1").digest("hex");
}
// Chaves dos avisos no celular (Web Push, VAPID P-256). Sem par definido à mão, deriva-se do CRON_SECRET:
// o mesmo par sai a cada publicação, então os celulares já inscritos continuam recebendo.
if (!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) && process.env.CRON_SECRET) {
  const { createHmac, createECDH } = await import("node:crypto");
  const d = createHmac("sha256", process.env.CRON_SECRET).update("tipe-vapid-v1").digest();
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(d);
  const b64u = (b) => Buffer.from(b).toString("base64url");
  process.env.VAPID_PRIVATE_KEY = b64u(d);
  process.env.VAPID_PUBLIC_KEY = b64u(ecdh.getPublicKey());
}
const nomes = LISTAS[process.argv[2]];
if (!nomes) { console.error("uso: segredos.mjs app|cron|email"); process.exit(1); }
const out = Object.fromEntries(nomes.filter((n) => process.env[n]).map((n) => [n, process.env[n]]));
console.error(`segredos enviados: ${Object.keys(out).join(", ") || "nenhum"}`);
process.stdout.write(JSON.stringify(out));
