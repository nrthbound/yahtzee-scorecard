/// <reference path="../pb_data/types.d.ts" />

// Yahtzee game lifecycle. Logic lives in yahtzee_lib.js: PocketBase runs each
// handler in its own scope, so shared code has to be require()d inside it.

// Delete games with no score activity in 24h (unless saved), freeing their codes.
cronAdd('yahtzee_expire_games', '*/10 * * * *', () => {
	require(`${__hooks}/yahtzee_lib.js`).expireGames($app);
});

// "Save Game": keep a game for a week even if nobody plays it.
routerAdd('POST', '/api/yahtzee/games/{code}/save', (e) => {
	return require(`${__hooks}/yahtzee_lib.js`).saveGame(e);
});
