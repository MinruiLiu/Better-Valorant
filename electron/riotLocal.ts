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

/**
 * Riot local HTTPS sometimes wraps payloads as `{ httpStatus, data }` or `{ response }`.
 * Unwrap so callers see the inner object (e.g. party `Members`, pregame `Teams`).
 */
export function unwrapRiotLocalJsonRoot(data: unknown): unknown {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return data
  const o = data as Record<string, unknown>
  const status = o.httpStatus
  if (typeof status === 'number' && status >= 200 && status < 300 && 'data' in o) {
    const inner = o.data
    if (inner !== null && inner !== undefined && typeof inner === 'object') {
      return unwrapRiotLocalJsonRoot(inner)
    }
  }
  const resp = o.response
  if (resp !== null && resp !== undefined && typeof resp === 'object' && !Array.isArray(resp)) {
    return unwrapRiotLocalJsonRoot(resp)
  }
  return data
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

/** HTTPS GET to a full URL (e.g. GLZ `https://glz-br-1.na.a.pvp.net/...`). */
export function httpsGetUrl(
  url: string,
  headers: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    let u: URL
    try {
      u = new URL(url)
    } catch (e) {
      reject(e)
      return
    }
    const port = u.port ? Number(u.port) : 443
    const req = https.request(
      {
        hostname: u.hostname,
        port,
        path: `${u.pathname}${u.search}`,
        method: 'GET',
        headers,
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
