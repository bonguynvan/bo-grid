// @vitest-environment jsdom
// The checkbox column (`rowSelection`): what the header checkbox covers, and
// ticking a run of rows with Shift.
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import type { ColumnDef, GridRow } from './column.js';
import { mountGrid, type MountedGrid } from './test-fixtures/mount-grid.js';

type Ids = (string | number)[];

const columns: ColumnDef[] = [
  { type: 'text', key: 'sym', header: 'Sym' },
  { type: 'text', key: 'sector', header: 'Sector' },
];
const rows = (): GridRow[] => [
  { id: 1, sym: 'AAA', sector: 'Bank' },
  { id: 2, sym: 'BBB', sector: 'Bank' },
  { id: 3, sym: 'CCC', sector: 'Tech' },
  { id: 4, sym: 'DDD', sector: 'Tech' },
  { id: 5, sym: 'EEE', sector: 'Tech' },
];
const tree = (): GridRow[] => [
  { id: 1, sym: 'P1', kids: [{ id: 11, sym: 'C11' }, { id: 12, sym: 'C12', kids: [{ id: 121, sym: 'C121' }] }] },
  { id: 2, sym: 'P2', kids: [{ id: 21, sym: 'C21' }] },
];
const kids = (r: GridRow) => r.kids as GridRow[] | undefined;

let m: MountedGrid | null = null;
let ids: Ids = [];
afterEach(() => {
  m?.destroy();
  m = null;
  ids = [];
});
function mount(props: Record<string, unknown> = {}): MountedGrid {
  m = mountGrid({ columns, rows: rows(), rowSelection: true, onRowSelectionChange: (x: Ids) => (ids = x), ...props });
  return m;
}
const gridEl = () => m!.target.querySelector('[role=grid], [role=treegrid]') as HTMLElement;
const head = () => m!.target.querySelector('.head .rowcheck') as HTMLInputElement;
const checks = () => [...m!.target.querySelectorAll('.viewport .rowcheck')] as HTMLInputElement[];
/** The toggle of the group header row for `value` (not its sticky copy). */
const groupToggle = (value: string) =>
  ([...m!.target.querySelectorAll('.viewport .grouprow .toggle')] as HTMLElement[]).find(
    (t) => t.querySelector('.val')?.textContent === value,
  )!;
const sorted = (x: Ids) => [...x].sort((a, b) => Number(a) - Number(b));
function click(el: HTMLElement, shiftKey = false) {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey }));
  flushSync();
}
function press(key: string, mods: KeyboardEventInit = {}) {
  gridEl().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods }));
  flushSync();
}

describe('the header checkbox', () => {
  it('covers rows inside a closed group', () => {
    mount({ groupBy: ['sector'] });
    click(groupToggle('Tech'));
    expect(checks()).toHaveLength(2);
    click(head());
    expect(sorted(ids)).toEqual([1, 2, 3, 4, 5]);
    expect(head().checked).toBe(true);
  });

  it('covers every level of a tree, open or closed', () => {
    mount({ rows: tree(), getChildren: kids });
    expect(checks()).toHaveLength(2);
    click(head());
    expect(sorted(ids)).toEqual([1, 2, 11, 12, 21, 121]);
    expect(head().checked).toBe(true);
    expect(sorted(m!.api().getSelectedRows().map((r) => r.id))).toEqual([1, 2, 11, 12, 21, 121]);
    click(head());
    expect(ids).toEqual([]);
  });

  it('is not "all" while a child row of a tree is unticked', () => {
    mount({ rows: tree(), getChildren: kids });
    click(checks()[0]);
    click(checks()[1]);
    expect(sorted(ids)).toEqual([1, 2]);
    expect(head().checked).toBe(false);
    expect(head().indeterminate).toBe(true);
  });

  it('api.getSelectedRows returns ticked child rows of a tree, in tree order', () => {
    mount({ rows: tree(), getChildren: kids });
    m!.api().focusCell(1, 'sym');
    flushSync();
    press('ArrowRight'); // open P1
    expect(checks()).toHaveLength(4); // P1, C11, C12, P2
    click(checks()[2]);
    click(checks()[0]);
    expect(m!.api().getSelectedRows().map((r) => r.id)).toEqual([1, 12]);
  });

  it('leaves rows the filter hides as they are', () => {
    mount({ filter: 'bbb' });
    click(head());
    expect(ids).toEqual([2]);
  });
});

describe('ticking a run of rows with Shift', () => {
  it('Shift+click ticks every row from the last one ticked to this one', () => {
    mount();
    click(checks()[1]);
    click(checks()[3], true);
    expect(sorted(ids)).toEqual([2, 3, 4]);
    expect(checks().map((c) => c.checked)).toEqual([false, true, true, true, false]);
  });

  it('works upwards, and the run takes the state of the box clicked', () => {
    mount();
    click(head()); // all five
    click(checks()[3]); // clear DDD
    click(checks()[1], true); // clear up to BBB
    expect(sorted(ids)).toEqual([1, 5]);
  });

  it('a plain click after a run starts the next run from there', () => {
    mount();
    click(checks()[0]);
    click(checks()[1], true);
    click(checks()[4]);
    click(checks()[3], true);
    expect(sorted(ids)).toEqual([1, 2, 4, 5]);
  });

  it('Shift+click with no row ticked before ticks that row only', () => {
    mount();
    click(checks()[2], true);
    expect(ids).toEqual([3]);
  });

  it('follows the rows as sorted, not the order they were given in', () => {
    mount({ sort: [{ key: 'sym', dir: 'desc' }] });
    click(checks()[0]); // EEE
    click(checks()[2], true); // CCC
    expect(sorted(ids)).toEqual([3, 4, 5]);
  });

  it('leaves rows folded into a closed group between the two as they are', () => {
    mount({
      groupBy: ['sector'],
      rows: [
        { id: 1, sym: 'AAA', sector: 'A' },
        { id: 2, sym: 'BBB', sector: 'B' },
        { id: 3, sym: 'CCC', sector: 'B' },
        { id: 4, sym: 'DDD', sector: 'C' },
      ],
    });
    click(groupToggle('B'));
    expect(checks()).toHaveLength(2);
    click(checks()[0]); // AAA
    click(checks()[1], true); // DDD
    expect(sorted(ids)).toEqual([1, 4]);
  });

  it('Shift+Space does the same from the keyboard', () => {
    mount();
    m!.api().focusCell(2, 'sym');
    flushSync();
    press(' ');
    press('ArrowDown');
    press('ArrowDown');
    press(' ', { shiftKey: true });
    expect(sorted(ids)).toEqual([2, 3, 4]);
  });

  it('reports the selection once for a run', () => {
    let calls = 0;
    mount({ onRowSelectionChange: () => calls++ });
    click(checks()[0]);
    click(checks()[4], true);
    expect(calls).toBe(2);
  });
});
