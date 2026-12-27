import { describe, it, expect } from 'vitest';
import type { ColumnDef } from './column.js';
import { isEditable } from './column.js';
import { parseCellInput } from './edit.js';

const row = { id: 1, a: 'x' };

describe('parseCellInput', () => {
  it('keeps text as typed', () => {
    expect(parseCellInput({ type: 'text', key: 'a', header: 'A' }, 'hello', row)).toEqual({ ok: true, value: 'hello' });
  });

  it('coerces numeric columns and rejects non-numbers', () => {
    const col: ColumnDef = { type: 'number', key: 'n', header: 'N' };
    expect(parseCellInput(col, '42.5', row)).toEqual({ ok: true, value: 42.5 });
    expect(parseCellInput(col, 'abc', row)).toEqual({ ok: false });
  });

  it('turns a date input into local midnight', () => {
    const col: ColumnDef = { type: 'date', key: 'd', header: 'D' };
    expect(parseCellInput(col, '2024-01-15', row)).toEqual({ ok: true, value: new Date(2024, 0, 15).getTime() });
    expect(parseCellInput(col, 'nope', row)).toEqual({ ok: false });
  });

  it('lets a column parser decide, ahead of the built-in coercion', () => {
    const col: ColumnDef = {
      type: 'number',
      key: 'n',
      header: 'N',
      parse: (raw) => Number(raw.replace(/[$,]/g, '')),
    };
    expect(parseCellInput(col, '$1,250', row)).toEqual({ ok: true, value: 1250 });
  });

  it('treats undefined or a non-finite number from a parser as a rejection', () => {
    const undef: ColumnDef = { type: 'text', key: 'a', header: 'A', parse: () => undefined };
    const nan: ColumnDef = { type: 'text', key: 'a', header: 'A', parse: () => NaN };
    expect(parseCellInput(undef, 'x', row)).toEqual({ ok: false });
    expect(parseCellInput(nan, 'x', row)).toEqual({ ok: false });
  });

  it('passes the row to the parser', () => {
    const col: ColumnDef = { type: 'text', key: 'a', header: 'A', parse: (raw, r) => `${r.id}:${raw}` };
    expect(parseCellInput(col, 'v', row)).toEqual({ ok: true, value: '1:v' });
  });
});

describe('isEditable with a custom editor', () => {
  it('makes a display-only type editable when it has an editor', () => {
    const Fake = (() => null) as unknown as NonNullable<ColumnDef['editor']>;
    expect(isEditable({ type: 'rating', key: 'r', header: 'R', editable: true })).toBe(false);
    expect(isEditable({ type: 'rating', key: 'r', header: 'R', editable: true, editor: Fake })).toBe(true);
    expect(isEditable({ type: 'rating', key: 'r', header: 'R', editor: Fake })).toBe(false);
  });
});

describe('parseCellInput: numbers written in the column locale', () => {
  const num = (locale?: string): ColumnDef => ({ type: 'number', key: 'n', header: 'N', locale });
  const read = (raw: string, locale?: string) => parseCellInput(num(locale), raw, row);

  it('reads a plain number as written, whatever the locale', () => {
    expect(read('1500.5', 'vi-VN')).toEqual({ ok: true, value: 1500.5 });
    expect(read('-3.5', 'de-DE')).toEqual({ ok: true, value: -3.5 });
    expect(read('1.500', 'vi-VN')).toEqual({ ok: true, value: 1.5 });
  });

  it('reads a decimal comma where the locale writes one', () => {
    expect(read('1,5', 'vi-VN')).toEqual({ ok: true, value: 1.5 });
    expect(read('-0,25', 'de-DE')).toEqual({ ok: true, value: -0.25 });
    expect(read(',5', 'de-DE')).toEqual({ ok: true, value: 0.5 });
    expect(read('1.234,5', 'vi-VN')).toEqual({ ok: true, value: 1234.5 });
    expect(read('1.234.567,89', 'de-DE')).toEqual({ ok: true, value: 1234567.89 });
  });

  it('reads grouped digits in the locale, en-US when none is set', () => {
    expect(read('1,234.5')).toEqual({ ok: true, value: 1234.5 });
    expect(read('1,234,567', 'en-US')).toEqual({ ok: true, value: 1234567 });
    expect(read('12,34,567', 'en-IN')).toEqual({ ok: true, value: 1234567 });
    expect(read('1 234,5', 'fr-FR')).toEqual({ ok: true, value: 1234.5 });
    expect(read('\u22121,5', 'vi-VN')).toEqual({ ok: true, value: -1.5 });
    expect(read("1'234.5", 'de-CH')).toEqual({ ok: true, value: 1234.5 });
    expect(read('1234,5', 'vi-VN')).toEqual({ ok: true, value: 1234.5 });
    expect(read('1.234', 'es-ES')).toEqual({ ok: true, value: 1.234 }); // a plain number first
    expect(read('1.234,5', 'es-ES')).toEqual({ ok: true, value: 1234.5 });
  });

  it('refuses what is not a number in that locale', () => {
    expect(read('1,5', 'en-US')).toEqual({ ok: false }); // a comma groups thousands there
    expect(read('1.234,5', 'en-US')).toEqual({ ok: false });
    expect(read('1,234.5', 'vi-VN')).toEqual({ ok: false });
    expect(read('1,5')).toEqual({ ok: false });
    expect(read('1,23,4', 'en-US')).toEqual({ ok: false });
    // A decimal comma typed where a comma groups thousands is never a silent 1000x.
    expect(read('0,125', 'en-US')).toEqual({ ok: false });
    expect(read('-0,500', 'en-US')).toEqual({ ok: false });
    expect(read('0.125,5', 'de-DE')).toEqual({ ok: false });
    expect(read('1,23,456', 'en-US')).toEqual({ ok: false }); // grouped as en-IN, not en-US
    expect(read('1234,567', 'en-US')).toEqual({ ok: false });
    expect(read('--5', 'vi-VN')).toEqual({ ok: false });
    expect(read('1,,5', 'vi-VN')).toEqual({ ok: false });
    expect(read('1.2.3,4', 'vi-VN')).toEqual({ ok: false });
    expect(read('1,2,3', 'vi-VN')).toEqual({ ok: false });
    expect(read('12abc', 'vi-VN')).toEqual({ ok: false });
    expect(read(',', 'vi-VN')).toEqual({ ok: false });
    expect(read('-', 'vi-VN')).toEqual({ ok: false });
    expect(read('  ', 'vi-VN')).toEqual({ ok: false });
  });
});
