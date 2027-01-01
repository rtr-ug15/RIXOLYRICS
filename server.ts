import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {
  handleHealth,
  handleTranscribe,
  handleTransliterate,
  handleTts,
} from './api/_lib/core.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

export function createApiApp() {
  const app = express();
  const rawTranscribeParser = express.raw({
    type: (req) => {
      const ct = (req.headers['content-type'] || '').toLowerCase();
      return !ct.includes('application/json');
    },
    limit: '60mb',
  });

  app.use('/api/transcribe', (req, res, next) => {
    if (Buffer.isBuffer(req.body) || req.body instanceof Uint8Array) {
      return next();
    }
    return rawTranscribeParser(req, res, next);
  });
  app.use(express.json({limit: '60mb'}));

  app.get('/api/health', (req, res) => {
    void handleHealth(req, res);
  });
  app.post('/api/transcribe', (req, res) => {
    void handleTranscribe(req, res);
  });
  app.post('/api/transliterate', (req, res) => {
    void handleTransliterate(req, res);
  });
  app.post('/api/tts', (req, res) => {
    void handleTts(req, res);
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {server: httpServer},
        hmr: process.env.DISABLE_HMR === 'true' ? false : {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VoxFrame PWA server running on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  void startServer();
}
