import { networkInterfaces } from 'node:os'
import express from 'express'

const app = express()
const port = Number(process.env.PORT) || 3001

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' })
})

app.listen(port, '0.0.0.0', () => {
  console.log(`API server listening on http://0.0.0.0:${port}`)

  const lanAddresses = Object.values(networkInterfaces())
    .flatMap((interfaces) => interfaces ?? [])
    .filter((address) => address.family === 'IPv4' && !address.internal)
    .map((address) => address.address)

  if (lanAddresses.length === 0) {
    console.log('LAN UI URL unavailable; open http://localhost:5173 instead.')
    return
  }

  for (const address of lanAddresses) {
    console.log(`LAN UI: http://${address}:5173`)
  }
})
