#!/usr/bin/env node
// Builds the demo: demo/data.json (made up numbers for a few famous rock bands) plus demo/index.html (the page with the numbers built in) and a copy in docs/.
//   node demo/make.js
// The artists and song titles are real, every number is invented. Nothing here comes from Spotify.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

// small seeded random generator so the demo looks the same every time
let seed = 20261218;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + rnd() * (b - a);
const pick = (list) => list[Math.floor(rnd() * list.length)];

const BANDS = {
	"Queen": ["Bohemian Rhapsody", "Don't Stop Me Now", "We Will Rock You", "Another One Bites the Dust", "Under Pressure"],
	"Led Zeppelin": ["Stairway to Heaven", "Whole Lotta Love", "Black Dog", "Kashmir"],
	"Pink Floyd": ["Comfortably Numb", "Wish You Were Here", "Another Brick in the Wall, Pt. 2", "Time", "Money"],
	"The Rolling Stones": ["(I Can't Get No) Satisfaction", "Paint It Black", "Sympathy for the Devil", "Gimme Shelter"],
	"AC/DC": ["Back In Black", "Highway to Hell", "Thunderstruck", "You Shook Me All Night Long"],
	"Nirvana": ["Smells Like Teen Spirit", "Come As You Are", "Lithium", "Heart-Shaped Box"],
	"Metallica": ["Enter Sandman", "Nothing Else Matters", "One", "Master of Puppets"],
	"Guns N' Roses": ["Sweet Child O' Mine", "Paradise City", "Welcome To The Jungle", "November Rain"],
	"Foo Fighters": ["Everlong", "The Pretender", "Best of You", "Learn to Fly"],
	"Red Hot Chili Peppers": ["Californication", "Under the Bridge", "Can't Stop", "Scar Tissue"],
	"U2": ["With or Without You", "One", "Beautiful Day", "Sunday Bloody Sunday"],
	"The Beatles": ["Hey Jude", "Let It Be", "Come Together", "Here Comes The Sun"],
	"Aerosmith": ["Dream On", "I Don't Want to Miss a Thing", "Walk This Way"],
	"Bon Jovi": ["Livin' on a Prayer", "It's My Life", "Always"],
	"Deep Purple": ["Smoke on the Water", "Highway Star"],
	"Black Sabbath": ["Paranoid", "Iron Man", "War Pigs"],
	"Radiohead": ["Creep", "Karma Police", "No Surprises", "Paranoid Android"],
	"Green Day": ["Basket Case", "Boulevard of Broken Dreams", "American Idiot", "Good Riddance (Time of Your Life)"],
	"Linkin Park": ["In the End", "Numb", "Crawling"],
	"Oasis": ["Wonderwall", "Don't Look Back in Anger", "Champagne Supernova"],
	"Fleetwood Mac": ["Dreams", "Go Your Own Way", "The Chain"],
	"Eagles": ["Hotel California", "Take It Easy"],
	"The Doors": ["Light My Fire", "Riders on the Storm"],
	"System Of A Down": ["Chop Suey!", "Toxicity", "B.Y.O.B."]
};
// bands that took off recently: small a few weeks ago, big now (the demo shows how that looks)
const BREAKOUT = {
	"Sleep Token": ["Caramel", "The Summoning", "Chokehold", "Granite"],
	"Turnstile": ["Mystery", "Holiday", "Blackout"],
	"Bad Omens": ["Just Pretend", "Like a Villain", "The Death of Peace of Mind"],
	"Måneskin": ["Beggin'", "I Wanna Be Your Slave", "Zitti e buoni"]
};
const BOOM = [1, 1.04, 1.1, 1.7, 3.3, 6.1]; // listeners, relative to the first day (the last one is the biggest)
const BOOM_SONG = [1, 1.03, 1.08, 1.5, 2.6, 4.2];
// measured on these days (the page shows what changed between them)
const DAYS = ["2026-11-13", "2026-11-20", "2026-11-27", "2026-12-04", "2026-12-11", "2026-12-18"];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const artists = [];
const songs = [];
let n = 0;
for (const [name, titles] of [...Object.entries(BANDS), ...Object.entries(BREAKOUT)]) {
	const boom = Object.prototype.hasOwnProperty.call(BREAKOUT, name);
	const id = "demo-" + slug(name);
	const listeners = boom ? Math.round(between(7e6, 12e6)) : Math.round(between(6e6, 65e6)); // listeners on the last day
	const totalStreams = Math.round(listeners * between(18, 70));
	const hasNumbers = boom || (name !== "Deep Purple" && name !== "Eagles"); // a few without kworb data, to show the empty states
	const a = { id, name, image: null, history: [] };
	const rate = between(0.002, 0.006); // weekly growth
	const power = between(0.78, 1.12); // how steep a breakout band took off
	DAYS.forEach((day, i) => {
		const grow = boom ? Math.pow(BOOM[DAYS.length - 1] / BOOM[i], power) : 1 + (DAYS.length - 1 - i) * rate;
		a.history.push({ day, listeners: Math.round(listeners / grow), streams: hasNumbers ? Math.round(totalStreams / (boom ? grow * 1.6 : grow)) : null, daily: hasNumbers ? Math.round(totalStreams / 1100) : null });
	});
	artists.push(a);
	titles.forEach((title, k) => {
		n++;
		const share = boom ? between(0.2, 0.34) / (1 + k * 0.4) : k === 0 ? between(0.22, 0.36) : between(0.04, 0.16) / (1 + k * 0.35);
		const total = Math.round(totalStreams * share);
		const daily = Math.round(total / between(850, 1500));
		const kind = !boom && n % 23 === 0 ? "missing" : !boom && n % 11 === 0 ? "spotify" : "kworb";
		const year = 2019 + Math.floor(Math.pow(rnd(), 0.8) * 7.9);
		const month = Math.floor(rnd() * 12);
		const dayOfMonth = 1 + Math.floor(rnd() * 27);
		const hour = pick([8, 12, 13, 17, 18, 19, 20, 20, 21, 21, 22, 22, 23, 0, 1]);
		const added = new Date(Date.UTC(year, month, dayOfMonth, hour, Math.floor(rnd() * 60))).toISOString().replace(/\.\d{3}Z$/, "Z");
		const featured = title === "Under Pressure" ? [{ id: "demo-bowie", name: "David Bowie" }] : [];
		const s = { id: "demo-song-" + n, name: title, album: null, cover: null, duration: Math.round(between(150, 380)) * 1000, explicit: false, artists: [{ id, name }, ...featured], added, history: [] };
		DAYS.forEach((day, i) => {
			const back = DAYS.length - 1 - i;
			const streams = boom ? Math.max(1, Math.round(total / Math.pow(BOOM_SONG[DAYS.length - 1] / BOOM_SONG[i], power))) : Math.max(1, total - back * daily * 7);
			if (kind === "missing") s.history.push({ day, streams: null, daily: null, source: null });
			else if (kind === "spotify") s.history.push({ day, streams, daily: null, source: "spotify" });
			else s.history.push({ day, streams, daily: boom ? Math.round(total / Math.pow(BOOM_SONG[DAYS.length - 1] / BOOM_SONG[i], power) / 600) : Math.round(daily * between(0.96, 1.04)), source: null });
		});
		songs.push(s);
	});
}
// a former favourite (no longer liked) shows how those are handled
const gone = { id: "demo-gone", name: "Old Favourite", album: null, cover: null, duration: 215000, explicit: false, artists: [{ id: "demo-queen", name: "Queen" }], added: "2020-06-01T18:00:00Z", former: true, history: DAYS.slice(0, 3).map((day, i) => ({ day, streams: 41000000 + i * 90000, daily: 12800, source: null })) };
songs.push(gone);

const data = { demo: true, updated: DAYS[DAYS.length - 1] + "T20:00:00Z", days: DAYS, artists, songs };
fs.mkdirSync(__dirname, { recursive: true });
fs.writeFileSync(path.join(__dirname, "data.json"), JSON.stringify(data));

// demo/index.html is the page with the numbers built in, so it opens with a double click (no server needed).
// docs/ is the same again, only because GitHub Pages can serve just / or /docs
const inline = `<script>window.DEMO_DATA = ${JSON.stringify(data).replace(/</g, "\\u003c")};</script>\n`;
const page = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
if (!page.includes("</head>")) throw new Error("no </head> in index.html");
fs.writeFileSync(path.join(__dirname, "index.html"), page.replace("</head>", () => inline + "</head>"));
fs.copyFileSync(path.join(ROOT, "icon.svg"), path.join(__dirname, "icon.svg"));
const docs = path.join(ROOT, "docs");
fs.mkdirSync(docs, { recursive: true });
for (const f of ["index.html", "icon.svg", "data.json"]) fs.copyFileSync(path.join(__dirname, f), path.join(docs, f));
console.log(`demo: ${artists.length} artists, ${songs.length} songs, ${DAYS.length} days -> demo/ and docs/`);
