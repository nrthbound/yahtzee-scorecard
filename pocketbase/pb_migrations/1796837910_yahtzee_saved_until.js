/// <reference path="../pb_data/types.d.ts" />

// Adds yahtzee_games.saved_until (set by the "Save Game" endpoint in
// pb_hooks/yahtzee.pb.js) and stops clients from setting it themselves.
migrate(
	(app) => {
		const games = app.findCollectionByNameOrId('yahtzee_games');
		games.fields.add(new DateField({ name: 'saved_until' }));
		games.createRule = '@request.body.saved_until:isset = false';
		app.save(games);
	},
	(app) => {
		const games = app.findCollectionByNameOrId('yahtzee_games');
		games.fields.removeByName('saved_until');
		games.createRule = '';
		app.save(games);
	}
);
