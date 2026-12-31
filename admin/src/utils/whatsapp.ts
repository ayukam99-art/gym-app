export const DEFAULT_WELCOME_TEMPLATE =
  "Welcome to {{gym_name}}, {{name}}! Your {{package}} plan is active until {{expiry_date}}. Let's crush your goals!";

export const DEFAULT_EXPIRY_TEMPLATE =
  'Hi {{name}}, your {{package}} membership at {{gym_name}} expires on {{expiry_date}}. Renew soon to keep your streak going!';

export const DEFAULT_RECEIPT_TEMPLATE =
  'Hi {{name}}, we received your payment of {{amount}} at {{gym_name}}. Your {{package}} membership is active until {{expiry_date}}. Thank you!';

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

export function applyTemplate(
  template: string,
  vars: {
    name?: string;
    package?: string;
    expiry_date?: string;
    amount?: string | number;
    gym_name?: string;
  }
): string {
  return template
    .replace(/\{\{name\}\}/g, vars.name || '')
    .replace(/\{\{package\}\}/g, vars.package || 'Membership')
    .replace(/\{\{expiry_date\}\}/g, vars.expiry_date || '')
    .replace(/\{\{amount\}\}/g, vars.amount !== undefined ? String(vars.amount) : '')
    .replace(/\{\{gym_name\}\}/g, vars.gym_name || 'Our Gym');
}

export function buildWelcomeMessage(
  memberName: string,
  packageName: string,
  expiryDate: string,
  gymName = 'Our Gym',
  template = DEFAULT_WELCOME_TEMPLATE
): string {
  return applyTemplate(template, {
    name: memberName,
    package: packageName,
    expiry_date: expiryDate,
    gym_name: gymName,
  });
}

export function buildRenewalMessage(
  memberName: string,
  expiryDate: string,
  gymName = 'Our Gym',
  packageName = 'Membership',
  template = DEFAULT_EXPIRY_TEMPLATE
): string {
  return applyTemplate(template, {
    name: memberName,
    package: packageName,
    expiry_date: expiryDate,
    gym_name: gymName,
  });
}

export function buildPaymentReceiptMessage(
  memberName: string,
  amount: number,
  currency: string,
  expiryDate: string,
  gymName = 'Our Gym',
  packageName = 'Membership',
  template = DEFAULT_RECEIPT_TEMPLATE
): string {
  return applyTemplate(template, {
    name: memberName,
    package: packageName,
    expiry_date: expiryDate,
    amount: `${currency}${amount}`,
    gym_name: gymName,
  });
}
