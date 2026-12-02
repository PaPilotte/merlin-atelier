<script lang="ts">
  import { direct } from '#lib/client/direct.svelte.ts';
  import { glisserPourFermer } from '#lib/client/gestes.ts';

  const retirer = (id: number) => (direct.toasts = direct.toasts.filter((t) => t.id !== id));
</script>

<div class="pile" aria-live="polite">
  {#each direct.toasts as t (t.id)}
    <!-- Toucher ou glisser de côté pour congédier -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div
      class="toast carte {t.niveau}"
      onclick={(e) => !(e.target as HTMLElement).closest('a') && retirer(t.id)}
      use:glisserPourFermer={{ sens: 'droite', fermer: () => retirer(t.id) }}
    >
      <strong>{t.titre}</strong>
      {#if t.message}<p>{t.message}</p>{/if}
      {#if t.lien}<a href={t.lien} onclick={() => retirer(t.id)}>Ouvrir</a>{/if}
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
    padding: 0.7rem 0.95rem;
    border-left: 3px solid var(--accent);
    background: var(--surface);
    box-shadow: var(--ombre-forte);
    animation: entre 0.22s ease-out;
    cursor: pointer;
    touch-action: pan-y;
    user-select: none;
  }
  .toast strong {
    font-family: var(--police-titre);
    font-weight: 400;
    font-size: 1.08rem;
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
    font-size: 0.92rem;
    color: var(--encre-2);
  }
  .toast a {
    font-size: 0.9rem;
  }
  @keyframes entre {
    from {
      transform: translateY(8px);
      opacity: 0;
    }
  }
  /* Sur téléphone, en haut : en bas, ils masqueraient la zone de saisie. */
  @media (max-width: 860px) {
    .pile {
      bottom: auto;
      top: calc(env(safe-area-inset-top) + 0.5rem);
      left: 0.5rem;
      right: 0.5rem;
      max-width: none;
    }
    @keyframes entre {
      from {
        transform: translateY(-10px);
        opacity: 0;
      }
    }
  }
</style>
