// Contratação sem esperar e-mail: o navegador cria um segredo de uso único, grava só o hash dele
// no cadastro (Supabase signUp, protegido pelo captcha) e depois troca o segredo por uma sessão.
// Quem não tem o segredo (que nunca sai do aparelho antes disso) não consegue entrar na conta.
export const NONCE_META = "cadastro_nonce";
export const NONCE_VALIDADE_MIN = 30;

export async function sha256Hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function novoNonce(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/** A conta só pode ser ativada assim se é nova, ainda sem e-mail confirmado, e o hash bate. */
export function podeAtivar(
  u: {
    created_at: string;
    email_confirmed_at?: string | null;
    user_metadata?: Record<string, unknown>;
  },
  hashDoNonce: string,
  agora = Date.now(),
): boolean {
  if (u.email_confirmed_at) return false;
  const guardado = u.user_metadata?.[NONCE_META];
  if (typeof guardado !== "string" || guardado.length !== 64 || guardado !== hashDoNonce)
    return false;
  const idade = agora - Date.parse(u.created_at);
  return idade >= 0 && idade <= NONCE_VALIDADE_MIN * 60_000;
}
