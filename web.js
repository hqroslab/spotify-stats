// serves the page (/), the numbers (/data.json) and the state of a running collect (/progress.json)
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { build } = require("./data");

const PAGE = path.join(__dirname, "index.html");

function handle (req, res) {
	const url = req.url.split("?")[0];
	if (req.method !== "GET") {
		res.writeHead(405);
		return res.end();
	}
	if (url === "/") {
		res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
		return res.end(fs.readFileSync(PAGE));
	}
	if (url === "/progress.json") {
		// only count a run as running if the progress file is fresh and the process is still there
		let p = { running: false };
		try {
			const x = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "progress.json"), "utf8"));
			let alive = true;
			try { process.kill(x.pid, 0); } catch (e) { alive = e.code === "EPERM"; }
			if (x.running && alive && Date.now() - x.updatedAt < 5 * 60 * 1000) p = x;
		} catch {}
		res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
		return res.end(JSON.stringify(p));
	}
	if (url === "/data.json") {
		try {
			const body = Buffer.from(JSON.stringify(build()));
			// ~300 KB of text, a sixth of that gzipped, helps on mobile
			const gzip = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
			res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...(gzip ? { "Content-Encoding": "gzip" } : {}) });
			return res.end(gzip ? zlib.gzipSync(body) : body);
		} catch (e) {
			console.error("data:", e.message);
			res.writeHead(500);
			return res.end("{}");
		}
	}
	res.writeHead(404);
	res.end();
}

module.exports = { handle };
