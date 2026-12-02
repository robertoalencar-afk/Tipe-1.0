export const WHATSAPP_NUMBER = "558531790290";

export const WHATSAPP_SITE_MESSAGE =
  "Olá! Vim pelo site e quero saber mais sobre a Tipe para o meu restaurante.";

export function whatsappLink(message: string, number: string = WHATSAPP_NUMBER) {
  const text = encodeURIComponent(message);
  return number ? `https://wa.me/${number}?text=${text}` : `https://wa.me/?text=${text}`;
}

export const hasWhatsapp = () => WHATSAPP_NUMBER.length >= 12;

export const WHATSAPP_INSTAGRAM_MESSAGE =
  "Oi! Vi a Tipe no Instagram e quero saber como funciona no meu restaurante.";

/**
 * Mensagem inicial do WhatsApp conforme a origem da visita (UTM guardada no navegador).
 * Os textos batem com origemPelaMensagem (crm/lebre-whatsapp), que marca a origem da conversa.
 */
export function mensagemWhatsappPorOrigem(utmSource?: string | null) {
  return /insta|^ig$/i.test(utmSource ?? "") ? WHATSAPP_INSTAGRAM_MESSAGE : WHATSAPP_SITE_MESSAGE;
}
