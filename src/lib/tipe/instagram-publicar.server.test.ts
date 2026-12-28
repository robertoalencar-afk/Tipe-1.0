import { describe, expect, it } from "vitest";
import { item, postDaVez } from "./instagram-publicar.server";

const agenda = [
  { quando: "2026-12-02T11:30:00-03:00", post: "c018b" },
  { quando: "2026-12-03T11:30:00-03:00", post: "c019" },
];
const t = (iso: string) => new Date(iso);

describe("postDaVez", () => {
  it("pega o post nos 5 primeiros minutos depois do horário", () => {
    expect(postDaVez(t("2026-12-02T11:30:00-03:00"), agenda)?.post).toBe("c018b");
    expect(postDaVez(t("2026-12-02T11:34:59-03:00"), agenda)?.post).toBe("c018b");
  });
  it("não tenta de novo enquanto a tentativa anterior pode estar processando", () => {
    expect(postDaVez(t("2026-12-02T11:40:00-03:00"), agenda)).toBeNull();
    expect(postDaVez(t("2026-12-02T11:59:59-03:00"), agenda)).toBeNull();
  });
  it("tenta de novo a cada meia hora, até 6 horas depois", () => {
    expect(postDaVez(t("2026-12-02T12:02:00-03:00"), agenda)?.post).toBe("c018b");
    expect(postDaVez(t("2026-12-02T17:02:00-03:00"), agenda)?.post).toBe("c018b");
    expect(postDaVez(t("2026-12-02T17:32:00-03:00"), agenda)).toBeNull();
  });
  it("nada antes do horário", () => {
    expect(postDaVez(t("2026-12-02T11:29:00-03:00"), agenda)).toBeNull();
  });
  it("lê a agenda real do repositório", () => {
    expect(() => postDaVez(new Date())).not.toThrow();
  });
});

describe("item", () => {
  it("manda o instante da capa só em Reel com capa_ms", () => {
    expect(item("a.mp4", false, 1500)).toMatchObject({ media_type: "REELS", thumb_offset: "1500" });
    expect(item("a.mp4", false)).not.toHaveProperty("thumb_offset");
    expect(item("a.mp4", true, 1500)).not.toHaveProperty("thumb_offset");
    expect(item("a.jpg", false, 1500)).not.toHaveProperty("thumb_offset");
  });
});
