// Teste de fumaça do funil em produção (roda no GitHub Actions): páginas de entrada,
// erros de console/rede e envio real do formulário com um lead de QA (utm_source=qa-claude).
const { chromium } = require("playwright");
const BASE = "https://tipe.digital";
(async () => {
  process.on("unhandledRejection", (e) => { console.log("ERRO", e.message); process.exit(1); });
  const b = await chromium.launch();
  const out = [];
  for (const path of ["/solicitar-demonstracao"]) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    const erros = [];
    p.on("console", (m) => m.type() === "error" && erros.push("console: " + m.text().slice(0, 200)));
    p.on("pageerror", (e) => erros.push("pageerror: " + String(e).slice(0, 200)));
    p.on("requestfailed", (r) => erros.push("falhou: " + r.url().slice(0, 120) + " " + (r.failure()?.errorText ?? "")));
    p.on("response", (r) => r.status() >= 400 && erros.push(`HTTP ${r.status()} ${r.url().slice(0, 120)}`));
    const t0 = Date.now();
    const r = await p.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 }).catch((e) => ({ status: () => "ERRO " + e.message }));
    const ms = Date.now() - t0;
    const ctas = await p.$$eval("a", (as) => as.map((a) => `${a.textContent.trim().slice(0, 40)} -> ${a.getAttribute("href")}`).filter((s) => /demonstra|whats|wa\.me|simul|conversar|falar/i.test(s)).slice(0, 12));
    out.push({ path, status: r.status(), ms, erros: erros.slice(0, 15), ctas });
    await p.close();
  }
  // Envio real do formulário
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const erros = [];
  p.on("console", (m) => m.type() === "error" && erros.push(m.text().slice(0, 300)));
  p.on("response", async (r) => { if (r.url().includes("_serverFn") || r.request().method() === "POST") erros.push(`POST ${r.status()} ${r.url().slice(0, 100)}`); });
  await p.goto(BASE + "/solicitar-demonstracao?utm_source=qa-claude&utm_medium=teste", { waitUntil: "networkidle" });
  const f = p.locator("form").first();
  console.log(JSON.stringify(out, null, 2));
  await f.getByLabel("Nome e sobrenome", { exact: true }).fill("Teste Claude QA");
  await f.getByLabel("WhatsApp", { exact: true }).pressSequentially("85999990000");
  await f.getByLabel("E-mail", { exact: true }).fill("qa-claude@tipe.digital");
  await f.getByLabel("Nome do restaurante", { exact: true }).fill("QA Funil Claude (apagar)");
  await f.getByLabel("Cidade", { exact: true }).fill("Fortaleza");
  await f.getByLabel("Estado", { exact: true }).selectOption("CE");
  await f.getByLabel("Seu cargo", { exact: true }).selectOption("dono");
  await f.getByLabel("Número de mesas", { exact: true }).selectOption({ index: 1 });
  for (const c of await f.locator('input[type=checkbox]').all()) await c.check();
  const tf = await f.locator('input[type=checkbox]').count();
  await f.locator('button[type=submit]').click();
  await p.waitForTimeout(8000);
  const txt = (await p.locator("body").innerText()).match(/Recebemos o seu contato|Não foi possível[^\n]*|erro[^\n]{0,80}/i)?.[0];
  await p.screenshot({ path: "form.png", fullPage: false });
  out.push({ formulario: txt ?? "sem mensagem", checkboxes: tf, erros });
  console.log(JSON.stringify(out, null, 2));
  await b.close();
})();
