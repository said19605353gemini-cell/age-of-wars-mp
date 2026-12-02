import Peer, { type DataConnection } from 'peerjs';
import type { Team } from '../sim/types';

export type NetCommand =
  | { kind: 'enqueue'; unitId: string }
  | { kind: 'cancel'; index: number }
  | { kind: 'buildTurret'; turretId: string }
  | { kind: 'sellTurret'; slot: number }
  | { kind: 'buySlot' }
  | { kind: 'advanceAge' };

type NetMessage =
  | { type: 'start'; seed: number }
  | { type: 'cmd'; cmd: NetCommand }
  | { type: 'rematch'; seed: number };

export interface MultiplayerEvents {
  onStatus: (msg: string) => void;
  onRoomCreated: (code: string) => void;
  onStart: (seed: number, localTeam: Team) => void;
  onCommand: (cmd: NetCommand) => void;
  onRematch: (seed: number) => void;
  onDisconnect: (reason: string) => void;
  onError: (err: string) => void;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'aow-1v1-';

function generateRoomCode(len = 5): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export class MultiplayerClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private isHost = false;
  private closed = false;

  constructor(private readonly events: MultiplayerEvents) {}

  createRoom(): void {
    this.isHost = true;
    const code = generateRoomCode();
    this.events.onStatus('Creating room...');
    const peer = new Peer(`${PEER_PREFIX}${code}`);
    this.peer = peer;

    peer.on('open', () => {
      if (this.closed) return;
      this.events.onRoomCreated(code);
      this.events.onStatus('Waiting for opponent to join...');
    });

    peer.on('connection', (conn) => {
      if (this.closed) {
        conn.close();
        return;
      }
      if (this.conn) {
        conn.close();
        return;
      }
      this.attachConnection(conn);
      conn.on('open', () => {
        if (this.closed) return;
        const seed = Math.floor(Math.random() * 1_000_000_000);
        this.send({ type: 'start', seed });
        this.events.onStart(seed, 'player');
      });
    });

    peer.on('error', (err) => {
      if (this.closed) return;
      this.events.onError(err.message || 'Connection error');
    });
  }

  joinRoom(rawCode: string): void {
    this.isHost = false;
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      this.events.onError('Please enter a valid room code.');
      return;
    }

    this.events.onStatus(`Connecting to room ${code}...`);
    const peer = new Peer();
    this.peer = peer;

    peer.on('open', () => {
      if (this.closed) return;
      const conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });
      this.attachConnection(conn);
    });

    peer.on('error', (err) => {
      if (this.closed) return;
      this.events.onError(err.message || 'Could not connect to room.');
    });
  }

  private attachConnection(conn: DataConnection): void {
    this.conn = conn;

    conn.on('data', (raw) => {
      if (this.closed) return;
      const msg = raw as NetMessage;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'start') {
        this.events.onStart(msg.seed, 'enemy');
      } else if (msg.type === 'cmd') {
        this.events.onCommand(msg.cmd);
      } else if (msg.type === 'rematch') {
        this.events.onRematch(msg.seed);
      }
    });

    conn.on('close', () => {
      if (this.closed) return;
      this.events.onDisconnect('Opponent disconnected.');
    });

    conn.on('error', (err) => {
      if (this.closed) return;
      this.events.onError(err.message || 'Connection lost.');
    });
  }

  sendCommand(cmd: NetCommand): void {
    this.send({ type: 'cmd', cmd });
  }

  sendRematch(): number | null {
    if (!this.isHost) return null;
    const seed = Math.floor(Math.random() * 1_000_000_000);
    this.send({ type: 'rematch', seed });
    return seed;
  }

  private send(msg: NetMessage): void {
    if (this.conn && this.conn.open) {
      this.conn.send(msg);
    }
  }

  close(): void {
    this.closed = true;
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.conn = null;
    this.peer = null;
  }
}
