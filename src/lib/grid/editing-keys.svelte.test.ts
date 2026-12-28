// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import type { CellEditEvent, ColumnDef, GridRow } from './column.js';
import { mountGrid, type MountedGrid } from './test-fixtures/mount-grid.js';
import CommitEditor, { answers, last } from './test-fixtures/CommitEditor.svelte';

// The keyboard keeps working through an edit: a key that ends it (Enter,
// Tab, Escape) gives the focus back to the grid, Tab moves on, and what the
// user types is theirs until they commit.
const columns: ColumnDef[] = [
  { type: 'text', key: 'sym', header: 'Sym', editable: true },
  { type: 'number', key: 'px', header: 'Px', editable: true },
  { type: 'text', key: 'side', header: 'Side', editable: true, options: ['Buy', 'Sell'] },
];
const rows = (): GridRow[] => [
  { id: 1, sym: 'AAA', px: 10, side: 'Buy' },
  { id: 2, sym: 'BBB', px: 20, side: 'Sell' },
];

let m: MountedGrid | null = null;
let edits: CellEditEvent[] = [];
afterEach(() => {
  m?.destroy();
  m = null;
  edits = [];
});

function mount(): MountedGrid {
  m = mountGrid({ columns, rows: rows(), onCellEdit: (e: CellEditEvent) => edits.push(e) });
  return m;
}
const gridEl = () => m!.target.querySelector('[role=grid]') as HTMLElement;
const editor = () => m!.target.querySelector('.bo-edit') as HTMLInputElement | HTMLSelectElement | null;
const active = () => gridEl().getAttribute('aria-activedescendant')?.match(/r\d+-c\d+$/)?.[0] ?? null;
function press(el: Element, key: string, mods: KeyboardEventInit = {}) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods }));
  flushSync();
}
function openOn(id: number, key: string): void {
  m!.api().focusCell(id, key);
  flushSync();
  press(gridEl(), 'Enter');
}

describe('keys that end an edit', () => {
  it('Enter commits and the grid keeps the keyboard', () => {
    mount();
    openOn(1, 'sym');
    (editor() as HTMLInputElement).value = 'AAX';
    press(editor()!, 'Enter');
    expect(edits.map((e) => e.value)).toEqual(['AAX']);
    expect(document.activeElement).toBe(gridEl());
    press(gridEl(), 'ArrowDown');
    expect(active()).toBe('r1-c0');
  });

  it('Escape cancels and the grid keeps the keyboard', () => {
    mount();
    openOn(1, 'sym');
    press(editor()!, 'Escape');
    expect(edits).toHaveLength(0);
    expect(document.activeElement).toBe(gridEl());
  });

  it('Tab commits and moves to the next cell; Shift+Tab to the previous one', () => {
    mount();
    openOn(1, 'sym');
    (editor() as HTMLInputElement).value = 'AAY';
    press(editor()!, 'Tab');
    expect(edits.map((e) => e.value)).toEqual(['AAY']);
    expect(document.activeElement).toBe(gridEl());
    expect(active()).toBe('r0-c1');
    press(gridEl(), 'Enter');
    press(editor()!, 'Tab', { shiftKey: true });
    expect(active()).toBe('r0-c0');
  });

  it('F2 opens the editor too', () => {
    mount();
    m!.api().focusCell(2, 'sym');
    flushSync();
    press(gridEl(), 'F2');
    expect((editor() as HTMLInputElement).value).toBe('BBB');
  });
});

describe('number editor', () => {
  it('keeps a minus sign and a decimal point as typed', () => {
    mount();
    m!.api().focusCell(1, 'px');
    flushSync();
    press(gridEl(), '-');
    const input = editor() as HTMLInputElement;
    expect(input.type).toBe('text');
    expect(input.inputMode).toBe('decimal');
    expect(input.value).toBe('-');
    input.value = '-3.5';
    press(input, 'Enter');
    expect(edits.map((e) => e.value)).toEqual([-3.5]);
  });

  it('refuses a blank instead of writing 0', () => {
    mount();
    openOn(1, 'px');
    (editor() as HTMLInputElement).value = '  ';
    press(editor()!, 'Enter');
    expect(edits).toHaveLength(0);
  });
});

