import fs from 'node:fs/promises'
import https from 'node:https'
import path from 'node:path'
import os from 'node:os'

export type LockfileData = { port: string; password: string }

export async function readRiotLockfile(): Promise<LockfileData | null> {
  const lf = path.join(
    os.homedir(),
    'AppData',
    'Local',
    'Riot Games',
    'Riot Client',
    'Config',
    'lockfile',
  )
  try {
    const raw = (await fs.readFile(lf, 'utf8')).trim()
    const parts = raw.split(':')
    if (parts.length < 4) return null
    return { port: parts[2], password: parts[3] }
  } catch {
    return null
  }
}

export function basicAuthHeader(password: string): string {
  return `Basic ${Buffer.from(`riot:${password}`, 'utf8').toString('base64')}`
}

export function httpsGetLocal(
  port: string,
  pathname: string,
  headers: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port: Number(port),
        path: pathname,
        method: 'GET',
        headers,
        rejectUnauthorized: false,
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c) => chunks.push(c as Buffer))
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        })
      },
    )
    req.on('error', reject)
    req.end()
  })
}
