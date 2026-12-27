// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import type { ColumnDef, GridRow } from './column.js';
import { mountGrid, type MountedGrid } from './test-fixtures/mount-grid.js';

const columns: ColumnDef[] = [
  { type: 'text', key: 'sym', header: 'Sym' },
  { type: 'text', key: 'name', header: 'Name' },
  { type: 'number', key: 'px', header: 'Px', format: (v) => `$${v}` },
];
const rows: GridRow[] = [
  { id: 1, sym: 'VNM', name: 'Vinamilk', px: 68 },
  { id: 2, sym: 'FPT', name: 'FPT Corp', px: 130 },
  { id: 3, sym: 'VIC', name: 'Vingroup', px: 44 },
  { id: 4, sym: 'HPG', name: 'Hoa Phat', px: 27 },
];

let grid: MountedGrid | null = null;
afterEach(() => {
  grid?.destroy();
  grid = null;
});

const gridEl = () => grid!.target.querySelector('[role=grid]') as HTMLElement;
const findInput = () => grid!.target.querySelector('.bo-find input') as HTMLInputElement | null;
const count = () => grid!.target.querySelector('.bo-find-count')?.textContent?.trim();
/** The focused cell's text, via aria-activedescendant. */
const active = () => document.getElementById(gridEl().getAttribute('aria-activedescendant') ?? '')?.textContent?.trim();

