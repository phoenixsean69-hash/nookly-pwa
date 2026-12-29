import type { RentalRequest } from './propertyWorkflows';

// Zimbabwe local mobile numbers and explicitly international numbers.
export function whatsappNumber(value: unknown): string | null {
  if (typeof value !== 'string' || !/^[+0-9\s().-]+$/.test(value.trim())) return null;
  const raw = value.trim().replace(/[\s().-]/g, '');
  let digits: string;
  if (/^07\d{8}$/.test(raw)) digits = '263' + raw.slice(1);
  else if (/^2637\d{8}$/.test(raw)) digits = raw;
  else if (raw.startsWith('+')) digits = raw.slice(1);
  else if (raw.startsWith('00')) digits = raw.slice(2);
  else return null;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export function rentalWhatsAppUrl(phone: unknown, request: RentalRequest, boarding: boolean): string | null {
  const number = whatsappNumber(phone);
  if (!number || !request.$id || !Number.isFinite(request.proposedPrice) || request.proposedPrice <= 0) return null;
  const lines = [
    'Hello, I have submitted a rental request through Nookly.',
    '',
    'Property: ' + request.propertyName,
    'Tenant: ' + request.tenantName,
    'Monthly rental amount: USD ' + request.proposedPrice + (boarding ? ' per person' : ''),
    'Preferred move-in date: ' + (request.moveInDate || 'Not specified'),
    'Lease duration: ' + (request.leaseDuration || 'Not decided'),
    '',
    'Message: ' + (request.message || ''),
    '',
    'Nookly request reference: ' + request.$id
  ];
  const url = new URL('https://wa.me/' + number);
  url.searchParams.set('text', lines.join('\n'));
  return url.toString();
}

// Build the handoff only after the actual request write has succeeded.
export async function saveRentalHandoff(save: () => Promise<RentalRequest>, phone: unknown, boarding: boolean) {
  const request = await save();
  return { request, whatsappUrl: rentalWhatsAppUrl(phone, request, boarding) };
}
