import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type WebSocket, WebSocketServer } from 'ws';
import { RoomManager } from './roomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3001);
const IS_PROD = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';

const app = express();
const server = http.createServer(app);
const roomManager = new RoomManager();

function getLanIps(): string[] {
  const ips: string[] = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    game: 'heiheijian',
    ...roomManager.getPublicStats(),
    lanIps: getLanIps(),
  });
});

const distDir = path.resolve(__dirname, '../dist');
if (IS_PROD && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// WebSocket 服务 + 25 秒心跳保活（防止 Render 等云代理切断空闲长连接）
const wss = new WebSocketServer({ server, path: '/ws' });
const aliveMap = new WeakMap<WebSocket, boolean>();

wss.on('connection', (ws) => {
  aliveMap.set(ws, true);
  ws.on('pong', () => {
    aliveMap.set(ws, true);
  });
  roomManager.registerSocket(ws);
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (aliveMap.get(ws) === false) {
      ws.terminate();
      continue;
    }
    aliveMap.set(ws, false);
    if (ws.readyState === ws.OPEN) {
      ws.ping();
    }
  }
}, 25_000);
heartbeat.unref?.();

wss.on('close', () => {
  clearInterval(heartbeat);
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanIps();
  console.log(`\n🎴 贵州「黑黑尖（黑黑A）」联机服务端已启动`);
  console.log(`   监听端口: ${PORT} (${IS_PROD ? 'production' : 'development'})`);
  console.log(`   本地地址: http://localhost:${PORT}`);
  if (ips.length > 0 && !process.env.RENDER) {
    console.log(`   局域网联机: http://${ips[0]}:${IS_PROD ? PORT : 5173}`);
  }
  console.log(`   WebSocket: ws://localhost:${PORT}/ws\n`);
});
