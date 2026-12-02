<script lang="ts">
  import { direct } from '#lib/client/direct.svelte.ts';
</script>

<div class="pile" aria-live="polite">
  {#each direct.toasts as t (t.id)}
    <div class="toast carte {t.niveau}">
      <strong>{t.titre}</strong>
      {#if t.message}<p>{t.message}</p>{/if}
      {#if t.lien}<a href={t.lien}>Ouvrir</a>{/if}
    </div>
  {/each}
</div>

<style>
  .pile {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 100;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-width: min(380px, calc(100vw - 2rem));
  }
  .toast {
    padding: 0.7rem 0.9rem;
    border-left: 4px solid var(--accent);
    box-shadow: var(--ombre-forte);
    animation: entre 0.2s ease-out;
  }
  .toast.rappel {
    border-left-color: var(--or);
  }
  .toast.alerte {
    border-left-color: var(--danger);
  }
  .toast p {
    margin: 0.2rem 0 0;
    white-space: pre-line;
    font-size: 0.9rem;
    color: var(--encre-2);
  }
  .toast a {
    font-size: 0.85rem;
  }
  @keyframes entre {
    from {
      transform: translateY(8px);
      opacity: 0;
    }
  }
  @media (max-width: 860px) {
    .pile {
      bottom: calc(70px + env(safe-area-inset-bottom));
    }
  }
</style>
