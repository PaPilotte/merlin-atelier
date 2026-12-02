<script lang="ts">
  import { rendre } from '#lib/markdown.ts';
  let { source, existants, titres, classe = '' }: { source: string; existants?: Set<string>; titres?: Record<string, string>; classe?: string } = $props();
  const html = $derived(rendre(source, { existants, titres }));
</script>

<div class="prose {classe}">{@html html}</div>
