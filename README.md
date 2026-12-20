# spotify-stats

Small tool that keeps track of my own Spotify library over time. It collects the artists I follow and my liked songs, stores the numbers once a week and shows them in a local dashboard.

What you get: monthly listeners per artist, streams per song (and per day), sorting everywhere (smallest artists, least played songs, ...), since when you follow or like something, a page for every artist and song, and a history view that plots up to four artists or songs against each other, either absolute or as growth in %.

No dependencies, just Node 18+. Two parts also want a `chromium` binary (see below).

## Windows

Double click `start-run.bat`. It checks that Node is installed, does the login on the first start, opens the dashboard and asks which run you want (full, safe without scraping, only the gaps). While a run is going, the window shows a progress bar with the percent and a rough time left, and the dashboard shows the same in a bar at the top. The config goes to `%USERPROFILE%\.config\spotify-stats.json`. For the two chromium parts it uses Chrome or Edge, or whatever `CHROMIUM` points to; if none is found it skips them.

## Demo

`node server.js --demo` (or `npm run demo`) shows the dashboard with example data: a few famous rock bands and their songs, with made up numbers. The artists and songs are real, none of the numbers are. `demo/index.html` has the example numbers built in, so you can just double click it, no server needed. `docs/` is a copy of it for GitHub Pages (Settings, Pages, deploy from branch, folder `/docs`), because Pages can only serve `/` or `/docs`. `node demo/make.js` rebuilds everything after you change something in `index.html`.

## Where the numbers come from

- artists, liked songs, names, covers: the official Spotify Web API, read only. Popularity and follower counts are gone from there since early 2026.
- monthly listeners: only shown on the public artist page, so I read it with headless chromium (no login, slow on purpose).
- streams per song: [kworb.net](https://kworb.net), matched by track id. That covers roughly half of my songs.
- the rest of the songs: the public track page, again with chromium, about 30 s per song, total only.

The two chromium parts are a gray area with Spotify's terms. If you don't want that, run `node collect.js --no-listeners`, then only the API and kworb are used.

## Setup

1. Create an app on https://developer.spotify.com/dashboard and add `http://127.0.0.1:8888/callback` as redirect uri.
2. Copy `config.example.json` to `~/.config/spotify-stats.json` and put your client id in it.
3. Log in once:
   ```
   node auth.js login
   ```
   Open the link it prints. If the browser runs on another machine, copy the address you end up on and run `node auth.js finish "<address>"`. The token is saved to `~/.config/spotify-stats-token.json`.
4. Collect (the first run takes a while):
   ```
   node collect.js
   ```
   Options: `--test` (3 artists, 40 songs, writes to /tmp), `--no-listeners`, `--no-streams`, `--gaps` (only fills missing song numbers of the last run).
5. Start the dashboard:
   ```
   node server.js
   ```
   and open http://127.0.0.1:8765

Numbers are stored per day in `data/`. Running twice on the same day just replaces that day. While a run is going, the page shows a progress bar in the header with the phase and a rough time left, and loads the new numbers by itself when the run is done. In a terminal you get the same as a bar in the console.

The dashboard has no login and shows your whole library, so keep it on localhost or put your own auth in front of it. `PORT` and `HOST` can be set as environment variables.

## Running it weekly

There is a systemd service and timer in `systemd/`. Copy both to `~/.config/systemd/user/`, fix the paths and run

```
systemctl --user daemon-reload
systemctl --user enable --now spotify-stats.timer
```

If the machine was off at the time, the run happens at the next start. A failed run is retried after 30 minutes.

## License

MIT