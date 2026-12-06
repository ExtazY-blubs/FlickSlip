import { execFile } from 'child_process';
import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import { WebSocketServer, WebSocket } from 'ws';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface PeerMeta {
  deviceName: string;
  platform: string;
  connectedAt: number;
}

interface ClipboardEntry {
  id: string;
  text: string;
  from: 'receiver' | 'sender';
  deviceName: string;
  timestamp: number;
}

interface StreamMeta {
  sourceType: 'screen' | 'camera' | 'usb-video' | 'local';
  width: number;
  height: number;
  fps: number;
  audioEnabled: boolean;
  facingMode?: 'user' | 'environment';
  batteryLevel?: number | null;
}

interface RoomState {
  code: string;
  receiver: WebSocket | null;
  receiverMeta: PeerMeta | null;
  sender: WebSocket | null;
  senderMeta: PeerMeta | null;
  streamMeta: StreamMeta | null;
  audioMode: 'phone' | 'pc';
  clipboard: ClipboardEntry[];
  createdAt: number;
  lastActivity: number;
}

interface SocketContext {
  role: 'receiver' | 'sender' | null;
  roomCode: string | null;
  isAlive: boolean;
}

const rooms = new Map<string, RoomState>();
const socketContexts = new Map<WebSocket, SocketContext>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    if (!rooms.has(code)) {
      return code;
    }
  }
  return String(Date.now()).slice(-6);
}

function normalizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 6);
}

function sendJson(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getLocalIPv4Addresses(): Array<{ name: string; address: string }> {
  const interfaces = os.networkInterfaces();
  const addresses: Array<{ name: string; address: string }> = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        addresses.push({ name, address: entry.address });
      }
    }
  }
  return addresses;
}

async function queryAdbDevices(): Promise<{
  available: boolean;
  devices: Array<{ serial: string; state: string; model: string; product: string; transport: 'usb' | 'wifi' }>;
}> {
  try {
    const { stdout } = await execFileAsync('adb', ['devices', '-l'], { timeout: 2500 });
    const lines = stdout.split('\n').slice(1).map((l) => l.trim()).filter(Boolean);
    const devices = lines
      .map((line) => {
        const parts = line.split(/\s+/);
        const serial = parts[0] || '';
        const state = parts[1] || 'unknown';
        const modelMatch = line.match(/model:([^\s]+)/);
        const productMatch = line.match(/product:([^\s]+)/);
        const transport: 'usb' | 'wifi' = serial.includes(':') ? 'wifi' : 'usb';
        return {
          serial,
          state,
          model: modelMatch ? modelMatch[1].replace(/_/g, ' ') : 'Android Device',
          product: productMatch ? productMatch[1] : '',
          transport,
        };
      })
      .filter((d) => d.serial.length > 0);
    return { available: true, devices };
  } catch {
    return { available: false, devices: [] };
  }
}

async function getAdbScreenSize(serial?: string): Promise<{ width: number; height: number }> {
  const baseArgs = serial ? ['-s', serial] : [];
  try {
    const { stdout } = await execFileAsync('adb', [...baseArgs, 'shell', 'wm', 'size'], { timeout: 1500 });
    const match = stdout.match(/(\d+)x(\d+)/);
    if (match) {
      return { width: Number(match[1]), height: Number(match[2]) };
    }
  } catch {
    // Nothing Phone (3a) Pro default resolution fallback (1080x2392)
  }
  return { width: 1080, height: 2392 };
}

