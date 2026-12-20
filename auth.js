#!/usr/bin/env node
// Spotify login (PKCE, no client secret needed)
//   node auth.js login          prints the login url and waits for the redirect on 127.0.0.1:8888
//   node auth.js finish "<url>" if the redirect didn't reach this machine: paste the address from the browser bar
// the password only goes to Spotify, we just keep a read-only token
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { config, SCOPES, requestToken, saveToken, writeSecret } = require("./spotify");

const PENDING = path.join(os.homedir(), ".config", "spotify-stats-login.json");
const b64 = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function finish (address) {
	const url = new URL(address);
	const pending = JSON.parse(fs.readFileSync(PENDING, "utf8"));
	if (url.searchParams.get("error")) throw new Error(`Spotify: ${url.searchParams.get("error")}`);
	if (url.searchParams.get("state") !== pending.state) throw new Error("State doesn't match, start again with `node auth.js login`.");
	const code = url.searchParams.get("code");
	if (!code) throw new Error("No `code=` in the address.");
	const c = config();
	const data = await requestToken({ grant_type: "authorization_code", code, redirect_uri: c.redirect_uri, client_id: c.client_id, code_verifier: pending.verifier });
	saveToken(data);
	fs.rmSync(PENDING, { force: true });
	console.log(`Logged in. Scopes: ${data.scope}`);
}

async function login () {
	const c = config();
	const verifier = b64(crypto.randomBytes(48));
	const state = b64(crypto.randomBytes(12));
	writeSecret(PENDING, { verifier, state, time: Date.now() });
	const url = "https://accounts.spotify.com/authorize?" + new URLSearchParams({
		response_type: "code", client_id: c.client_id, scope: SCOPES, redirect_uri: c.redirect_uri,
		state, code_challenge_method: "S256", code_challenge: b64(crypto.createHash("sha256").update(verifier).digest())
	});
	console.log("Open this link:\n" + url + "\n");
	const server = http.createServer(async (req, res) => {
		if (!req.url.startsWith("/callback")) { res.writeHead(404); return res.end(); }
		try {
			await finish(`http://127.0.0.1:8888${req.url}`);
			res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
			res.end("<h2>Logged in.</h2><p>You can close this window.</p>");
			console.log("Done.");
		} catch (e) {
			res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
			res.end(e.message);
			console.error(e.message);
		}
		server.close();
		process.exit(0);
	});
	server.listen(8888, "127.0.0.1", () => console.log("Waiting up to 10 minutes for Spotify on 127.0.0.1:8888 ..."));
	setTimeout(() => { console.log("Timed out."); process.exit(1); }, 10 * 60 * 1000);
}

(async () => {
	const [cmd, address] = process.argv.slice(2);
	if (cmd === "login") return login();
	if (cmd === "finish" && address) return finish(address);
	console.log("usage: node auth.js login | node auth.js finish \"<url>\"");
})().catch((e) => { console.error(e.message); process.exit(1); });
