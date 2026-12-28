<script module lang="ts">
  /** What `commit` answered, one entry a call. */
  export const answers: unknown[] = [];
  /** The open editor's `commit`, to call after the edit has ended. */
  export const last: { commit: ((value: unknown) => boolean) | null } = { commit: null };
</script>

<script lang="ts">
  // A custom editor for tests: Enter commits the typed text as a number.
  import { untrack } from 'svelte';
  import type { CellEditorProps } from '../column.js';
  let { value, commit }: CellEditorProps = $props();
  last.commit = untrack(() => commit);
</script>

<input
  class="commit-editor"
  value={String(value ?? '')}
  onkeydown={(e) => {
    if (e.key === 'Enter') answers.push(commit(Number(e.currentTarget.value)));
  }}
/>
