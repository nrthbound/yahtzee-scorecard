/// <reference path="../pb_data/types.d.ts" />

const ACTIVITY_WINDOW_MS = 24 * 60 * 60 * 1000; // expire after 24h without score changes
const SAVE_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // "Save Game" holds a game for a week

// PocketBase stores datetimes as "2006-01-02 15:04:05.000Z", which sorts as text.
function pbDate(ms) {
	return new Date(ms).toISOString().replace('T', ' ');
}

function expireGames(app) {
	const now = Date.now();
	const cutoff = pbDate(now - ACTIVITY_WINDOW_MS);

	const rows = arrayOf(new DynamicModel({ id: '' }));
	app
		.db()
		.newQuery(
			`SELECT g.id FROM yahtzee_games g
       WHERE g.created < {:cutoff}
         AND (g.saved_until IS NULL OR g.saved_until = '' OR g.saved_until < {:now})
         AND NOT EXISTS (
           SELECT 1 FROM yahtzee_game_scores s WHERE s.game = g.id AND s.updated >= {:cutoff}
         )`
		)
		.bind({ cutoff: cutoff, now: pbDate(now) })
		.all(rows);

	let deleted = 0;
	for (const row of rows) {
		try {
			// Cascades to yahtzee_game_players and yahtzee_game_scores
			app.delete(app.findRecordById('yahtzee_games', row.id));
			deleted++;
		} catch (err) {
			app.logger().error('Failed to expire yahtzee game', 'id', row.id, 'error', String(err));
		}
	}

	if (deleted > 0) {
		app.logger().info('Expired yahtzee games', 'count', deleted);
	}
	return deleted;
}

function saveGame(e) {
	const code = e.request.pathValue('code');

	let game;
	try {
		game = e.app.findFirstRecordByFilter('yahtzee_games', 'code = {:code}', { code: code });
	} catch (err) {
		throw new NotFoundError('Game not found.');
	}

	game.set('saved_until', pbDate(Date.now() + SAVE_DURATION_MS));
	e.app.save(game);

	return e.json(200, { code: code, saved_until: game.getString('saved_until') });
}

module.exports = { expireGames, saveGame };
