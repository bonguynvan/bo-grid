// Turning typed or pasted text into a cell's stored value. Shared by the
// built-in inline editor, paste and fill; a custom `editor` commits typed values
// directly and skips this.

import { isNumeric, type ColumnDef, type GridRow } from './column.js';
import { fromDateInput } from './date.js';
import { numberFormat } from '../format/intl.js';

export type ParseResult = { ok: true; value: unknown } | { ok: false };

const rejected = (v: unknown): boolean => v === undefined || (typeof v === 'number' && !Number.isFinite(v));

// Spaces and apostrophes as typed: a locale that groups with a no-break space
// or a typographic apostrophe is typed with the plain one.
const typed = (s: string): string => s.replace(/\s/g, ' ').replace(/\u2019/g, "'");

/** A number written the way `locale` writes one ("1.234,5" in vi-VN or de-DE,
    "1,234.5" in en-US), or NaN. Grouped digits must be grouped exactly as the
    locale groups them: "1,5" and "0,125" are not numbers where a comma groups
    thousands, so a decimal comma typed there is refused, never read as 15 or
    125. */
export function parseLocaleNumber(raw: string, locale = 'en-US'): number {
  const decimal = numberFormat(locale, 'decimal', {}).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? '.';
  const text = typed(raw.trim()).replace('\u2212', '-');
  const negative = text.startsWith('-');
  const [whole, fraction, ...more] = text.slice(negative || text.startsWith('+') ? 1 : 0).split(decimal);
  const digits = whole.replace(/\D/g, '');
  if (more.length > 0 || !/^\d*$/.test(fraction ?? '') || (digits === '' && !fraction)) return NaN;
  if (whole !== digits) {
    // Something sits between the digits: it must be the locale's own grouping.
    const grouping = numberFormat(locale, 'grouped', { useGrouping: 'always', maximumFractionDigits: 0 } as Intl.NumberFormatOptions);
    if (digits === '' || whole !== typed(grouping.format(BigInt(digits)))) return NaN;
  }
  const n = Number(`${digits || '0'}.${fraction || '0'}`);
  return negative ? -n : n;
}

/** Parse `raw` for `col`: the column's own `parse` when set, otherwise epoch ms
    (local midnight) for `date`, a number for numeric types, the text as typed
    for the rest. A number is read as JavaScript writes it ("1500.5") or, when
    that fails, as the column's locale does ("1.500,5"). */
export function parseCellInput(col: ColumnDef, raw: string, row: GridRow): ParseResult {
  if (col.parse) {
    const v = col.parse(raw, row);
    return rejected(v) ? { ok: false } : { ok: true, value: v };
  }
  if (col.type === 'date') {
    const ms = fromDateInput(raw);
    return Number.isFinite(ms) ? { ok: true, value: ms } : { ok: false };
  }
  if (isNumeric(col)) {
    // A blank is not a number (Number('') is 0): it is refused, not written as 0.
    if (raw.trim() === '') return { ok: false };
    const plain = Number(raw);
    const n = Number.isFinite(plain) ? plain : parseLocaleNumber(raw, col.locale);
    return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
  }
  return { ok: true, value: raw };
}
