<script lang="ts">
  import UpperSection from "$lib/components/UpperSection.svelte";
  import LowerSection from "$lib/components/LowerSection.svelte";
  import PlayerList from "$lib/components/PlayerList.svelte";
  import YahtzeeBonus from "$lib/components/YahtzeeBonus.svelte";
  import { calculateGrandTotal } from "$lib/scoring";
  import { gameState } from "$lib/stores/gameStore";
  import { saveGame, savedUntil } from "$lib/gameSync";

  // Props for when we need multiplayer/game state later
  const {
    gameId,
    playerName = "Player 1"
  } = $props<{
    gameId?: string;
    playerName?: string;
  }>();

  // Get state from store and calculate totals
  const game = $derived($gameState);
  const totals = $derived(calculateGrandTotal(game.upper, game.lower));
  const grandTotal = $derived(totals.grandTotal + (game.yahtzeBonusCount || 0) * 100);

  // Use player name from store if available, fallback to prop
  const displayPlayerName = $derived(game.playerName || playerName || "Player 1");
  const displayGameId = $derived(game.gameId || gameId);

  let saving = $state(false);
  let saveMessage = $state('');
  let saveError = $state(false);

  const formatDate = (date: Date) =>
    date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

  async function handleSaveGame() {
    if (!displayGameId) return;
    saving = true;
    saveError = false;
    try {
      const until = await saveGame(displayGameId);
      saveMessage = `Game will be saved for 1 week (until ${formatDate(until)}).`;
    } catch {
      saveError = true;
      saveMessage = "Couldn't save the game. Please try again.";
    } finally {
      saving = false;
    }
  }
</script>

<div class="scorecard-container max-w-6xl mx-auto p-6 space-y-8">
  <!-- Player Header -->
  <div class="text-center">
    <h1 class="text-3xl font-bold text-gray-900 mb-2">Yahtzee Scorecard</h1>
    <h2 class="text-xl text-gray-600">{displayPlayerName}</h2>
    {#if displayGameId}
      <p class="text-sm text-gray-500 mt-1">Game: {displayGameId}</p>
      <div class="mt-3 flex flex-col items-center gap-1.5">
        <button
          onclick={handleSaveGame}
          disabled={saving}
          class="cursor-pointer rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium text-accent-dark shadow-xs hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? "Saving..." : $savedUntil ? "Extend save" : "Save Game"}
        </button>
        {#if saveMessage}
          <p class="text-xs {saveError ? 'text-red-600' : 'text-ink-muted'}" role="status">{saveMessage}</p>
        {:else if $savedUntil}
          <p class="text-xs text-ink-muted">Saved until {formatDate($savedUntil)}</p>
        {:else}
          <p class="text-xs text-ink-faint">Unsaved games are removed after 24 hours without play.</p>
        {/if}
      </div>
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
    <dl class="flex items-stretch sm:w-full rounded-md border border-border bg-surface/85 p-1 text-center shadow-lg shadow-ink/10 backdrop-blur-md">
      <div class="min-w-16 px-4 py-1 sm:flex-1 sm:py-2">
        <dt class="text-[11px] font-medium tracking-wide text-ink-muted uppercase">Upper</dt>
        <dd class="text-lg font-semibold text-ink tabular-nums">{totals.upperTotal}</dd>
      </div>
      <div class="relative min-w-16 px-4 py-1 sm:flex-1 sm:py-2 before:absolute before:inset-y-2 before:left-0 before:w-px before:bg-border">
        <dt class="text-[11px] font-medium tracking-wide text-ink-muted uppercase">Lower</dt>
        <dd class="text-lg font-semibold text-ink tabular-nums">{totals.lowerTotal}</dd>
      </div>
      <div class="ml-1 rounded-xs bg-accent-soft px-5 py-1 text-accent-dark sm:flex-1 sm:py-2">
        <dt class="text-[11px] font-medium tracking-wide text-accent/70 uppercase">Total</dt>
        <dd class="text-lg font-bold tabular-nums">{grandTotal}</dd>
      </div>
    </dl>
  </div>
</div>
