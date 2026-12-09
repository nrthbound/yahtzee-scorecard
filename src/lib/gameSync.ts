import { ClientResponseError, type RecordModel, type UnsubscribeFunc } from 'pocketbase';
import { pb } from '$lib/pocketbase';
import { gameState, setGameInfo } from '$lib/stores/gameStore';
import type { GameState } from '$lib/stores/gameStore';
import { writable } from 'svelte/store';

// Score categories, keyed by their stored (snake_case) names.
// Stored in a single JSON field because PocketBase number/bool fields
// can't be null, and null is how we tell "not filled in" apart from 0.
export interface StoredScores {
  ones?: number | null;
  twos?: number | null;
  threes?: number | null;
  fours?: number | null;
  fives?: number | null;
  sixes?: number | null;
  three_of_a_kind?: number | null;
  four_of_a_kind?: number | null;
  full_house?: boolean | null;
  small_straight?: boolean | null;
  large_straight?: boolean | null;
  yahtzee?: boolean | null;
  chance?: number | null;
}

interface GameRecord extends RecordModel {
  code: string;
  created_by: string;
  status: 'active' | 'completed';
  saved_until: string;
}

interface GamePlayerRecord extends RecordModel {
  game: string;
  player_name: string;
  joined_at: string;
}

interface GameScoreRecord extends RecordModel {
  game: string;
  player_name: string;
  scores: StoredScores | null;
  yahtzee_bonus_count: number;
  scratched_categories: string[] | null;
}

const games = () => pb.collection<GameRecord>('yahtzee_games');
const gamePlayers = () => pb.collection<GamePlayerRecord>('yahtzee_game_players');
const gameScores = () => pb.collection<GameScoreRecord>('yahtzee_game_scores');

// When the current game is saved until ("Save Game"), or null if it isn't.
// Unsaved games are deleted by the server after 24h without score changes.
export const savedUntil = writable<Date | null>(null);

const parseSavedUntil = (value: string | undefined) => (value ? new Date(value.replace(' ', 'T')) : null);

// Global subscription reference. subscriptionGeneration lets an in-flight
// setup notice it was superseded (or cleaned up) while it was awaiting.
let unsubscribeGame: UnsubscribeFunc | null = null;
let subscriptionGeneration = 0;

// Game code -> PocketBase record id
const gameRecordIds = new Map<string, string>();

// Development logging helper
const log = (message: string, data?: unknown) => {
  if (import.meta.env.DEV) {
    console.log(message, data);
  }
};

const isNotFound = (error: unknown) => error instanceof ClientResponseError && error.status === 404;

