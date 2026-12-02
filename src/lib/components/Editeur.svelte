<script lang="ts">
  // Éditeur Markdown (CodeMirror 6), chargé à la demande. Ctrl/Cmd+S enregistre.
  import { onMount } from 'svelte';
  import type { EditorView } from '@codemirror/view';

  let { valeur = $bindable(''), surEnregistrer }: { valeur?: string; surEnregistrer?: () => void } = $props();
  let hote: HTMLDivElement;
  let vue: EditorView | null = null;

  onMount(() => {
    let detruit = false;
    (async () => {
      const [{ EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection }, { EditorState }, { markdown }, { defaultKeymap, history, historyKeymap, indentWithTab }, { syntaxHighlighting, defaultHighlightStyle }] =
        await Promise.all([
          import('@codemirror/view'),
          import('@codemirror/state'),
          import('@codemirror/lang-markdown'),
          import('@codemirror/commands'),
          import('@codemirror/language')
        ]);
      if (detruit) return;
      vue = new EditorView({
        parent: hote,
        state: EditorState.create({
          doc: valeur,
          extensions: [
            lineNumbers(),
            history(),
            drawSelection(),
            highlightActiveLine(),
            markdown(),
            syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
            EditorView.lineWrapping,
            keymap.of([
              { key: 'Mod-s', preventDefault: true, run: () => (surEnregistrer?.(), true) },
              indentWithTab,
              ...defaultKeymap,
              ...historyKeymap
            ]),
            EditorView.updateListener.of((u) => {
              if (u.docChanged) valeur = u.state.doc.toString();
            }),
            EditorView.theme({
              '&': { fontSize: '14px', backgroundColor: 'var(--surface)', color: 'var(--encre)', height: '100%' },
              '.cm-content': { fontFamily: 'var(--police-mono)', caretColor: 'var(--accent)', padding: '12px 0' },
              '.cm-gutters': { backgroundColor: 'var(--surface-2)', color: 'var(--encre-3)', border: 'none' },
              '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--accent) 7%, transparent)' },
              '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--encre)' },
              '&.cm-focused': { outline: 'none' },
              '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--accent) 25%, transparent) !important' },
              '.cm-scroller': { overflow: 'auto' }
            })
          ]
        })
      });
    })();
    return () => {
      detruit = true;
      vue?.destroy();
    };
  });

  // Si la valeur change de l'extérieur (rechargement après une écriture de Merlin), on met l'éditeur à jour.
  $effect(() => {
    const v = valeur;
    if (vue && v !== vue.state.doc.toString()) vue.dispatch({ changes: { from: 0, to: vue.state.doc.length, insert: v } });
  });
</script>

<div class="editeur" bind:this={hote}></div>

<style>
  .editeur {
    border: 1px solid var(--bord-fort);
    border-radius: var(--r-petit);
    overflow: hidden;
    min-height: 320px;
    height: 100%;
  }
  .editeur :global(.cm-editor) {
    height: 100%;
    min-height: 320px;
  }
</style>
