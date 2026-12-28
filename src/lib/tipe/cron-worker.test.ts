import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
// @ts-expect-error Worker em JavaScript puro, sem tipos.
import worker from "../../../cron-worker/index.js";

const config = readFileSync("cron-worker/wrangler.jsonc", "utf8");
const crons: string[] = JSON.parse(config.match(/"crons":\s*(\[[^\]]*\])/)?.[1] ?? "[]");

async function rotas(cron: string): Promise<string[]> {
  const fetch = vi.fn(async (_url: string) => new Response("ok"));
  let pendente: Promise<unknown> = Promise.resolve();
  await worker.scheduled(
    { cron },
    { APP: { fetch }, CRON_SECRET: "teste" },
    {
      waitUntil: (p: Promise<unknown>) => (pendente = p),
    },
  );
  await pendente;
  return fetch.mock.calls.map(([url]) => new URL(url).pathname);
}

describe("agendador tipe-cron", () => {
  it("todo horário publicado no wrangler dispara alguma rotina", async () => {
    expect(crons.length).toBeGreaterThan(0);
    for (const cron of crons) expect(await rotas(cron), cron).not.toEqual([]);
  });

  it("e-mail de prospecção sai de segunda a sexta (Cloudflare: 1 = domingo)", async () => {
    const doEmail: string[] = [];
    for (const cron of crons)
      if ((await rotas(cron)).includes("/api/public/prospeccao/email-diario")) doEmail.push(cron);
    expect(doEmail).toEqual(["10 12 * * 2-6"]);
  });
});
