// Loads the race named in the address (index.html?race=race-24h.js), or race.js.
document.write('<script src="' + ((new URLSearchParams(location.search).get('race') || '').match(/^[\w-]+\.js$/)?.[0] ?? 'race.js') + '"><\/script>');
