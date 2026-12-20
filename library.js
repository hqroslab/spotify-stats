// names, images and song -> artist mapping for the dashboard, written to data/library.json
// collect.js calls this at the end, or run it alone: node library.js
const fs = require("fs");
const path = require("path");
const { api } = require("./spotify");

const FILE = path.join(__dirname, "data", "library.json");

// smallest image that is at least 150px wide (otherwise the smallest one we have)
function pickImage (list) {
	list = list || [];
	const big = list.filter((i) => (i.width || 0) >= 150).sort((a, b) => a.width - b.width);
	return (big[0] || list[list.length - 1] || {}).url || null;
}

async function fetchAll (url, key) {
	const items = [];
	while (url) {
		const page = await api(url);
		const part = key ? page[key] : page;
		items.push(...part.items);
		url = part.next;
	}
	return items;
}

async function update () {
	const artists = (await fetchAll("/me/following?type=artist&limit=50", "artists")).map((a) => ({ id: a.id, name: a.name, image: pickImage(a.images) }));
	const songs = (await fetchAll("/me/tracks?limit=50")).filter((e) => e.track && e.track.id && !e.track.is_local).map((e) => ({
		id: e.track.id,
		name: e.track.name,
		album: e.track.album && e.track.album.name,
		cover: pickImage(e.track.album && e.track.album.images),
		duration: e.track.duration_ms || null,
		explicit: Boolean(e.track.explicit),
		artists: e.track.artists.map((a) => ({ id: a.id, name: a.name })),
		added: e.added_at
	}));
	fs.mkdirSync(path.dirname(FILE), { recursive: true });
	fs.writeFileSync(`${FILE}.tmp`, JSON.stringify({ updated: new Date().toISOString(), artists, songs }));
	fs.renameSync(`${FILE}.tmp`, FILE);
	return { artists: artists.length, songs: songs.length };
}

module.exports = { update, FILE };
if (require.main === module) update().then((r) => console.log(`Library: ${r.artists} artists, ${r.songs} songs`)).catch((e) => { console.error(e.message); process.exit(1); });
