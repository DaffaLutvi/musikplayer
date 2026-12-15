import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import dotenv from 'dotenv'

export interface ServerConfig {
  port: number
  musicDirectory: string | undefined
  cacheDirectory: string
  databasePath: string
}

export function loadConfig(serverDirectory: string): ServerConfig {
  const envPath = resolve(serverDirectory, '.env')
  if (existsSync(envPath)) {
    dotenv.config({ path: envPath })
  }

  const portValue = process.env.PORT?.trim() || '3001'
  if (!/^\d+$/.test(portValue)) {
    throw new Error('PORT harus berupa angka antara 1 dan 65535.')
  }

  const port = Number(portValue)
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT harus berupa angka antara 1 dan 65535.')
  }

  const musicDirectory = process.env.MUSIC_DIR?.trim()
  const cacheDirectory = process.env.CACHE_DIR?.trim() || 'cache'

  return {
    port,
    musicDirectory: musicDirectory ? resolve(serverDirectory, musicDirectory) : undefined,
    cacheDirectory: resolve(serverDirectory, cacheDirectory),
    databasePath: resolve(serverDirectory, 'data', 'library.sqlite3'),
  }
}