function key(el: Element, k: string, opts: KeyboardEventInit = {}) {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts });
  el.dispatchEvent(e);
  flushSync();
  return e;
}
/** Ctrl+F in the grid; the bar loads lazily, so wait for its input. */
async function openWithKeys() {
  const e = key(gridEl(), 'f', { ctrlKey: true });
  await vi.waitFor(() => {
    flushSync();
    expect(findInput()).not.toBeNull();
  });
  return e;
}
function type(text: string) {
  const input = findInput()!;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

describe('findBar', () => {
  it('opens on Ctrl+F in the grid and focuses its input', async () => {
    grid = mountGrid({ rows, columns, findBar: true });
    const e = await openWithKeys();
    expect(e.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(findInput());
    expect(gridEl().contains(findInput())).toBe(false);
  });

  it('matches the displayed text, case-insensitively, and focuses the first match', async () => {
    grid = mountGrid({ rows, columns, findBar: true });
    await openWithKeys();
    type('vin');
    expect(count()).toBe('1 of 2');
    expect(active()).toBe('Vinamilk');
    type('$44');
    expect(active()).toBe('$44');
  });

  it('steps through matches with Enter and Shift+Enter, wrapping around', async () => {
    grid = mountGrid({ rows, columns, findBar: true });
    await openWithKeys();
    type('v');
    expect(count()).toBe('1 of 4'); // VNM, Vinamilk, VIC, Vingroup
    key(findInput()!, 'Enter');
    expect(active()).toBe('Vinamilk');
    expect(count()).toBe('2 of 4');
    key(findInput()!, 'Enter', { shiftKey: true });
    key(findInput()!, 'Enter', { shiftKey: true });
    expect(count()).toBe('4 of 4');
    expect(active()).toBe('Vingroup');
  });

  it('says so when nothing matches', async () => {
    grid = mountGrid({ rows, columns, findBar: true });
    await openWithKeys();
    type('zzz');
    expect(count()).toBe('No matches');
  });

  it('closes on Escape and gives focus back to the grid', async () => {
    grid = mountGrid({ rows, columns, findBar: true });
    await openWithKeys();
    key(findInput()!, 'Escape');
    expect(findInput()).toBeNull();
    expect(document.activeElement).toBe(gridEl());
  });

  it('opens from the API with a query', async () => {
    grid = mountGrid({ rows, columns, findBar: true });
    grid.api().openFind('hoa');
    await vi.waitFor(() => {
      flushSync();
      expect(findInput()?.value).toBe('hoa');
    });
    expect(active()).toBe('Hoa Phat');
  });

  it('leaves Ctrl+F to the browser when off', () => {
    grid = mountGrid({ rows, columns });
    const e = key(gridEl(), 'f', { ctrlKey: true });
    expect(e.defaultPrevented).toBe(false);
    expect(findInput()).toBeNull();
  });
});

// Rows folded away (a closed group, a closed tree node) are still rows of the
// grid: find counts them and opens what hides a match when it steps there.
describe('findBar and folded rows', () => {
  const sectorRows: GridRow[] = [
    { id: 1, sym: 'VCB', name: 'Vietcombank', sector: 'Bank' },
    { id: 2, sym: 'TCB', name: 'Techcombank', sector: 'Bank' },
    { id: 3, sym: 'FPT', name: 'FPT Corp', sector: 'Tech' },
    { id: 4, sym: 'CMG', name: 'CMC Corp', sector: 'Tech' },
  ];
  const sectorCols: ColumnDef[] = [
    { type: 'text', key: 'sym', header: 'Sym' },
    { type: 'text', key: 'name', header: 'Name' },
  ];
  const shownRows = () => grid!.target.querySelectorAll('.viewport .row').length;
  // The group header rows' toggles (not the sticky copy of the current group).
  const toggles = () => [...grid!.target.querySelectorAll('.viewport .grouprow .toggle')] as HTMLElement[];
  const closeGroup = (value: string) => {
    toggles().find((t) => t.querySelector('.val')?.textContent === value)!.click();
    flushSync();
  };

  it('finds a match inside a closed group and opens the group to show it', async () => {
    grid = mountGrid({ rows: sectorRows, columns: sectorCols, groupBy: ['sector'], findBar: true });
    closeGroup('Tech');
    expect(shownRows()).toBe(2);
    await openWithKeys();
    type('corp');
    expect(count()).toBe('1 of 2');
    expect(shownRows()).toBe(4);
    expect(active()).toBe('FPT Corp');
    key(findInput()!, 'Enter');
    expect(count()).toBe('2 of 2');
    expect(active()).toBe('CMC Corp');
  });

  it('leaves a closed group closed until a step lands in it', async () => {
    grid = mountGrid({ rows: sectorRows, columns: sectorCols, groupBy: ['sector'], findBar: true });
    closeGroup('Tech'); // the click leaves the focus on that header
    grid.api().focusCell(1, 'sym'); // a find starts from the focused cell
    flushSync();
    await openWithKeys();
    type('c'); // VCB, Vietcombank, TCB, Techcombank, then FPT Corp, CMG, CMC Corp
    expect(count()).toBe('1 of 7');
    expect(active()).toBe('VCB');
    expect(shownRows()).toBe(2);
    for (let i = 0; i < 4; i++) key(findInput()!, 'Enter');
    expect(count()).toBe('5 of 7');
    expect(active()).toBe('FPT Corp');
    expect(shownRows()).toBe(4);
  });

  it('opens every level of a nested group', async () => {
    const nested = sectorRows.map((r) => ({ ...r, board: Number(r.id) % 2 ? 'HOSE' : 'HNX' }));
    grid = mountGrid({ rows: nested, columns: sectorCols, groupBy: ['sector', 'board'], findBar: true });
    // Close every group, last first, so the inner ones close before their parents.
    for (let i = toggles().length - 1; i >= 0; i--) {
      toggles()[i].click();
      flushSync();
    }
    expect(toggles()).toHaveLength(2);
    expect(shownRows()).toBe(0);
    await openWithKeys();
    type('cmc');
    expect(count()).toBe('1 of 1');
    expect(active()).toBe('CMC Corp');
  });

  it('finds a match under a closed tree node and opens its parents', async () => {
    const tree: GridRow[] = [
      {
        id: 1,
        sym: 'BANK',
        name: 'Banks',
        kids: [
          { id: 11, sym: 'VCB', name: 'Vietcombank' },
          { id: 12, sym: 'PRIV', name: 'Private', kids: [{ id: 121, sym: 'TCB', name: 'Techcombank' }] },
        ],
      },
      { id: 2, sym: 'TECH', name: 'Technology', kids: [{ id: 21, sym: 'FPT', name: 'FPT Corp' }] },
    ];
    grid = mountGrid({
      rows: tree,
      columns: sectorCols,
      getChildren: (r: GridRow) => r.kids as GridRow[] | undefined,
      findBar: true,
    });
    expect(shownRows()).toBe(2);
    const e = key(grid.target.querySelector('[role=treegrid]')!, 'f', { ctrlKey: true });
    expect(e.defaultPrevented).toBe(true);
    await vi.waitFor(() => {
      flushSync();
      expect(findInput()).not.toBeNull();
    });
    type('techcom');
    expect(count()).toBe('1 of 1');
    const tg = grid.target.querySelector('[role=treegrid]') as HTMLElement;
    expect(document.getElementById(tg.getAttribute('aria-activedescendant') ?? '')?.textContent?.trim()).toBe('Techcombank');
    expect(shownRows()).toBe(5); // Banks and Private opened; Technology still closed
  });

  it('steps to a child row when getChildren builds its rows afresh on every call', async () => {
    const tree: GridRow[] = [{ id: 1, sym: 'BANK', name: 'Banks', kids: [{ id: 11, sym: 'VCB', name: 'Vietcombank' }] }];
    grid = mountGrid({
      rows: tree,
      columns: sectorCols,
      getChildren: (r: GridRow) => (r.kids as GridRow[] | undefined)?.map((k) => ({ ...k })),
      findBar: true,
    });
    const tg = grid.target.querySelector('[role=treegrid]') as HTMLElement;
    key(tg, 'f', { ctrlKey: true });
    await vi.waitFor(() => {
      flushSync();
      expect(findInput()).not.toBeNull();
    });
    type('vietcom');
    expect(count()).toBe('1 of 1');
    expect(document.getElementById(tg.getAttribute('aria-activedescendant') ?? '')?.textContent?.trim()).toBe('Vietcombank');
  });
});
