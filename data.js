// builds what the page needs from data/*.jsonl and data/library.json
const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "data");

function rows (file) {
	try {
		return fs.readFileSync(path.join(DATA, file), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
	} catch {
		return [];
	}
}

function build () {
	let lib = { artists: [], songs: [], updated: null };
	try {
		lib = JSON.parse(fs.readFileSync(path.join(DATA, "library.json"), "utf8"));
	} catch {}
	const artistRows = rows("artists.jsonl");
	const songRows = rows("songs.jsonl");
	const days = [...new Set([...artistRows, ...songRows].map((r) => r.day))].sort();
	const history = (list, id, fields) => list.filter((r) => r.id === id).sort((a, b) => a.day.localeCompare(b.day)).map((r) => Object.fromEntries([["day", r.day], ...fields.map((f) => [f, r[f] ?? null])]));
	const knownArtists = new Set(lib.artists.map((a) => a.id));
	const knownSongs = new Set(lib.songs.map((s) => s.id));
	const artists = lib.artists.map((a) => ({ ...a, history: history(artistRows, a.id, ["listeners", "streams", "daily"]) }));
	// no longer followed / liked, but we still have numbers
	for (const r of artistRows) {
		if (knownArtists.has(r.id)) continue;
		knownArtists.add(r.id);
		artists.push({ id: r.id, name: r.name, image: null, former: true, history: history(artistRows, r.id, ["listeners", "streams", "daily"]) });
	}
	const songs = lib.songs.map((s) => ({ ...s, history: history(songRows, s.id, ["streams", "daily", "source"]) }));
	for (const r of songRows) {
		if (knownSongs.has(r.id)) continue;
		knownSongs.add(r.id);
		songs.push({ id: r.id, name: r.name, album: null, cover: null, artists: [{ id: null, name: r.artists }], added: r.added, former: true, history: history(songRows, r.id, ["streams", "daily"]) });
	}
	return { updated: lib.updated, days, artists, songs };
}

module.exports = { build };
