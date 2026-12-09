# Yahtzee Scorecard

SvelteKit app with multiplayer score sync backed by [PocketBase](https://pocketbase.io).

## Setup

```sh
cp .env.example .env   # set VITE_POCKETBASE_URL
npm install
npm run dev
```

## PocketBase

Collections live in `pocketbase/collections.json` (`yahtzee_games`, `yahtzee_game_players`, `yahtzee_game_scores`).
Import them in the PocketBase dashboard under **Settings → Import collections**. Leave "delete missing" **off**:
the server is shared with other apps.
