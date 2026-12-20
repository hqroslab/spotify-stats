#!/usr/bin/env node
// Collects the numbers for the dashboard and writes them to ./data
//   followed artists + liked songs: Spotify Web API (read only, token from auth.js)
//   monthly listeners: public artist page in headless chromium, no login, slow on purpose
//   streams: kworb.net, one page per artist
//   gaps (songs kworb doesn't have): play count from the public track page
// options: --gaps (only fill the missing song counts of the last run)  --test (3 artists, 40 songs, writes to /tmp)
//          --no-listeners (API + kworb only)  --no-streams
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { api, sleep } = require("./spotify");

const ARGS = new Set(process.argv.slice(2));
const TEST = ARGS.has("--test");
// test runs never touch the real data
const DATA = TEST ? path.join(os.tmpdir(), "spotify-stats-test") : path.join(__dirname, "data");
const UA = "Mozilla/5.0 (X11; Linux x86_64) spotify-stats (personal use, once a week)";
// console progress bar (only when this runs in a terminal), log lines clear it first
const TTY = process.stdout.isTTY;
let barShown = false;
function clearBar () {
	if (!TTY || !barShown) return;
	process.stdout.write("\r" + " ".repeat(Math.max(0, (process.stdout.columns || 80) - 1)) + "\r");
	barShown = false;
}
const log = (...t) => { clearBar(); console.log(new Date().toLocaleTimeString("en-GB"), ...t); };

// which browser to use for the two scraping parts: CHROMIUM=path, Chrome or Edge on Windows, otherwise "chromium"
function findBrowser () {
	if (process.env.CHROMIUM) return process.env.CHROMIUM;
	if (process.platform === "win32") {
		const dirs = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);
		const rel = ["Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe", "Chromium\\Application\\chrome.exe"];
		for (const d of dirs) for (const r of rel) if (fs.existsSync(path.join(d, r))) return path.join(d, r);
		return null;
	}
	return "chromium";
}
const BROWSER = findBrowser();
const num = (text) => (text == null ? null : Number(String(text).replace(/[^\d]/g, "")) || null);
const wait = (min, max) => sleep(min + Math.random() * (max - min));
const fmt = (n) => new Intl.NumberFormat("en-US").format(n);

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

function dump (url, profile, budget = 20000) {
	return new Promise((resolve) => {
		execFile(BROWSER, ["--headless=new", "--no-sandbox", "--disable-gpu", `--user-data-dir=${profile}`, "--lang=en-US", `--virtual-time-budget=${budget}`, "--dump-dom", url],
			{ timeout: 90000, maxBuffer: 30 * 1024 * 1024 }, (err, out) => resolve(err ? null : String(out)));
	});
}

// ---------- monthly listeners ----------
async function monthlyListeners (artists, profile) {
	const result = {};
	for (const [i, a] of artists.entries()) {
		let html = await dump(`https://open.spotify.com/artist/${a.id}`, profile);
		if (!html || !/monthly listeners/.test(html)) {
			await sleep(10000);
			html = await dump(`https://open.spotify.com/artist/${a.id}`, profile);
		}
		const exact = html && /([\d.,]+) monthly listeners<\/div>/.exec(html);
		const rounded = html && /Artist · ([\d.,]+[KM]?) monthly listeners/.exec(html);
		result[a.id] = exact ? num(exact[1]) : null;
		log(`Listeners ${i + 1}/${artists.length} ${a.name}: ${result[a.id] ?? (rounded ? `only rounded (${rounded[1]})` : "not found")}`);
		progressTick("listeners", i + 1);
		await wait(6000, 11000);
	}
	return result;
}