describe('a live value while editing', () => {
  it('a tick on the cell does not overwrite what the user is typing', () => {
    mount();
    openOn(1, 'px');
    (editor() as HTMLInputElement).value = '12';
    m!.api().patchRows([[1, { px: 77.77 }]]);
    flushSync();
    expect((editor() as HTMLInputElement).value).toBe('12');
    press(editor()!, 'Enter');
    expect(edits.map((e) => e.value)).toEqual([12]);
  });
});

describe('select editor', () => {
  it('commits as soon as the pointer picks an option', () => {
    mount();
    openOn(1, 'side');
    const select = editor() as HTMLSelectElement;
    select.dispatchEvent(new Event('pointerup', { bubbles: true }));
    select.value = 'Sell';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    expect(edits.map((e) => e.value)).toEqual(['Sell']);
    expect(document.activeElement).toBe(gridEl());
  });

  it('a change from the arrow keys waits for Enter', () => {
    mount();
    openOn(1, 'side');
    const select = editor() as HTMLSelectElement;
    select.value = 'Sell';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    expect(edits).toHaveLength(0);
    expect(editor()).not.toBeNull();
    press(select, 'Enter');
    expect(edits.map((e) => e.value)).toEqual(['Sell']);
  });
});

describe('Tab at the end of a row', () => {
  it('goes on to the first cell of the next row', () => {
    mount();
    openOn(1, 'side');
    press(editor()!, 'Tab');
    expect(active()).toBe('r1-c0');
  });
});

describe('sorting', () => {
  it('keeps the focus on its row, as the docs promise', () => {
    mount();
    m!.api().focusCell(1, 'sym');
    flushSync();
    expect(active()).toBe('r0-c0');
    // Sort Px descending (click twice): AAA (10) moves below BBB (20).
    const px = m!.target.querySelectorAll('[role=columnheader]')[1] as HTMLElement;
    px.click();
    flushSync();
    px.click();
    flushSync();
    expect(active()).toBe('r1-c0');
    expect(m!.api().getFocusedCell()?.row.id).toBe(1);
  });
});

describe('group headers and the keyboard', () => {
  it('a focused group header is announced, marked, and toggled by Enter', () => {
    m = mountGrid({
      columns: [
        { type: 'text', key: 'sym', header: 'Sym' },
        { type: 'text', key: 'sector', header: 'Sector' },
      ],
      rows: [
        { id: 1, sym: 'AAA', sector: 'Bank' },
        { id: 2, sym: 'BBB', sector: 'Bank' },
        { id: 3, sym: 'CCC', sector: 'Tech' },
      ],
      groupBy: ['sector'],
    });
    m.api().focusCell(1, 'sym');
    flushSync();
    press(gridEl(), 'Home', { ctrlKey: true });
    const id = gridEl().getAttribute('aria-activedescendant')!;
    expect(id).toMatch(/-r0-g$/);
    const cell = document.getElementById(id)!;
    expect(cell).not.toBeNull();
    expect(cell.closest('.group')!.classList.contains('focused')).toBe(true);
    const rowsBefore = m.target.querySelectorAll('.viewport .row').length;
    press(gridEl(), 'Enter');
    expect(m.target.querySelectorAll('.viewport .row').length).toBe(rowsBefore - 2);
    // The header keeps the focus, and says it is closed.
    expect(gridEl().getAttribute('aria-activedescendant')).toBe(id);
    expect(document.getElementById(id)!.getAttribute('aria-expanded')).toBe('false');
    press(gridEl(), 'ArrowRight');
    expect(m.target.querySelectorAll('.viewport .row').length).toBe(rowsBefore);
    // Shift+arrow extends a selection; it does not toggle the group.
    press(gridEl(), 'ArrowLeft', { shiftKey: true });
    expect(m.target.querySelectorAll('.viewport .row').length).toBe(rowsBefore);
  });

  it('the focus on a group header follows it when the rows above change', () => {
    m = mountGrid({
      columns: [
        { type: 'text', key: 'sym', header: 'Sym' },
        { type: 'text', key: 'sector', header: 'Sector' },
      ],
      rows: [
        { id: 1, sym: 'AAA', sector: 'Bank' },
        { id: 2, sym: 'BBB', sector: 'Bank' },
        { id: 3, sym: 'CCC', sector: 'Tech' },
      ],
      groupBy: ['sector'],
    });
    // Focus the Tech header (r3), then collapse Bank above it (r0 by click).
    m.api().focusCell(3, 'sym');
    flushSync();
    press(gridEl(), 'ArrowUp');
    expect(gridEl().getAttribute('aria-activedescendant')).toMatch(/-r3-g$/);
    (m.target.querySelector('.grouprow .toggle') as HTMLElement).click();
    flushSync();
    // The click put the focus on Bank (r0), now closed; Tech is at r1.
    expect(gridEl().getAttribute('aria-activedescendant')).toMatch(/-r0-g$/);
    press(gridEl(), 'ArrowDown');
    expect(gridEl().getAttribute('aria-activedescendant')).toMatch(/-r1-g$/);
  });
});

