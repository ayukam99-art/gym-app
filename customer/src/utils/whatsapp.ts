export function formatWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function openWhatsApp(phone: string, message: string): void {
  const normalized = formatWhatsAppNumber(phone);
  const encoded = encodeURIComponent(message);
  window.open(`https://wa.me/${normalized}?text=${encoded}`, '_blank', 'noopener,noreferrer');
}
