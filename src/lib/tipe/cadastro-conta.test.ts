import { describe, expect, it } from "vitest";
import { NONCE_META, novoNonce, podeAtivar, sha256Hex } from "./cadastro-conta";

describe("ativação da conta nova sem e-mail", () => {
  const agora = Date.parse("2026-12-02T02:00:00Z");
  const base = async (nonce: string, extra: Record<string, unknown> = {}) => ({
    created_at: "2026-12-02T01:50:00Z",
    email_confirmed_at: null,
    user_metadata: { [NONCE_META]: await sha256Hex(nonce) },
    ...extra,
  });

  it("aceita o segredo certo numa conta nova", async () => {
    const n = novoNonce();
    expect(podeAtivar(await base(n), await sha256Hex(n), agora)).toBe(true);
  });
  it("recusa segredo errado", async () => {
    const n = novoNonce();
    expect(podeAtivar(await base(n), await sha256Hex(novoNonce()), agora)).toBe(false);
  });
  it("recusa conta com e-mail já confirmado", async () => {
    const n = novoNonce();
    const u = await base(n, { email_confirmed_at: "2026-12-02T01:51:00Z" });
    expect(podeAtivar(u, await sha256Hex(n), agora)).toBe(false);
  });
  it("recusa depois de 30 minutos", async () => {
    const n = novoNonce();
    const u = await base(n, { created_at: "2026-12-02T01:20:00Z" });
    expect(podeAtivar(u, await sha256Hex(n), agora)).toBe(false);
  });
  it("recusa conta sem segredo gravado", async () => {
    const n = novoNonce();
    const u = { created_at: "2026-12-02T01:50:00Z", email_confirmed_at: null, user_metadata: {} };
    expect(podeAtivar(u, await sha256Hex(n), agora)).toBe(false);
  });
});
