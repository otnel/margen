import type { IconName } from '@/components/Icon';

/** Iconos que pueden venir del catálogo de plantillas del dominio. */
const TEMPLATE_ICONS = new Set<IconName>([
  'sparkle',
  'list',
  'clock',
  'check-square',
  'bookmark',
  'compass',
  'folder',
  'swap',
]);

/** Icono seguro para una plantilla; cae al icono genérico si el dominio cambia. */
export function templateIcon(icon?: string): IconName {
  return icon && TEMPLATE_ICONS.has(icon as IconName) ? (icon as IconName) : 'template';
}

const FALLBACK_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Fecha local en español («16 de diciembre de 2026») con respaldo si Intl no está disponible. */
export function formatSpanishDate(date: Date = new Date()): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  try {
    const formatted = new Intl.DateTimeFormat('es', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date).trim();
    if (formatted) return formatted;
  } catch {
    // Entornos sin Intl completo: usar el respaldo manual.
  }
  return `${date.getDate()} ${FALLBACK_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** Recuento legible con separadores locales; nunca falla si Intl no está completo. */
export function formatStatCount(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const count = value === 0 ? 0 : value;
  try {
    return new Intl.NumberFormat('es').format(count);
  } catch {
    return String(Math.trunc(count));
  }
}
