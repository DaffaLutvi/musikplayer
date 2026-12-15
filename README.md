# Local Music Player

## Stage 0: Project setup

### Run

Install dependencies from the repository root and start both development
servers:

```powershell
npm install
npm run dev
```

The client runs at `http://localhost:5173` and the API runs on port `3001`.
The server prints LAN URLs for opening the client on a phone connected to the
same Wi-Fi network. `server/.env.example` documents the settings for upcoming
stages; the Stage 0 health endpoint does not require a music folder.

### Test

Open `http://localhost:5173` and confirm the page reports that the server is
active. The client makes this request through the Vite proxy:

```powershell
Invoke-RestMethod http://localhost:5173/api/health
```

The response should be `{ "status": "ok" }`. On a phone, open one of the LAN
URLs printed by the server and confirm the same status appears.

Press `Ctrl+C` in the terminal running `npm run dev` to stop both servers.
