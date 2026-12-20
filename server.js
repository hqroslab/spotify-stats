#!/usr/bin/env node
// starts the dashboard:  node server.js   (PORT, default 8765, and HOST, default 127.0.0.1)
// with --demo it shows the example data from demo/data.json
// there is no login, so don't put it on 0.0.0.0 unless you know who can reach it
const fs = require("fs");
const http = require("http");
const path = require("path");
const { handle } = require("./web");

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8765);
// node server.js --demo: show the example data (made up numbers) instead of your own
const DEMO = process.argv.includes("--demo");

http.createServer((req, res) => {
	const url = req.url.split("?")[0];
	if (DEMO && url === "/data.json") {
		res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
		return res.end(fs.readFileSync(path.join(__dirname, "demo", "data.json")));
	}
	if (DEMO && url === "/progress.json") {
		res.writeHead(200, { "Content-Type": "application/json" });
		return res.end('{"running":false}');
	}
	if (url === "/icon.svg") {
		res.writeHead(200, { "Content-Type": "image/svg+xml" });
		return res.end(fs.readFileSync(path.join(__dirname, "icon.svg")));
	}
	handle(req, res);
}).listen(PORT, HOST, () => console.log(`http://${HOST}:${PORT}`));