// Return the first matching record, or null if there isn't one
async function findFirst<T>(lookup: () => Promise<T>): Promise<T | null> {
  try {
    return await lookup();
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

async function getGameByCode(code: string, filter = '') {
  const game = await findFirst(() =>
    games().getFirstListItem(pb.filter(`code = {:code}${filter}`, { code }))
  );
  if (game) gameRecordIds.set(code, game.id);
  return game;
}

async function getGameRecordId(code: string): Promise<string> {
  const cached = gameRecordIds.get(code);
  if (cached) return cached;

  const game = await getGameByCode(code);
  if (!game) throw new Error(`Game "${code}" not found`);
  return game.id;
}

function findScoreRecord(gameRecordId: string, playerName: string) {
  return findFirst(() =>
    gameScores().getFirstListItem(
      pb.filter('game = {:game} && player_name = {:player}', { game: gameRecordId, player: playerName })
    )
  );
}

// Set up real-time subscription for game updates
export async function setupGameSubscription(gameId: string, playerName: string) {
  // Clean up existing subscription
  cleanupGameSubscription();
  const generation = subscriptionGeneration;

  const gameRecordId = await getGameRecordId(gameId);

  const unsubscribe = await gameScores().subscribe(
    '*',
    (event) => {
      log('Real-time update received:', event);
      // Only update if the change is from another player
      if (event.record.player_name !== playerName) {
        loadGameState(gameId, playerName);
      }
    },
    { filter: pb.filter('game = {:game}', { game: gameRecordId }) }
  );

  // Superseded or cleaned up while we were awaiting
  if (generation !== subscriptionGeneration) {
    unsubscribe();
    return;
  }
  unsubscribeGame = unsubscribe;

  log('Real-time subscription setup for game:', gameId);
}

// Clean up subscription
export function cleanupGameSubscription() {
  subscriptionGeneration++;
  if (unsubscribeGame) {
    unsubscribeGame();
    unsubscribeGame = null;
    log('Game subscription cleaned up');
  }
}

// Generate a random 6-digit game ID
function generateGameId(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// Check if a game ID already exists
async function isGameIdTaken(gameId: string): Promise<boolean> {
  try {
    return (await getGameByCode(gameId)) !== null;
  } catch {
    return true; // Assume taken on error to be safe
  }
}

// Create a new game session
export async function createGame(createdBy: string, customGameId?: string) {
  try {
    let gameId = customGameId;

    // If no custom ID provided, generate a unique 6-digit code
    if (!gameId) {
      let attempts = 0;
      do {
        gameId = generateGameId();
        attempts++;
        if (attempts > 10) {
          throw new Error('Unable to generate unique game ID. Please try again.');
        }
      } while (await isGameIdTaken(gameId));
    } else {
      // Validate custom game ID
      if (!/^[a-zA-Z0-9]{3,12}$/.test(gameId)) {
        throw new Error('Game ID must be 3-12 characters long and contain only letters and numbers');
      }

      // Check if custom ID is already taken
      if (await isGameIdTaken(gameId)) {
        throw new Error(`Game ID "${gameId}" is already taken. Please choose another.`);
      }
    }

    const game = await games().create({
      code: gameId,
      created_by: createdBy,
      status: 'active'
    });
    gameRecordIds.set(game.code, game.id);
    savedUntil.set(null);

    // Add the creator as the first player
    await gamePlayers().create({
      game: game.id,
      player_name: createdBy,
      joined_at: new Date().toISOString()
    });

    // Create initial score record
    await gameScores().create({
      game: game.id,
      player_name: createdBy,
      scores: {},
      yahtzee_bonus_count: 0,
      scratched_categories: []
    });

    // Update local store with game info
    setGameInfo(game.code, crypto.randomUUID(), createdBy);

    // Setup real-time subscription
    await setupGameSubscription(game.code, createdBy);

    log('Game created:', game.code);
    return game.code;

  } catch (error) {
    log('Failed to create game:', error);
    throw error;
  }
}

// Join an existing game
export async function joinGame(gameId: string, playerName: string) {
  try {
    log('Attempting to join game:', { gameId, playerName });

    // Check if game exists and is active
    const game = await getGameByCode(gameId, ' && status = "active"');

    if (!game) {
      throw new Error('Game not found or not active');
    }

    log('Game found:', game);
    savedUntil.set(parseSavedUntil(game.saved_until));

    // Add player to game unless they're already in it (e.g. rejoining)
    const existingPlayer = await findFirst(() =>
      gamePlayers().getFirstListItem(
        pb.filter('game = {:game} && player_name = {:player}', { game: game.id, player: playerName })
      )
    );

    if (!existingPlayer) {
      try {
        await gamePlayers().create({
          game: game.id,
          player_name: playerName,
          joined_at: new Date().toISOString()
        });
      } catch (error) {
        log('Player insert error:', error);
        throw new Error(`Failed to add player: ${(error as Error).message}`);
      }
      log('Player added');
    } else {
      log('Player already in game');
    }

    // Only create initial score record if it doesn't exist
    const existingScore = await findScoreRecord(game.id, playerName);

    if (!existingScore) {
      log('🆕 Creating new score record');
      try {
        await gameScores().create({
          game: game.id,
          player_name: playerName,
          scores: {},
          yahtzee_bonus_count: 0,
          scratched_categories: []
        });
      } catch (error) {
        log('Score insert error:', error);
        throw new Error(`Failed to create score record: ${(error as Error).message}`);
      }
    } else {
      log('Score record already exists, skipping creation');
    }

    // Update local store
    setGameInfo(gameId, crypto.randomUUID(), playerName);

    // Load existing game state for this player
    await loadGameState(gameId, playerName);

    // Setup real-time subscription
    await setupGameSubscription(gameId, playerName);

    log('✅ Joined game:', gameId);
    return gameId;

  } catch (error) {
    log('Failed to join game:', error);
    throw error;
  }
}

// Keep the game for a week even if nobody plays it (server sets the date)
export async function saveGame(gameId: string): Promise<Date> {
  const result = await pb.send<{ saved_until: string }>(
    `/api/yahtzee/games/${encodeURIComponent(gameId)}/save`,
    { method: 'POST' }
  );
  const date = parseSavedUntil(result.saved_until)!;
  savedUntil.set(date);
  return date;
}

// Load game state from database
export async function loadGameState(gameId: string, playerName: string) {
  try {
    log('Loading game state for:', { gameId, playerName });

    const data = await findScoreRecord(await getGameRecordId(gameId), playerName);

    if (data) {
      log('Raw database data:', data);

      const scores = data.scores ?? {};
      const scratchedCategories = data.scratched_categories ?? [];

      // Helper function to get value (null, number, boolean, or 'scratch')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const getValue = (dbValue: any, categoryName: string) => {
        if (scratchedCategories.includes(categoryName)) {
          return 'scratch';
        }
        return dbValue ?? null;
      };

      // Update store with loaded data
      gameState.update(state => ({
        ...state,
        upper: {
          ones: getValue(scores.ones, 'ones'),
          twos: getValue(scores.twos, 'twos'),
          threes: getValue(scores.threes, 'threes'),
          fours: getValue(scores.fours, 'fours'),
          fives: getValue(scores.fives, 'fives'),
          sixes: getValue(scores.sixes, 'sixes')
        },
        lower: {
          threeOfAKind: getValue(scores.three_of_a_kind, 'threeOfAKind'),
          fourOfAKind: getValue(scores.four_of_a_kind, 'fourOfAKind'),
          fullHouse: getValue(scores.full_house, 'fullHouse'),
          smallStraight: getValue(scores.small_straight, 'smallStraight'),
          largeStraight: getValue(scores.large_straight, 'largeStraight'),
          yahtzee: getValue(scores.yahtzee, 'yahtzee'),
          chance: getValue(scores.chance, 'chance')
        },
        yahtzeBonusCount: data.yahtzee_bonus_count || 0
      }));
    } else {
      log('ℹNo existing game state found (new player)');
    }

  } catch (error) {
    log('Failed to load game state:', error);
    throw error;
  }
}

// Save current game state to database
export async function saveGameState(state: GameState) {
  if (!state.gameId || !state.playerName) {
    log('No game ID or player name, skipping save');
    return;
  }

  try {
    // Map scratched categories
    const scratchedCategories: string[] = [];

    // Check upper section for scratches
    Object.entries(state.upper).forEach(([key, value]) => {
      if (value === 'scratch') {
        scratchedCategories.push(key);
      }
    });

    // Check lower section for scratches
    Object.entries(state.lower).forEach(([key, value]) => {
      if (value === 'scratch') {
        scratchedCategories.push(key);
      }
    });

    const unscratched = <T>(value: T) => (value === 'scratch' ? null : value);

    const scores: StoredScores = {
      // Upper section
      ones: unscratched(state.upper.ones) as number | null,
      twos: unscratched(state.upper.twos) as number | null,
      threes: unscratched(state.upper.threes) as number | null,
      fours: unscratched(state.upper.fours) as number | null,
      fives: unscratched(state.upper.fives) as number | null,
      sixes: unscratched(state.upper.sixes) as number | null,

      // Lower section
      three_of_a_kind: unscratched(state.lower.threeOfAKind) as number | null,
      four_of_a_kind: unscratched(state.lower.fourOfAKind) as number | null,
      full_house: unscratched(state.lower.fullHouse) as boolean | null,
      small_straight: unscratched(state.lower.smallStraight) as boolean | null,
      large_straight: unscratched(state.lower.largeStraight) as boolean | null,
      yahtzee: unscratched(state.lower.yahtzee) as boolean | null,
      chance: unscratched(state.lower.chance) as number | null
    };

    const update = {
      scores,
      yahtzee_bonus_count: state.yahtzeBonusCount || 0,
      scratched_categories: scratchedCategories
    };

    const gameRecordId = await getGameRecordId(state.gameId);
    const existing = await findScoreRecord(gameRecordId, state.playerName);

    if (existing) {
      await gameScores().update(existing.id, update);
    } else {
      await gameScores().create({ game: gameRecordId, player_name: state.playerName, ...update });
    }

    log('✅ Game state saved');

  } catch (error) {
    log('Failed to save game state:', error);
    // Don't throw - we don't want to break the UI for save failures
  }
}

// Fetch all players and their scores for a game
export async function fetchGamePlayers(gameId: string) {
  try {
    const gameRecordId = await getGameRecordId(gameId);
    const filter = pb.filter('game = {:game}', { game: gameRecordId });

    const [playersData, scoresData] = await Promise.all([
      gamePlayers().getFullList({ filter, sort: 'joined_at', fields: 'player_name,joined_at' }),
      gameScores().getFullList({
        filter,
        fields: 'player_name,scores,yahtzee_bonus_count,scratched_categories'
      })
    ]);

    // Combine the data, flattening scores into the shape PlayerList expects
    return playersData.map(player => {
      const playerScores = scoresData.find(score => score.player_name === player.player_name);
      return {
        player_name: player.player_name,
        joined_at: player.joined_at,
        scores: playerScores
          ? {
              ...(playerScores.scores ?? {}),
              yahtzee_bonus_count: playerScores.yahtzee_bonus_count || 0,
              scratched_categories: playerScores.scratched_categories ?? []
            }
          : {}
      };
    });

  } catch (error) {
    log('Failed to fetch game players:', error);
    throw error;
  }
}