function detachSocket(ws: WebSocket): void {
  const ctx = socketContexts.get(ws);
  if (!ctx || !ctx.roomCode || !ctx.role) {
    socketContexts.delete(ws);
    return;
  }

  const room = rooms.get(ctx.roomCode);
  if (room) {
    if (ctx.role === 'receiver' && room.receiver === ws) {
      room.receiver = null;
      room.receiverMeta = null;
      sendJson(room.sender, {
        type: 'peer:left',
        role: 'receiver',
        reason: 'Desktop receiver disconnected',
      });
    } else if (ctx.role === 'sender' && room.sender === ws) {
      room.sender = null;
      room.senderMeta = null;
      room.streamMeta = null;
      sendJson(room.receiver, {
        type: 'peer:left',
        role: 'sender',
        reason: 'Phone disconnected',
      });
    }
    room.lastActivity = Date.now();
  }

  socketContexts.delete(ws);
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const emptyTimeout = 10 * 60 * 1000;
    const staleTimeout = 60 * 60 * 1000;
    if ((!room.receiver && !room.sender && now - room.lastActivity > emptyTimeout) || now - room.lastActivity > staleTimeout) {
      rooms.delete(code);
    }
  }
}, 60 * 1000);

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/network-info', (req, res) => {
    const lanAddresses = getLocalIPv4Addresses();
    const forwardedProto = req.headers['x-forwarded-proto'];
    const proto = typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim() : req.protocol;
    const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
    const detectedOrigin = `${proto}://${host}`;
    const appUrl = process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')
      ? process.env.APP_URL.replace(/\/$/, '')
      : detectedOrigin;

    res.json({
      appUrl,
      detectedOrigin,
      port: PORT,
      lanAddresses,
    });
  });

  // Real local ADB status check (for when DeskCast runs locally with USB/ADB Wi-Fi connected)
  app.get('/api/adb/status', async (_req, res) => {
    const status = await queryAdbDevices();
    res.json(status);
  });

  // Real ADB reverse USB tunnel setup (routes phone localhost:3000 over USB cable to PC)
  app.post('/api/adb/reverse', async (req, res) => {
    const serial = typeof req.body?.serial === 'string' ? req.body.serial.replace(/[^a-zA-Z0-9._:-]/g, '') : '';
    const args = serial ? ['-s', serial, 'reverse', `tcp:${PORT}`, `tcp:${PORT}`] : ['reverse', `tcp:${PORT}`, `tcp:${PORT}`];
    try {
      await execFileAsync('adb', args, { timeout: 3000 });
      res.json({ ok: true, url: `http://127.0.0.1:${PORT}` });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'ADB reverse failed. Ensure USB debugging is enabled.',
      });
    }
  });

  // Real ADB playback, 1-tap 10s seek, and Android system navigation controller
  app.post('/api/adb/control', async (req, res) => {
    const action = req.body?.action;
    const method = req.body?.method === 'media-keys' ? 'media-keys' : 'double-tap';
    const orientation = req.body?.orientation === 'landscape' ? 'landscape' : 'portrait';
    const serial = typeof req.body?.serial === 'string' ? req.body.serial.replace(/[^a-zA-Z0-9._:-]/g, '') : '';
    const keyeventMap: Record<string, string> = {
      play_pause: 'KEYCODE_MEDIA_PLAY_PAUSE',
      vol_up: 'KEYCODE_VOLUME_UP',
      vol_down: 'KEYCODE_VOLUME_DOWN',
      mute: 'KEYCODE_VOLUME_MUTE',
      back: 'KEYCODE_BACK',
      home: 'KEYCODE_HOME',
      recents: 'KEYCODE_APP_SWITCH',
      power: 'KEYCODE_POWER',
    };
    const isSeek = action === 'seek_back' || action === 'seek_forward';
    if (typeof action !== 'string' || (!isSeek && !(action in keyeventMap))) {
      res.status(400).json({ ok: false, error: 'Unsupported ADB action' });
      return;
    }

    const baseArgs = serial ? ['-s', serial] : [];
    try {
      if (action in keyeventMap) {
        await execFileAsync(
          'adb',
          [...baseArgs, 'shell', 'input', 'keyevent', keyeventMap[action]],
          { timeout: 2000 }
        );
      } else if (isSeek) {
        if (method === 'media-keys') {
          const key = action === 'seek_back' ? 'KEYCODE_J' : 'KEYCODE_L';
          await execFileAsync('adb', [...baseArgs, 'shell', 'input', 'keyevent', key], { timeout: 2000 });
        } else {
          const size = await getAdbScreenSize(serial || undefined);
          const screenW = orientation === 'landscape' ? Math.max(size.width, size.height) : Math.min(size.width, size.height);
          const screenH = orientation === 'landscape' ? Math.min(size.width, size.height) : Math.max(size.width, size.height);
          const x = Math.round(action === 'seek_back' ? screenW * 0.2 : screenW * 0.8);
          const y = Math.round(orientation === 'landscape' ? screenH * 0.5 : screenH * 0.22);
          await execFileAsync(
            'adb',
            [...baseArgs, 'shell', `input tap ${x} ${y} && input tap ${x} ${y}`],
            { timeout: 2000 }
          );
        }
      }
      res.json({ ok: true, executedVia: 'adb' });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: err instanceof Error ? err.message : 'ADB command unavailable in current host environment',
      });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    socketContexts.set(ws, { role: null, roomCode: null, isAlive: true });

    ws.on('pong', () => {
      const ctx = socketContexts.get(ws);
      if (ctx) ctx.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      const ctx = socketContexts.get(ws);
      if (!ctx) return;

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'room:create') {
        if (ctx.roomCode) {
          detachSocket(ws);
          socketContexts.set(ws, { role: null, roomCode: null, isAlive: true });
        }
        const activeCtx = socketContexts.get(ws)!;
        const requestedCode = normalizeCode(msg.code);
        let code = requestedCode.length === 6 ? requestedCode : generateRoomCode();
        let room = rooms.get(code);

        if (room && room.receiver && room.receiver !== ws && room.receiver.readyState === WebSocket.OPEN) {
          code = generateRoomCode();
          room = undefined;
        }

        if (!room) {
          room = {
            code,
            receiver: ws,
            receiverMeta: {
              deviceName: typeof msg.deviceName === 'string' ? msg.deviceName.slice(0, 60) : 'Desktop Receiver',
              platform: typeof msg.platform === 'string' ? msg.platform.slice(0, 40) : 'Desktop',
              connectedAt: Date.now(),
            },
            sender: null,
            senderMeta: null,
            streamMeta: null,
            audioMode: msg.audioMode === 'pc' ? 'pc' : 'phone',
            clipboard: [],
            createdAt: Date.now(),
            lastActivity: Date.now(),
          };
          rooms.set(code, room);
        } else {
          room.receiver = ws;
          room.receiverMeta = {
            deviceName: typeof msg.deviceName === 'string' ? msg.deviceName.slice(0, 60) : 'Desktop Receiver',
            platform: typeof msg.platform === 'string' ? msg.platform.slice(0, 40) : 'Desktop',
            connectedAt: Date.now(),
          };
          room.lastActivity = Date.now();
        }

        activeCtx.role = 'receiver';
        activeCtx.roomCode = code;

        sendJson(ws, {
          type: 'room:ready',
          code,
          audioMode: room.audioMode,
          senderConnected: Boolean(room.sender && room.sender.readyState === WebSocket.OPEN),
          senderMeta: room.senderMeta,
          streamMeta: room.streamMeta,
          clipboard: room.clipboard,
        });

        if (room.sender && room.sender.readyState === WebSocket.OPEN) {
          sendJson(room.sender, {
            type: 'peer:joined',
            role: 'receiver',
            meta: room.receiverMeta,
            audioMode: room.audioMode,
          });
        }
        return;
      }

      if (type === 'room:join') {
        const code = normalizeCode(msg.code);
        const room = rooms.get(code);
        if (!room || !room.receiver || room.receiver.readyState !== WebSocket.OPEN) {
          sendJson(ws, {
            type: 'room:error',
            message: 'No active PC receiver found for that 6-digit code. Check the code on your computer screen.',
          });
          return;
        }

        if (ctx.roomCode && ctx.roomCode !== code) {
          detachSocket(ws);
          socketContexts.set(ws, { role: null, roomCode: null, isAlive: true });
        }

        const activeCtx = socketContexts.get(ws)!;
        if (room.sender && room.sender !== ws && room.sender.readyState === WebSocket.OPEN) {
          sendJson(room.sender, {
            type: 'room:replaced',
            message: 'Another phone connected to this room.',
          });
        }

        room.sender = ws;
        room.senderMeta = {
          deviceName: typeof msg.deviceName === 'string' ? msg.deviceName.slice(0, 60) : 'Nothing Phone (3a) Pro',
          platform: typeof msg.platform === 'string' ? msg.platform.slice(0, 40) : 'Android',
          connectedAt: Date.now(),
        };
        room.lastActivity = Date.now();

        activeCtx.role = 'sender';
        activeCtx.roomCode = code;

        sendJson(ws, {
          type: 'room:joined',
          code,
          audioMode: room.audioMode,
          receiverMeta: room.receiverMeta,
          clipboard: room.clipboard,
        });

        sendJson(room.receiver, {
          type: 'peer:joined',
          role: 'sender',
          meta: room.senderMeta,
        });
        return;
      }

      if (!ctx.roomCode || !ctx.role) return;
      const room = rooms.get(ctx.roomCode);
      if (!room) return;
      room.lastActivity = Date.now();

      const peer = ctx.role === 'receiver' ? room.sender : room.receiver;

      if (type === 'webrtc:offer' || type === 'webrtc:answer' || type === 'webrtc:ice') {
        sendJson(peer, {
          type,
          payload: msg.payload,
        });
        return;
      }

      if (type === 'audio:mode') {
        const mode = msg.mode === 'pc' ? 'pc' : 'phone';
        room.audioMode = mode;
        sendJson(room.receiver, { type: 'audio:mode', mode });
        sendJson(room.sender, { type: 'audio:mode', mode });
        return;
      }

      if (type === 'media:control' && ctx.role === 'receiver') {
        sendJson(room.sender, {
          type: 'media:control',
          event: msg.event,
        });
        return;
      }

      if (type === 'stream:meta' && ctx.role === 'sender') {
        const meta = msg.meta as StreamMeta | undefined;
        if (meta && typeof meta === 'object') {
          room.streamMeta = meta;
          sendJson(room.receiver, {
            type: 'stream:meta',
            meta,
          });
        }
        return;
      }

      if (type === 'stream:stopped' && ctx.role === 'sender') {
        room.streamMeta = null;
        sendJson(room.receiver, {
          type: 'stream:stopped',
        });
        return;
      }

      if (type === 'pointer:pulse' && ctx.role === 'receiver') {
        if (typeof msg.x === 'number' && typeof msg.y === 'number') {
          sendJson(room.sender, {
            type: 'pointer:pulse',
            x: Math.max(0, Math.min(1, msg.x)),
            y: Math.max(0, Math.min(1, msg.y)),
          });
        }
        return;
      }

      if (type === 'clipboard:push') {
        const text = typeof msg.text === 'string' ? msg.text.trim() : '';
        if (!text || text.length > 8000) return;
        const id = typeof msg.id === 'string' && msg.id.length > 0 ? msg.id : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        if (room.clipboard.some((item) => item.id === id)) {
          return;
        }

        const entry: ClipboardEntry = {
          id,
          text,
          from: ctx.role,
          deviceName: ctx.role === 'receiver'
            ? (room.receiverMeta?.deviceName || 'Desktop')
            : (room.senderMeta?.deviceName || 'Phone'),
          timestamp: Date.now(),
        };

        room.clipboard = [entry, ...room.clipboard].slice(0, 30);
        sendJson(room.receiver, { type: 'clipboard:item', item: entry });
        sendJson(room.sender, { type: 'clipboard:item', item: entry });
        return;
      }

      if (type === 'clipboard:clear') {
        room.clipboard = [];
        sendJson(room.receiver, { type: 'clipboard:cleared' });
        sendJson(room.sender, { type: 'clipboard:cleared' });
        return;
      }
    });

    ws.on('close', () => detachSocket(ws));
    ws.on('error', () => detachSocket(ws));
  });

  const heartbeatInterval = setInterval(() => {
    for (const [ws, ctx] of socketContexts.entries()) {
      if (!ctx.isAlive) {
        detachSocket(ws);
        ws.terminate();
        continue;
      }
      ctx.isAlive = false;
      ws.ping();
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeatInterval));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`DeskCast server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DeskCast server:', err);
  process.exit(1);
});