// ---------- gaps: play count from the public track page ----------
// the header line looks like: title • artist • year • length • plays (plays with commas)
function playsFromPage (html) {
	if (!html) return null;
	const body = html.slice(Math.max(0, html.indexOf("<body")));
	const parts = body.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "|").split("|").map((x) => x.trim()).filter(Boolean);
	for (let i = 0; i < parts.length - 2; i++) if (/^\d+:\d{2}$/.test(parts[i]) && parts[i + 1] === "•" && /^[\d,]+$/.test(parts[i + 2])) return num(parts[i + 2]);
	return null;
}
async function trackPlays (id, profile) {
	let n = playsFromPage(await dump(`https://open.spotify.com/track/${id}`, profile, 8000));
	if (n == null) { await sleep(8000); n = playsFromPage(await dump(`https://open.spotify.com/track/${id}`, profile, 12000)); }
	return n;
}
// fills the rows in place, calls flush() every 10 songs
async function fillGaps (rows, flush) {
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), "spotify-profile-"));
	let ok = 0;
	try {
		for (const [i, row] of rows.entries()) {
			const n = await trackPlays(row.id, profile);
			if (n != null) { row.streams = n; row.source = "spotify"; ok++; }
			log(`Gap ${i + 1}/${rows.length} ${row.name}: ${n == null ? "no number" : fmt(n)}`);
			progressTick("gaps", i + 1);
			if (flush && (i + 1) % 10 === 0) flush();
			await wait(3000, 7000);
		}
	} finally {
		fs.rmSync(profile, { recursive: true, force: true });
	}
	if (flush) flush();
	return ok;
}

