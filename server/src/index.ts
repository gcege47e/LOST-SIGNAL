import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'colyseus';
import { ROOM_NAME } from '@lost-signal/shared';
import { SectorRoom } from './rooms/SectorRoom.js';

const PORT = Number(process.env.PORT ?? 2567);
const HOST = process.env.HOST ?? '0.0.0.0';
const here = fileURLToPath(new URL('.', import.meta.url));
const CLIENT_DIST = process.env.CLIENT_DIST
  ? resolve(process.env.CLIENT_DIST)
  : resolve(join(here, '..', '..', 'client', 'dist'));

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
};

async function serveStatic(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = req.url ?? '/';
  if (url.startsWith('/matchmake') || url.startsWith('/api')) return false;
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return true;
  }
  let filePath = normalize(join(CLIENT_DIST, pathname));
  if (!filePath.startsWith(CLIENT_DIST)) {
    res.writeHead(403).end('Forbidden');
    return true;
  }
  try {
    const info = await stat(filePath);
    if (info.isDirectory()) filePath = join(filePath, 'index.html');
  } catch {
    if (extname(pathname)) {
      res.writeHead(404).end('Not found');
      return true;
    }
    filePath = join(CLIENT_DIST, 'index.html');
  }

  try {
    const data = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    const immutable = ext !== '.html' && filePath.includes(`${'assets'}`);
    res.writeHead(200, {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
    return true;
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(
      'Client build not found. Run "npm run build" first, then start the server again.',
    );
    return true;
  }
}

const httpServer = createServer((req, res) => {
  if (req.url === '/health' || req.url === '/api/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(
      JSON.stringify({
        ok: true,
        game: 'LOST SIGNAL',
        rooms: ROOM_NAME,
        uptime: Math.round(process.uptime()),
      }),
    );
    return;
  }
  if (req.url === '/api/config') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(JSON.stringify({ room: ROOM_NAME, maxPlayers: 4, version: '1.0.0' }));
    return;
  }
  void serveStatic(req, res).then((handled) => {
    if (!handled) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    }
  });
});

const gameServer = new Server({ server: httpServer });
gameServer.define(ROOM_NAME, SectorRoom);

await gameServer.listen(PORT, HOST as '0.0.0.0');

console.log('');
console.log('  ██╗      ██████╗ ███████╗████████╗    ███████╗██╗ ██████╗ ███╗   ██╗ █████╗ ██╗');
console.log('  ██║     ██╔═══██╗██╔════╝╚══██╔══╝    ██╔════╝██║██╔════╝ ████╗  ██║██╔══██╗██║');
console.log('  ██║     ██║   ██║███████╗   ██║       ███████╗██║██║  ███╗██╔██╗ ██║███████║██║');
console.log('  ██║     ██║   ██║╚════██║   ██║       ╚════██║██║██║   ██║██║╚██╗██║██╔══██║██║');
  console.log('  ███████╗██████╔╝███████║   ██║       ███████║██║╚██████╔╝██║ ╚████║██║  ██║███████╗');
console.log('  ╚══════╝╚═════╝ ╚══════╝   ╚═╝       ╚══════╝╚═╝ ╚═════╝ ╚═╝  ╚═══╝╚═╝  ╚═╝╚══════╝');
console.log('');
console.log(`  SECTOR 09 multiplayer server listening on http://${HOST}:${PORT}`);
console.log(`  Static client: ${CLIENT_DIST}`);
console.log(`  Health check:  http://localhost:${PORT}/health`);
console.log('');
