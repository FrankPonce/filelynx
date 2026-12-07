/**
 * QR payload builders with correct escaping. Static codes encode content
 * directly — no redirect, no expiry, no tracking.
 */
import { z } from 'zod';

export const QR_KINDS = ['url', 'text', 'wifi', 'vcard', 'email', 'phone', 'sms'] as const;
export type QrKind = (typeof QR_KINDS)[number];

export const WifiSchema = z.object({
  ssid: z.string().min(1, 'Network name is required').max(64),
  password: z.string().max(128).default(''),
  security: z.enum(['WPA', 'WEP', 'nopass']).default('WPA'),
  hidden: z.boolean().default(false),
});

export const VCardSchema = z.object({
  firstName: z.string().max(100).default(''),
  lastName: z.string().max(100).default(''),
  organization: z.string().max(200).default(''),
  title: z.string().max(200).default(''),
  phone: z.string().max(40).default(''),
  email: z.string().max(200).default(''),
  url: z.string().max(500).default(''),
});

export const EmailSchema = z.object({
  to: z.string().min(3).max(320),
  subject: z.string().max(500).default(''),
  body: z.string().max(1500).default(''),
});

export const SmsSchema = z.object({
  phone: z.string().min(3).max(40),
  message: z.string().max(700).default(''),
});

/** Escape for the MECARD-style WIFI: syntax — backslash-escape \ ; , : " */
export function escapeWifi(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

/** Escape a vCard 3.0 text value (RFC 2426 §5): \ , ; and newlines. */
export function escapeVCard(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
}

export function normalizePhone(value: string): string {
  const trimmed = value.trim();
  const plus = trimmed.startsWith('+') ? '+' : '';
  return plus + trimmed.replace(/[^\d]/g, '');
}

/**
 * Normalise a URL the user typed. Adds https:// when no scheme is present.
 * Only http(s) URLs are accepted for the URL kind — anything else should use Text.
 */
export function normalizeUrl(input: string): { ok: true; url: string } | { ok: false; error: string } {
  const value = input.trim();
  if (!value) return { ok: false, error: 'Enter a web address.' };
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: 'That does not look like a valid web address.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// and https:// links can be used here. Use Text for other content.' };
  }
  if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
    return { ok: false, error: 'Add a domain, for example example.com.' };
  }
  return { ok: true, url: parsed.toString() };
}

export function buildWifi(input: z.input<typeof WifiSchema>): string {
  const w = WifiSchema.parse(input);
  const parts = [`T:${w.security}`, `S:${escapeWifi(w.ssid)}`];
  if (w.security !== 'nopass') parts.push(`P:${escapeWifi(w.password)}`);
  if (w.hidden) parts.push('H:true');
  return `WIFI:${parts.join(';')};;`;
}

export function buildVCard(input: z.input<typeof VCardSchema>): string {
  const v = VCardSchema.parse(input);
  const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
  lines.push(`N:${escapeVCard(v.lastName)};${escapeVCard(v.firstName)};;;`);
  const fn = [v.firstName, v.lastName].filter(Boolean).join(' ') || v.organization || 'Contact';
  lines.push(`FN:${escapeVCard(fn)}`);
  if (v.organization) lines.push(`ORG:${escapeVCard(v.organization)}`);
  if (v.title) lines.push(`TITLE:${escapeVCard(v.title)}`);
  if (v.phone) lines.push(`TEL;TYPE=CELL:${normalizePhone(v.phone)}`);
  if (v.email) lines.push(`EMAIL:${escapeVCard(v.email.trim())}`);
  if (v.url) lines.push(`URL:${escapeVCard(v.url.trim())}`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function buildEmail(input: z.input<typeof EmailSchema>): string {
  const e = EmailSchema.parse(input);
  const params = new URLSearchParams();
  if (e.subject) params.set('subject', e.subject);
  if (e.body) params.set('body', e.body);
  // URLSearchParams encodes spaces as '+', which mail clients do not decode in mailto: URIs.
  const query = params.toString().replace(/\+/g, '%20');
  return `mailto:${e.to.trim()}${query ? `?${query}` : ''}`;
}

export function buildPhone(phone: string): string {
  return `tel:${normalizePhone(phone)}`;
}

export function buildSms(input: z.input<typeof SmsSchema>): string {
  const s = SmsSchema.parse(input);
  return `SMSTO:${normalizePhone(s.phone)}:${s.message}`;
}

/** Describe decoded QR content for display. Never navigates; the UI shows text first. */
export function classifyQrContent(text: string): { kind: QrKind; summary: string } {
  if (/^https?:\/\//i.test(text)) return { kind: 'url', summary: 'Web link' };
  if (/^WIFI:/i.test(text)) return { kind: 'wifi', summary: 'Wi-Fi network' };
  if (/^BEGIN:VCARD/i.test(text)) return { kind: 'vcard', summary: 'Contact card' };
  if (/^mailto:/i.test(text)) return { kind: 'email', summary: 'Email' };
  if (/^tel:/i.test(text)) return { kind: 'phone', summary: 'Phone number' };
  if (/^(SMSTO|sms):/i.test(text)) return { kind: 'sms', summary: 'Text message' };
  return { kind: 'text', summary: 'Text' };
}
