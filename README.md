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
