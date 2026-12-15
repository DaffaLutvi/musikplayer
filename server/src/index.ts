import { networkInterfaces } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { openDatabase } from './database.js'
import { createLibraryScanner } from './library/scanner.js'

const serverDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const config = loadConfig(serverDirectory)
const database = openDatabase(config.databasePath)
const scanLibrary = createLibraryScanner(database, config.musicDirectory, config.cacheDirectory)
const app = createApp({
  database,
  musicDirectory: config.musicDirectory,
  cacheDirectory: config.cacheDirectory,
  scanLibrary,
})

app.listen(config.port, '0.0.0.0', () => {
  console.log(`API server listening on http://0.0.0.0:${config.port}`)

  const lanAddresses = Object.values(networkInterfaces())
    .flatMap((interfaces) => interfaces ?? [])
    .filter((address) => address.family === 'IPv4' && !address.internal)
    .map((address) => address.address)

  if (lanAddresses.length === 0) {
    console.log('LAN UI URL unavailable; open http://localhost:5173 instead.')
  } else {
    for (const address of lanAddresses) {
      console.log(`LAN UI: http://${address}:5173`)
    }
  }

  if (!config.musicDirectory) {
    console.warn('Initial library scan skipped: configure MUSIC_DIR in server/.env.')
    return
  }

  void scanLibrary()
    .then((counts) => console.log('Initial library scan complete:', counts))
    .catch((error: unknown) => console.error('Initial library scan failed:', error))
})
