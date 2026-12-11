// Serves the storefront files and handles requests to the optional chat endpoint.
import http from 'node:http';
import { serveChat } from './lib/chat.js';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, dirname, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
// Send the content type that browsers expect for each supported file extension.
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Resolve public files inside the project and reject requests outside the allowed paths.
async function staticFile(req, res, path) {
  if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError('Method not allowed.', 405);
  let filename;
  if (path === '/') filename = resolve(ROOT, 'index.html');
  else if (path === '/index.html' || /^\/pages\/[a-z][a-z-]*\.html$/.test(path)) {
    filename = resolve(ROOT, path.slice(1));
  } else if (/^\/[a-z][a-z-]*\.html$/.test(path)) {
    res.writeHead(308, { Location: '/pages' + path + new URL(req.url, 'http://localhost').search });
    return res.end();
  } else if (path.startsWith('/assets/')) {
    filename = resolve(ROOT, 'assets', '.' + path.slice(path.indexOf('/', 1)));
    if (!filename.startsWith(resolve(ROOT, 'assets') + sep)) throw new HttpError('Not found.', 404);
  } else if (path.startsWith('/js/')) {
    filename = resolve(ROOT, '.' + path);
    if (!filename.startsWith(resolve(ROOT, 'js') + sep)) throw new HttpError('Not found.', 404);
  } else throw new HttpError('Not found.', 404);
  let info;
  try {
    info = await stat(filename);
  } catch {
    throw new HttpError('Not found.', 404);
  }
  if (!info.isFile()) throw new HttpError('Not found.', 404);
  res.writeHead(200, {
    'Content-Type': MIME[extname(filename)] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': 'no-cache',
  });
  // Return headers only for HEAD and stream the file for GET.
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(filename);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

// Load optional server settings such as the Groq key from the local .env file.
const envFile = resolve(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const port = Number(process.env.PORT || 5050);
// Route chat requests to the chat handler and serve other paths as static files.
http
  .createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (path === '/api/chat') return await serveChat(req, res);
      await staticFile(req, res, path);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      res.writeHead(error.status || 400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(error instanceof HttpError ? error.message : 'Invalid request.');
    }
  })
  .listen(port, '127.0.0.1', () => console.log('FreshCart is running at http://127.0.0.1:' + port));