// ---------- streams from kworb.net ----------
const kworbCache = new Map();
async function kworb (artistId) {
	if (kworbCache.has(artistId)) return kworbCache.get(artistId);
	let result = null;
	try {
		const res = await fetch(`https://kworb.net/spotify/artist/${artistId}_songs.html`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
		if (res.ok) {
			const html = await res.text();
			const songs = {};
			for (const m of html.matchAll(/<tr><td class="text"><div><a href="https:\/\/open\.spotify\.com\/track\/(\w+)"[^>]*>(.*?)<\/a><\/div><\/td><td>([\d,]+)<\/td><td>([\d,-]*)<\/td><\/tr>/g)) {
				songs[m[1]] = { streams: num(m[3]), daily: num(m[4]) };
			}
			const total = /<td class="text">Streams<\/td><td>([\d,]+)<\/td>/.exec(html);
			const daily = /<td class="text">Daily<\/td><td>([\d,]+)<\/td>/.exec(html);
			result = { songs, total: num(total && total[1]), daily: num(daily && daily[1]) };
		}
	} catch (e) {
		log(`kworb ${artistId}: ${e.message}`);
	}
	kworbCache.set(artistId, result);
	await wait(1500, 2500);
	return result;
}

// ---------- storing: one row per item and day. Running twice on the same day replaces that day's rows,
// a run without listeners keeps the listener numbers that were already measured that day.
function save (file, day, rows, keep = []) {
	const p = path.join(DATA, file);
	let old = [];
	try {
		old = fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
	} catch {}
	const today = new Map(old.filter((r) => r.day === day).map((r) => [r.id, r]));
	for (const r of rows) for (const f of keep) if (r[f] == null && today.get(r.id) && today.get(r.id)[f] != null) r[f] = today.get(r.id)[f];
	const rest = old.filter((r) => r.day !== day);
	fs.writeFileSync(`${p}.tmp`, [...rest, ...rows].map((r) => JSON.stringify(r)).join("\n") + "\n");
	fs.renameSync(`${p}.tmp`, p);
}

// never two runs at once
function lock () {
	const file = path.join(DATA, ".lock");
	try {
		const pid = Number(fs.readFileSync(file, "utf8"));
		if (pid && pid !== process.pid) { try { process.kill(pid, 0); console.log(`Already running (pid ${pid}), exiting.`); process.exit(0); } catch {} }
	} catch {}
	fs.writeFileSync(file, String(process.pid));
	process.on("exit", () => { try { fs.rmSync(file, { force: true }); } catch {} });
}

// ---------- progress (data/progress.json, the dashboard reads it while a run is going) ----------
const PROGRESS = path.join(DATA, "progress.json");
const prog = { phases: [], started: 0, last: 0 };
// phases: [{ key, label, n, w }], w = rough seconds per item, only used for the first estimate
function progressStart (phases) {
	prog.phases = phases.map((x) => ({ ...x, done: 0 }));
	prog.started = Date.now();
	progressWrite(true);
}
function progressTick (key, done, n) {
	const x = prog.phases.find((f) => f.key === key);
	if (!x) return;
	x.done = done;
	if (n != null) x.n = n;
	progressWrite(false);
}
function progressWrite (force) {
	const now = Date.now();
	if (!prog.phases.length || (!force && now - prog.last < 2000)) return;
	prog.last = now;
	const total = prog.phases.reduce((a, x) => a + x.n * x.w, 0) || 1;
	const done = prog.phases.reduce((a, x) => a + Math.min(x.done, x.n) * x.w, 0);
	const pct = Math.min(1, done / total);
	const elapsed = (now - prog.started) / 1000;
	// weights for the first minutes, measured speed once there is enough to go on
	const left = pct > 0.08 ? (elapsed * (1 - pct)) / pct : total - done;
	const cur = prog.phases.find((x) => x.done < x.n) || prog.phases[prog.phases.length - 1];
	if (TTY) {
		const w = 24, filled = Math.round(pct * w);
		const eta = left >= 5400 ? `about ${(left / 3600).toFixed(1)} h left` : left >= 90 ? `about ${Math.round(left / 60)} min left` : "almost done";
		const text = `[${"#".repeat(filled)}${"-".repeat(w - filled)}] ${Math.round(pct * 100)}%  ${cur.label}${cur.n ? ` ${cur.done}/${cur.n}` : ""}  ${eta}`;
		const cols = (process.stdout.columns || 100) - 1;
		process.stdout.write("\r" + text.slice(0, cols).padEnd(cols));
		barShown = true;
		process.title = `spotify-stats ${Math.round(pct * 100)}%`;
	}
	try {
		fs.writeFileSync(`${PROGRESS}.tmp`, JSON.stringify({ running: true, pid: process.pid, phase: cur.key, label: cur.label, done: cur.done, n: cur.n, pct, etaSec: Math.round(left), startedAt: prog.started, updatedAt: now }));
		fs.renameSync(`${PROGRESS}.tmp`, PROGRESS);
	} catch {}
}
function progressEnd () {
	clearBar();
	try { fs.rmSync(PROGRESS, { force: true }); fs.rmSync(`${PROGRESS}.tmp`, { force: true }); } catch {}
}

async function gapsOnly (today) {
	const p = path.join(DATA, "songs.jsonl");
	const rows = fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
	const latest = rows.map((r) => r.day).sort().pop();
	const open = rows.filter((r) => r.day === latest && r.streams == null);
	log(`Gap run for ${latest}: ${open.length} songs without a number (today is ${today})`);
	progressStart([{ key: "gaps", label: "missing song numbers", n: open.length, w: 35 }]);
	const flush = () => { fs.writeFileSync(`${p}.tmp`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n"); fs.renameSync(`${p}.tmp`, p); };
	const ok = await fillGaps(open, flush);
	log(`Done: filled ${ok} of ${open.length}`);
}

(async () => {
	fs.mkdirSync(DATA, { recursive: true });
	lock();
	process.on("exit", progressEnd);
	const now = new Date();
	const p2 = (n) => String(n).padStart(2, "0");
	const day = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;
	if (!BROWSER && !ARGS.has("--no-listeners") && !ARGS.has("--gaps")) {
		console.log("No Chrome or Edge found (set CHROMIUM=path to one), so the scraping parts are skipped: same as --no-listeners.");
		ARGS.add("--no-listeners");
	}
	if (!BROWSER && ARGS.has("--gaps")) { console.log("--gaps needs Chrome or Edge (set CHROMIUM=path)."); process.exit(1); }
	log(`Start (${day})${TEST ? " [test]" : ""}${ARGS.has("--no-listeners") ? " [no listeners]" : ""}`);

	if (ARGS.has("--gaps")) return gapsOnly(day);
	let artists = (await fetchAll("/me/following?type=artist&limit=50", "artists")).map((a) => ({ id: a.id, name: a.name }));
	let liked = (await fetchAll("/me/tracks?limit=50")).map((e) => ({
		id: e.track.id, name: e.track.name, album: e.track.album && e.track.album.name,
		artists: e.track.artists.map((a) => ({ id: a.id, name: a.name })), added: e.added_at, local: Boolean(e.track.is_local)
	})).filter((s) => s.id && !s.local);
	log(`${artists.length} followed artists, ${liked.length} liked songs`);
	if (TEST) { artists = artists.slice(0, 3); liked = liked.slice(0, 40); }

	const withStreams = !ARGS.has("--no-streams");
	const fullRun = withStreams && !ARGS.has("--no-listeners") && !TEST;
	// guess for the gap phase: the songs kworb didn't know last time
	let gapGuess = 0;
	if (fullRun) {
		try {
			const old = fs.readFileSync(path.join(DATA, "songs.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
			const latest = old.map((r) => r.day).sort().pop();
			gapGuess = old.filter((r) => r.day === latest && (r.source === "spotify" || r.streams == null)).length;
		} catch {}
	}
	progressStart([
		!ARGS.has("--no-listeners") && { key: "listeners", label: "monthly listeners", n: artists.length, w: 15 },
		withStreams && { key: "kworb-artists", label: "streams", n: artists.length, w: 3 },
		withStreams && { key: "kworb-songs", label: "streams", n: liked.length, w: 0.4 },
		fullRun && { key: "gaps", label: "missing song numbers", n: gapGuess, w: 35 }
	].filter(Boolean));

	let listeners = {};
	if (!ARGS.has("--no-listeners")) {
		const profile = fs.mkdtempSync(path.join(os.tmpdir(), "spotify-profile-"));
		try {
			listeners = await monthlyListeners(artists, profile);
		} finally {
			fs.rmSync(profile, { recursive: true, force: true });
		}
	}

	const artistRows = [];
	for (const [ai, a] of artists.entries()) {
		const k = withStreams ? await kworb(a.id) : null;
		progressTick("kworb-artists", ai + 1);
		artistRows.push({ day, id: a.id, name: a.name, listeners: listeners[a.id] ?? null, streams: k ? k.total : null, daily: k ? k.daily : null });
	}
	const songRows = [];
	let found = 0;
	for (const [idx, s] of liked.entries()) {
		const k = withStreams ? await kworb(s.artists[0].id) : null;
		const hit = k && k.songs[s.id];
		if (hit) found++;
		progressTick("kworb-songs", idx + 1);
		// progress line, easy to grep from a log
		if (withStreams && ((idx + 1) % 25 === 0 || idx + 1 === liked.length)) log(`Streams ${found}/${liked.length}`);
		songRows.push({ day, id: s.id, name: s.name, artists: s.artists.map((a) => a.name).join(", "), added: s.added, streams: hit ? hit.streams : null, daily: hit ? hit.daily : null });
	}
	log(`kworb had numbers for ${found} of ${liked.length} songs`);
	// full runs also fill the gaps from the track pages
	if (withStreams && !ARGS.has("--no-listeners") && !TEST) {
		const open = songRows.filter((r) => r.streams == null);
		log(`${open.length} songs without a number, getting them from the track pages (slow)`);
		progressTick("gaps", 0, open.length);
		found += await fillGaps(open);
		log(`Now ${found} of ${liked.length} songs have a number`);
	}

	save("artists.jsonl", day, artistRows, ["listeners"]);
	save("songs.jsonl", day, songRows);
	fs.writeFileSync(path.join(DATA, "last-run.json"), JSON.stringify({ day, type: ARGS.has("--no-listeners") ? "streams" : "full", time: now.toISOString(), artists: artistRows.length, withListeners: artistRows.filter((r) => r.listeners).length, songs: songRows.length, songsWithStreams: found, test: TEST }, null, 2));
	try {
		const lib = await require("./library").update();
		log(`Library updated (${lib.artists} artists, ${lib.songs} songs)`);
	} catch (e) {
		log(`Library: ${e.message}`);
	}
	log(`Done: ${artistRows.length} artists (${artistRows.filter((r) => r.listeners).length} with listeners), ${songRows.length} songs (${found} with streams)`);
})().catch((e) => { console.error("Error:", e.message); process.exit(1); });
