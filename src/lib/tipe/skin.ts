import { useEffect, useState } from "react";

/**
 * Skins de design das áreas internas (painel do restaurante, garçom e CRM).
 * Preferência pessoal deste navegador: não muda nada para a equipe nem para o cliente.
 * O site e a conta do cliente (QR) sempre usam o visual padrão da Tipe.
 */
export const SKINS = [
  { id: "tipe", nome: "Tipe", descricao: "Visual padrão, turquesa e azul-marinho." },
  { id: "duet", nome: "Duet", descricao: "Papel creme, argila e títulos em serifa." },
] as const;

export type SkinId = (typeof SKINS)[number]["id"];

const KEY = "tipe:skin";
const EVENT = "tipe:skin";

function lerSkin(): SkinId {
  try {
    const v = localStorage.getItem(KEY);
    return SKINS.some((s) => s.id === v) ? (v as SkinId) : "tipe";
  } catch {
    return "tipe";
  }
}

export function definirSkin(id: SkinId) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* armazenamento indisponível: vale só nesta página */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: id }));
}

/**
 * Lê a skin escolhida e, com `aplicar`, liga `data-skin` no <html> enquanto a área
 * estiver montada (diálogos e menus em portal herdam as cores). Ao sair, o atributo sai junto.
 */
export function useSkin(aplicar = false): [SkinId, (id: SkinId) => void] {
  const [skin, setSkin] = useState<SkinId>("tipe");

  useEffect(() => {
    setSkin(lerSkin());
    const onEvento = (e: Event) => setSkin((e as CustomEvent<SkinId>).detail);
    const onStorage = (e: StorageEvent) => e.key === KEY && setSkin(lerSkin());
    window.addEventListener(EVENT, onEvento);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, onEvento);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!aplicar) return;
    const html = document.documentElement;
    if (skin === "tipe") html.removeAttribute("data-skin");
    else html.setAttribute("data-skin", skin);
    return () => html.removeAttribute("data-skin");
  }, [aplicar, skin]);

  return [skin, definirSkin];
}