// A value the grid refuses (not a number, or turned down by `validate`) is
// not dropped without a word: the editor stays open and says so.
describe('a refused value', () => {
  const type = (text: string): void => {
    const input = editor() as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
  };

  it('Enter keeps the editor open, marked invalid, with the text as typed', () => {
    mount();
    openOn(1, 'px');
    type('12abc');
    press(editor()!, 'Enter');
    expect(edits).toHaveLength(0);
    const input = editor() as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.value).toBe('12abc');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(input);
  });

  it('Tab does not move on from a refused value', () => {
    mount();
    openOn(1, 'px');
    type('x');
    press(editor()!, 'Tab');
    expect(editor()).not.toBeNull();
    expect(active()).toBe('r0-c1');
  });

  it('typing clears the mark, and a good value then commits', () => {
    mount();
    openOn(1, 'px');
    type('abc');
    press(editor()!, 'Enter');
    type('12.5');
    expect(editor()!.getAttribute('aria-invalid')).toBeNull();
    press(editor()!, 'Enter');
    expect(edits.map((e) => e.value)).toEqual([12.5]);
    expect(editor()).toBeNull();
    expect(document.activeElement).toBe(gridEl());
  });

  it('Escape leaves a refused editor without writing', () => {
    mount();
    openOn(1, 'px');
    type('abc');
    press(editor()!, 'Enter');
    press(editor()!, 'Escape');
    expect(editor()).toBeNull();
    expect(edits).toHaveLength(0);
    expect(document.activeElement).toBe(gridEl());
  });

  it('a value turned down by validate keeps the editor open too, and validate runs once', () => {
    let calls = 0;
    m = mountGrid({
      columns: [
        {
          type: 'number',
          key: 'px',
          header: 'Px',
          editable: true,
          validate: (v: unknown) => {
            calls++;
            return Number(v) >= 0;
          },
        },
      ],
      rows: rows(),
      onCellEdit: (e: CellEditEvent) => edits.push(e),
    });
    openOn(1, 'px');
    type('-4');
    press(editor()!, 'Enter');
    expect(editor()!.getAttribute('aria-invalid')).toBe('true');
    expect(edits).toHaveLength(0);
    expect(calls).toBe(1);
    type('4');
    press(editor()!, 'Enter');
    expect(edits.map((e) => e.value)).toEqual([4]);
    expect(calls).toBe(2);
  });

  it('writes once when onCellEdit moves the focus away', () => {
    const elsewhere = document.createElement('input');
    document.body.appendChild(elsewhere);
    m = mountGrid({
      columns,
      rows: rows(),
      onCellEdit: (e: CellEditEvent) => {
        edits.push(e);
        elsewhere.focus(); // a confirm dialog, an order ticket
      },
    });
    openOn(1, 'px');
    type('15');
    press(editor()!, 'Enter');
    flushSync();
    elsewhere.remove();
    expect(edits.map((e) => e.value)).toEqual([15]);
    expect(editor()).toBeNull();
  });

  it('closes the editor even when onCellEdit throws, and does not write again', () => {
    let calls = 0;
    m = mountGrid({
      columns,
      rows: rows(),
      onCellEdit: () => {
        calls++;
        throw new Error('rejected by the app');
      },
    });
    openOn(1, 'px');
    type('15');
    const input = editor()!;
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      errors.push(e.error);
      e.preventDefault();
    };
    window.addEventListener('error', onError);
    try {
      press(input, 'Enter');
    } catch (e) {
      errors.push(e);
    }
    window.removeEventListener('error', onError);
    flushSync();
    expect(errors).toHaveLength(1);
    expect(editor()).toBeNull();
    input.dispatchEvent(new FocusEvent('blur'));
    expect(calls).toBe(1);
  });

  it('leaving the editor with a refused value closes it and keeps the old value', () => {
    mount();
    openOn(1, 'px');
    type('abc');
    editor()!.dispatchEvent(new FocusEvent('blur'));
    flushSync();
    expect(editor()).toBeNull();
    expect(edits).toHaveLength(0);
  });

  // The user has moved on, so the editor cannot stay: the cell itself shows,
  // for a moment, that what was typed there was not taken.
  describe('the cell left behind', () => {
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }));
    const proto = HTMLElement.prototype as unknown as { animate?: unknown };
    const before = proto.animate;
    afterEach(() => {
      proto.animate = before;
      animate.mockClear();
      cancel.mockClear();
    });
    const pxCell = () => m!.target.querySelector('[id$="-r0-c1"]') as HTMLElement;

    it('is outlined for a moment when its refused value was left', () => {
      mount();
      proto.animate = animate; // jsdom has no Web Animations
      openOn(1, 'px');
      type('abc');
      editor()!.dispatchEvent(new FocusEvent('blur'));
      flushSync();
      expect(animate).toHaveBeenCalledTimes(1);
      expect(animate.mock.contexts[0]).toBe(pxCell());
    });

    it('is not when the value was saved, cancelled, or never typed', () => {
      mount();
      proto.animate = animate;
      openOn(1, 'px');
      type('12');
      editor()!.dispatchEvent(new FocusEvent('blur'));
      flushSync();
      openOn(1, 'px');
      type('abc');
      press(editor()!, 'Escape');
      openOn(2, 'px');
      editor()!.dispatchEvent(new FocusEvent('blur'));
      flushSync();
      expect(edits.map((e) => e.value)).toEqual([12, 20]);
      expect(animate).not.toHaveBeenCalled();
    });

    it('is not when a blank number cell was opened and left untouched', () => {
      m = mountGrid({ columns, rows: [{ id: 1, sym: 'AAA', px: null, side: 'Buy' }], onCellEdit: (e: CellEditEvent) => edits.push(e) });
      proto.animate = animate;
      openOn(1, 'px');
      editor()!.dispatchEvent(new FocusEvent('blur'));
      flushSync();
      expect(editor()).toBeNull();
      expect(edits).toHaveLength(0);
      expect(animate).not.toHaveBeenCalled();
    });

    // A row's cells are reused for whichever row comes to that place.
    it('loses the outline when its place goes to another row', () => {
      mount();
      proto.animate = animate;
      openOn(1, 'px');
      type('abc');
      editor()!.dispatchEvent(new FocusEvent('blur'));
      flushSync();
      expect(cancel).not.toHaveBeenCalled();
      m!.api().applyState({ ...m!.api().getState(), sorts: [{ key: 'px', dir: 'desc' }] });
      flushSync();
      expect(pxCell().textContent).toContain('20');
      expect(cancel).toHaveBeenCalledTimes(1);
    });

    it('works where the browser has no Web Animations', () => {
      mount();
      proto.animate = undefined;
      openOn(1, 'px');
      type('abc');
      editor()!.dispatchEvent(new FocusEvent('blur'));
      flushSync();
      expect(editor()).toBeNull();
    });
  });

  describe('a custom editor', () => {
    const custom = () => m!.target.querySelector('.commit-editor') as HTMLInputElement | null;
    function mountCustom(): void {
      answers.length = 0;
      m = mountGrid({
        columns: [{ type: 'number', key: 'px', header: 'Px', editable: true, editor: CommitEditor, validate: (v: unknown) => Number(v) >= 0 }],
        rows: rows(),
        onCellEdit: (e: CellEditEvent) => edits.push(e),
      });
      openOn(1, 'px');
    }

    it('hears false from commit and stays open when validate turns the value down', () => {
      mountCustom();
      custom()!.value = '-4';
      press(custom()!, 'Enter');
      expect(answers).toEqual([false]);
      expect(custom()).not.toBeNull();
      expect(edits).toHaveLength(0);
    });

    it('hears false, and nothing is written, once the edit has ended', () => {
      mountCustom();
      press(custom()!, 'Escape');
      expect(custom()).toBeNull();
      expect(last.commit!(4)).toBe(false);
      expect(edits).toHaveLength(0);
    });

    it('can take the focus, and so be left, with nothing focusable in it', () => {
      mountCustom();
      expect(custom()!.closest('.bo-edit-custom')!.getAttribute('tabindex')).toBe('-1');
    });

    describe('left after a refusal', () => {
      const cancel = vi.fn();
      const animate = vi.fn(() => ({ cancel }));
      const proto = HTMLElement.prototype as unknown as { animate?: unknown };
      const before = proto.animate;
      afterEach(() => {
        proto.animate = before;
        animate.mockClear();
        vi.useRealTimers();
      });
      function leave(): void {
        custom()!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        vi.runAllTimers();
        flushSync();
      }

      it('closes, keeps the old value and outlines its cell for a moment', () => {
        vi.useFakeTimers();
        mountCustom();
        proto.animate = animate;
        custom()!.value = '-4';
        press(custom()!, 'Enter');
        (m!.target.querySelector('[role=grid]') as HTMLElement).focus();
        leave();
        expect(custom()).toBeNull();
        expect(edits).toHaveLength(0);
        expect(animate).toHaveBeenCalledTimes(1);
      });

      it('does not outline a cell whose editor was left without a refusal', () => {
        vi.useFakeTimers();
        mountCustom();
        proto.animate = animate;
        (m!.target.querySelector('[role=grid]') as HTMLElement).focus();
        leave();
        expect(custom()).toBeNull();
        expect(animate).not.toHaveBeenCalled();
      });
    });

    it('hears true and closes when the value is saved', () => {
      mountCustom();
      custom()!.value = '4';
      press(custom()!, 'Enter');
      expect(answers).toEqual([true]);
      expect(custom()).toBeNull();
      expect(edits.map((e) => e.value)).toEqual([4]);
    });
  });

  it('reads a number typed in the grid locale', () => {
    m = mountGrid({ columns, rows: rows(), locale: 'vi-VN', onCellEdit: (e: CellEditEvent) => edits.push(e) });
    openOn(1, 'px');
    type('1,5');
    press(editor()!, 'Enter');
    expect(edits.map((e) => e.value)).toEqual([1.5]);
  });
});

describe('a row source', () => {
  it('a new sort clears the selection (its rows reload)', async () => {
    const { createArraySource } = await import('./source.js');
    const source = createArraySource(rows());
    m = mountGrid({ columns, rows: [], source, height: 200 });
    await Promise.resolve();
    flushSync();
    const cell = m.target.querySelector('[id$="-r0-c0"]') as HTMLElement;
    cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    flushSync();
    expect(active()).toBe('r0-c0');
    (m.target.querySelectorAll('[role=columnheader]')[0] as HTMLElement).click();
    flushSync();
    expect(active()).toBeNull();
  });
});
