<script lang="ts">
  import UpperSection from "$lib/components/UpperSection.svelte";
  import LowerSection from "$lib/components/LowerSection.svelte";
  import PlayerList from "$lib/components/PlayerList.svelte";
  import YahtzeeBonus from "$lib/components/YahtzeeBonus.svelte";
  import { calculateGrandTotal } from "$lib/scoring";
  import { gameState } from "$lib/stores/gameStore";

  // Props for when we need multiplayer/game state later
  const {
    gameId,
    playerId,
    playerName = "Player 1"
  } = $props<{
    gameId?: string;
    playerId?: string;
    playerName?: string;
  }>();

  // Get state from store and calculate totals
  const state = $derived($gameState);
  const totals = $derived(calculateGrandTotal(state.upper, state.lower));
  const grandTotal = $derived(totals.grandTotal + (state.yahtzeBonusCount || 0) * 100);

  // Use player name from store if available, fallback to prop
  const displayPlayerName = $derived(state.playerName || playerName || "Player 1");
  const displayGameId = $derived(state.gameId || gameId);
</script>

<div class="scorecard-container max-w-6xl mx-auto p-6 space-y-8">
  <!-- Player Header -->
  <div class="text-center">
    <h1 class="text-3xl font-bold text-gray-900 mb-2">Yahtzee Scorecard</h1>
    <h2 class="text-xl text-gray-600">{displayPlayerName}</h2>
    {#if displayGameId}
      <p class="text-sm text-gray-500 mt-1">Game: {displayGameId}</p>
    {/if}
  </div>

  <!-- Main Content Grid -->
  <div class="grid lg:grid-cols-2 gap-8">
    <!-- Scorecard Sections -->
    <!-- <div class="lg:col-span-2 grid lg:grid-cols-2 gap-8"> -->
    <div class="flex flex-col">
      <!-- Upper Section -->
      <div>
        <UpperSection />
      </div>

      <!-- Lower Section -->
      <div>
        <LowerSection />
      </div>

      <div>
        <YahtzeeBonus />
      </div>
    </div>

    <!-- Sidebar with Player List -->
    <div class="space-y-6">
      <PlayerList />
    </div>
  </div>

  <!-- Grand Total Display -->
  <div class="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 mx-auto w-fit sm:w-full sm:max-w-xl">
    <dl class="flex items-stretch sm:w-full rounded-2xl border border-border bg-surface/85 p-1 text-center shadow-lg shadow-ink/10 backdrop-blur-md">
      <div class="min-w-16 px-4 py-1 sm:flex-1 sm:py-2">
        <dt class="text-[11px] font-medium tracking-wide text-ink-muted uppercase">Upper</dt>
        <dd class="text-lg font-semibold text-ink tabular-nums">{totals.upperTotal}</dd>
      </div>
      <div class="relative min-w-16 px-4 py-1 sm:flex-1 sm:py-2 before:absolute before:inset-y-2 before:left-0 before:w-px before:bg-border">
        <dt class="text-[11px] font-medium tracking-wide text-ink-muted uppercase">Lower</dt>
        <dd class="text-lg font-semibold text-ink tabular-nums">{totals.lowerTotal}</dd>
      </div>
      <div class="ml-1 rounded-xl bg-accent-soft px-5 py-1 text-accent-dark sm:flex-1 sm:py-2">
        <dt class="text-[11px] font-medium tracking-wide text-accent/70 uppercase">Total</dt>
        <dd class="text-lg font-bold tabular-nums">{grandTotal}</dd>
      </div>
    </dl>
  </div>
</div>
