# Local Music Player

## Stage 0: Project setup

### Run the app

Install dependencies from the repository root and start both development
servers:

```powershell
npm install
npm run dev
```

The client runs at `http://localhost:5173` and the API runs on port `3001`.
The server prints LAN URLs for opening the client on a phone connected to the
same Wi-Fi network.

### Stage 0 test

Open `http://localhost:5173` and confirm the page reports that the server is
active. The client makes this request through the Vite proxy:

```powershell
Invoke-RestMethod http://localhost:5173/api/health
```

The response should be `{ "status": "ok" }`.

## Stage 1: Library API

Copy `server/.env.example` to `server/.env`, then set `MUSIC_DIR` to the
absolute path of your music folder. `CACHE_DIR` can be left blank to use
`server/cache`. The server scans the folder on startup.

### Test

Start the app with `npm run dev`, then request a scan:

```powershell
Invoke-RestMethod -Method Post http://localhost:3001/api/library/scan
```

The response contains `added`, `updated`, and `removed` counts. Search or
paginate the library with:

```powershell
Invoke-RestMethod "http://localhost:3001/api/tracks?query=ambient&limit=20&offset=0"
```

Open `http://localhost:3001/api/tracks/<id>/stream` in a browser, replacing
`<id>` with a track ID from the search response. Browsers request byte ranges
automatically when seeking. Run the backend tests with `npm test`, or build
both workspaces with `npm run build`.

Press `Ctrl+C` in the terminal running `npm run dev` to stop the servers.

## Stage 2: Frontend and player

The interface uses a graphite, warm-ivory, and copper palette. Copper marks
playback and focus states; album-art placeholders use related gradients so
tracks without embedded covers remain identifiable without adding stock art.
The layout keeps the library in view on desktop and moves navigation and the
compact player within reach on phones. Interaction motion is deliberately
limited to brief hover and press feedback. System sans-serif type keeps dense
track metadata readable without loading a remote font, while rounded panels
and square song rows distinguish the app shell from the library's data surface.
Compact row spacing fits more tracks on screen while separators keep each row
easy to scan.

### Test

Set `MUSIC_DIR` in `server/.env`, then run `npm run dev` from the repository
root. Open the printed LAN URL on a phone or `http://localhost:5173` on this
computer. Double-click a song on desktop or tap it on a phone to start
playback. Check the seek control, volume slider, mute button, and mobile
full-screen player. Scroll through the library to load more tracks.

`Cari` and `Koleksi Saya` remain placeholders for later stages. Run
`npm run build` and `npm test` from the repository root to verify the app.
Press `Ctrl+C` in the terminal running `npm run dev` to stop both servers.

## Stage 4: Playlists, likes, and search

Playlists and liked songs are stored in the local SQLite database. Create,
rename, or delete playlists from the sidebar or collection page. Use the
three-dot menu on a track to add it to a playlist, and use the heart button in
track rows or the player to like or unlike it. Search checks track title,
artist, and album on the server. Playlist order is saved as tracks are moved.

### Test

Run `npm run dev`, then create a playlist and add several tracks using a track's
action menu. Open the playlist, reorder tracks by dragging them or using the
move actions, then refresh and verify that the playlist and order remain.
Rename the playlist, delete it, and confirm the delete prompt. Like and unlike
tracks from both a track row and the player, then check **Lagu yang Disukai**
and refresh. Search for a title, artist, and album, then try a query with no
matches.

Run `npm test` for backend and client tests, `npm run build` for both
workspaces, and `npm run lint --workspace client` for the client lint check.
Press `Ctrl+C` in the terminal running `npm run dev` to stop both servers.

## Stage 3: Queue and playback modes

The queue follows the active playback context. From the library, the selected
song starts immediately while the complete library queue loads in the
background. Use the queue button to add songs, play a song next, remove or
reorder upcoming songs, or clear the upcoming list. The queue is virtualized,
so large libraries do not create thousands of queue rows in the page at once.
Shuffle, repeat-all, and repeat-one are available beside the playback controls.
Queue, current song and position, volume, shuffle, and repeat mode are saved in
this browser. A refresh restores them without starting playback.

### Test

With `MUSIC_DIR` configured, run `npm run dev` and open the app. Play a song,
open **Antrean**, then add a song from the library. Use the queue item's action
menu to move, play next, or remove it; drag a row to reorder it. Use **Kosongkan
antrean** to remove upcoming songs while keeping the current song.

Try shuffle and each repeat mode, then use previous and next. Previous restarts
the current song after it has played for more than three seconds. To verify
persistence, change the volume and seek position, set shuffle/repeat, refresh,
and confirm the same song, position, volume, modes, and queue return while the
player remains paused. `npm test` runs backend and queue unit tests; `npm run
build` checks both workspaces. Press `Ctrl+C` in the terminal running `npm run
dev` to stop both servers.
