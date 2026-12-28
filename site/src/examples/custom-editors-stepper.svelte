<script lang="ts">
  import { untrack } from 'svelte';
  import type { CellEditorProps } from 'bo-grid';

  // A custom editor: step a quantity by a lot of 100 (buttons, or ↑ / ↓). Enter or OK saves;
  // Escape, or focus leaving the editor, cancels (the grid handles both).
  let { value, commit }: CellEditorProps = $props();
  let qty = $state(untrack(() => Number(value) || 0));
  // commit() answers false when the column's `validate` turns the value down:
  // the editor stays open, and marks the quantity until it changes.
  let refused = $state(false);
  const save = () => (refused = !commit(qty));
  const step = (by: number) => {
    qty = Math.max(0, qty + by);
    refused = false;
  };

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowUp') step(100);
    else if (e.key === 'ArrowDown') step(-100);
    else if (e.key === 'Enter') save();
  }
</script>

<span style="display: inline-flex; gap: 4px; align-items: center">
  <!-- First in the editor, so it takes the focus when the editor opens. -->
  <span role="spinbutton" tabindex="0" aria-label="Quantity" aria-valuenow={qty} aria-valuemin={0} aria-invalid={refused} onkeydown={onKey} style="min-width: 5ch; text-align: right" style:color={refused ? 'var(--bo-amber)' : null}>{qty}</span>
  <button type="button" onclick={() => step(-100)} aria-label="100 less">−</button>
  <button type="button" onclick={() => step(100)} aria-label="100 more">+</button>
  <button type="button" onclick={save}>OK</button>
</span>
