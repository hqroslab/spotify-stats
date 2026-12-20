// shared bits: client id + token handling and the API calls
// read only scopes, token and client id live in ~/.config (mode 600)
const fs = require("fs");
const os = require("os");
const path = require("path");

const CONF = path.join(os.homedir(), ".config", "spotify-stats.json");
const TOKEN = path.join(os.homedir(), ".config", "spotify-stats-token.json");
const SCOPES = "user-follow-read user-library-read";

const config = () => JSON.parse(fs.readFileSync(CONF, "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function writeSecret (file, data) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
	fs.renameSync(`${file}.tmp`, file);
	fs.chmodSync(file, 0o600);
}

async function requestToken (body) {
	const res = await fetch("https://accounts.spotify.com/api/token", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams(body),
		signal: AbortSignal.timeout(15000)
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(`Token: ${res.status} ${data.error_description || data.error || ""}`.trim());
	return data;
}

function saveToken (data, old = {}) {
	writeSecret(TOKEN, {
		access_token: data.access_token,
		refresh_token: data.refresh_token || old.refresh_token,
		expires: Date.now() + (data.expires_in || 3600) * 1000 - 60000,
		scope: data.scope || old.scope || SCOPES
	});
}

// valid access token, refreshed when needed
async function accessToken () {
	let t;
	try {
		t = JSON.parse(fs.readFileSync(TOKEN, "utf8"));
	} catch {
		throw new Error("Not logged in yet, run `node auth.js login` first.");
	}
	if (Date.now() < t.expires) return t.access_token;
	const fresh = await requestToken({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: config().client_id });
	saveToken(fresh, t);
	return fresh.access_token;
}

// GET on the API, waits as long as Spotify asks on a 429
async function api (url) {
	for (let attempt = 0; attempt < 4; attempt++) {
		const res = await fetch(url.startsWith("http") ? url : `https://api.spotify.com/v1${url}`, {
			headers: { Authorization: `Bearer ${await accessToken()}` },
			signal: AbortSignal.timeout(20000)
		});
		if (res.status === 429) {
			await sleep((Number(res.headers.get("retry-after")) || 5) * 1000 + 500);
			continue;
		}
		if (!res.ok) throw new Error(`API ${res.status} ${url.split("?")[0]}: ${(await res.text()).slice(0, 200)}`);
		return res.json();
	}
	throw new Error(`API: too many 429s for ${url.split("?")[0]}`);
}

module.exports = { CONF, TOKEN, SCOPES, config, sleep, api, accessToken, requestToken, saveToken, writeSecret };
