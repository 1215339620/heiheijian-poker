import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import { findLegalPlays } from '../shared/rules.js';
import type { ClientMessage, ServerMessage } from '../shared/types.js';
import { chooseAIMove } from './aiPlayer.js';
import { HeiHeiJianRoom } from './gameEngine.js';

interface ClientSession {
  ws: WebSocket;
  playerId: string;
  roomCode: string | null;
}

export class RoomManager {
  private rooms = new Map<string, HeiHeiJianRoom>();
  private roomLastActiveAt = new Map<string, number>();
  private sessions = new Map<WebSocket, ClientSession>();
  private socketByPlayerId = new Map<string, WebSocket>();
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor() {
    // 定期清理长期无人在线的僵尸房间，防止多房间运行产生内存泄漏
    this.cleanupInterval = setInterval(() => this.sweepIdleRooms(), 5 * 60 * 1000);
    this.cleanupInterval.unref?.();
  }

  private touchRoom(roomCode: string) {
    this.roomLastActiveAt.set(roomCode, Date.now());
  }

  private sweepIdleRooms() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (room.hasAnyConnectedHuman()) continue;
      const idleMs = now - (this.roomLastActiveAt.get(code) ?? 0);
      const ttl = room.phase === 'WAITING' ? 2 * 60 * 1000 : 15 * 60 * 1000;
      if (idleMs > ttl) {
        room.clearTimers();
        this.rooms.delete(code);
        this.roomLastActiveAt.delete(code);
      }
    }
  }

  registerSocket(ws: WebSocket) {
    const session: ClientSession = {
      ws,
      playerId: crypto.randomUUID(),
      roomCode: null,
    };
    this.sessions.set(ws, session);
    this.socketByPlayerId.set(session.playerId, ws);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientMessage;
        this.handleMessage(session, msg);
      } catch {
        this.send(ws, { type: 'ERROR', message: '无效的消息格式' });
      }
    });

    ws.on('close', () => {
      this.handleDisconnect(session);
    });
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private broadcastRoom(room: HeiHeiJianRoom) {
    for (const p of room.players) {
      if (p.isAI) continue;
      const ws = this.socketByPlayerId.get(p.id);
      if (ws && ws.readyState === ws.OPEN) {
        this.send(ws, { type: 'ROOM_STATE', state: room.toClientState(p.id) });
      }
    }
  }

  private generateRoomCode(): string {
    for (let i = 0; i < 30; i++) {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomUUID().slice(0, 6).toUpperCase();
  }

  private handleMessage(session: ClientSession, msg: ClientMessage) {
    switch (msg.type) {
      case 'CREATE_ROOM': {
        this.detachFromCurrentRoom(session);
        const code = this.generateRoomCode();
        const name = (msg.playerName || '贵州牌友').trim().slice(0, 14) || '贵州牌友';
        const room = new HeiHeiJianRoom(code, session.playerId, name, msg.settings);
        this.rooms.set(code, room);
        this.touchRoom(code);
        session.roomCode = code;
        this.broadcastRoom(room);
        return;
      }

      case 'JOIN_ROOM': {
        const code = msg.roomCode.trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          this.send(session.ws, { type: 'ERROR', message: `房间 ${code} 不存在` });
          return;
        }
        // 支持携带历史 playerId 重连
        if (msg.playerId && room.findPlayerById(msg.playerId)) {
          this.bindSessionPlayerId(session, msg.playerId);
        }
        const res = room.addHumanPlayer(session.playerId, msg.playerName);
        if (!res.ok) {
          this.send(session.ws, { type: 'ERROR', message: res.error });
          return;
        }
        session.roomCode = code;
        this.touchRoom(code);
        this.broadcastRoom(room);
        this.maybeDriveAI(room);
        return;
      }

      case 'RECONNECT': {
        const code = msg.roomCode.trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          this.send(session.ws, { type: 'ROOM_LEFT' });
          return;
        }
        const player = room.findPlayerById(msg.playerId);
        if (!player || player.isAI) {
          this.send(session.ws, { type: 'ROOM_LEFT' });
          return;
        }
        this.bindSessionPlayerId(session, msg.playerId);
        player.connected = true;
        session.roomCode = code;
        this.touchRoom(code);
        this.broadcastRoom(room);
        this.maybeDriveAI(room);
        return;
      }

      case 'LEAVE_ROOM': {
        this.detachFromCurrentRoom(session);
        this.send(session.ws, { type: 'ROOM_LEFT' });
        return;
      }

      default:
        break;
    }

    // 以下操作都需要在房间内
    const room = session.roomCode ? this.rooms.get(session.roomCode) : undefined;
    if (!room) {
      this.send(session.ws, { type: 'ERROR', message: '你当前不在任何房间中' });
      return;
    }
    const player = room.findPlayerById(session.playerId);
    if (!player) {
      this.send(session.ws, { type: 'ERROR', message: '未找到你的座位信息' });
      return;
    }
    this.touchRoom(room.roomCode);

    switch (msg.type) {
      case 'UPDATE_SETTINGS': {
        const res = room.updateSettings(session.playerId, msg.settings);
        if (!res.ok) {
          this.send(session.ws, { type: 'ERROR', message: res.error });
          return;
        }
        this.broadcastRoom(room);
        return;
      }

      case 'ADD_AI': {
        if (!player.isHost) {
          this.send(session.ws, { type: 'ERROR', message: '只有房主可以添加机器人' });
          return;
        }
        const res = room.addAIPlayer();
        if (!res.ok) {
          this.send(session.ws, { type: 'ERROR', message: res.error });
          return;
        }
        this.broadcastRoom(room);
        return;
      }

      case 'REMOVE_AI': {
        if (!player.isHost) {
          this.send(session.ws, { type: 'ERROR', message: '只有房主可以移除机器人' });
          return;
        }
        const res = room.removeAIPlayer(msg.seat);
        if (!res.ok) {
          this.send(session.ws, { type: 'ERROR', message: res.error });
          return;
        }
        this.broadcastRoom(room);
        return;
      }

      case 'START_GAME':
      case 'NEXT_ROUND': {
        if (!player.isHost) {
          this.send(session.ws, { type: 'ERROR', message: '只有房主可以开始牌局' });
          return;
        }
        const res = room.startRound();
        if (!res.ok) {
          this.send(session.ws, { type: 'ERROR', message: res.error });
          return;
        }
        this.broadcastRoom(room);
        this.maybeDriveAI(room);
        return;
      }

      case 'PLAY_CARDS': {
        const res = room.playCards(player.seat, msg.cardIds);
        if (!res.ok) {
          this.send(session.ws, { type: 'ERROR', message: res.error });
          return;
        }
        this.broadcastRoom(room);
        this.maybeDriveAI(room);
        return;
      }

      case 'PASS': {
        const res = room.pass(player.seat);
        if (!res.ok) {
          this.send(session.ws, { type: 'ERROR', message: res.error });
          return;
        }
        this.broadcastRoom(room);
        this.maybeDriveAI(room);
        return;
      }

      case 'SEND_CHAT': {
        room.addChat(player.seat, msg.text);
        this.broadcastRoom(room);
        return;
      }
    }
  }

  private bindSessionPlayerId(session: ClientSession, newPlayerId: string) {
    if (session.playerId !== newPlayerId) {
      if (this.socketByPlayerId.get(session.playerId) === session.ws) {
        this.socketByPlayerId.delete(session.playerId);
      }
      session.playerId = newPlayerId;
      this.socketByPlayerId.set(newPlayerId, session.ws);
    }
  }

  private detachFromCurrentRoom(session: ClientSession) {
    if (!session.roomCode) return;
    const room = this.rooms.get(session.roomCode);
    session.roomCode = null;
    if (!room) return;
    room.removeHumanPlayer(session.playerId);
    if (!room.hasAnyConnectedHuman()) {
      room.clearTimers();
      // 如果房间在等待中且无真人，直接回收；若进行中保留一段时间以便重连
      if (room.phase === 'WAITING' || room.phase === 'ROUND_END' || room.players.every((p) => p.isAI)) {
        this.rooms.delete(room.roomCode);
        this.roomLastActiveAt.delete(room.roomCode);
        return;
      }
    }
    this.broadcastRoom(room);
  }

  private handleDisconnect(session: ClientSession) {
    this.sessions.delete(session.ws);
    if (this.socketByPlayerId.get(session.playerId) === session.ws) {
      this.socketByPlayerId.delete(session.playerId);
    }
    if (!session.roomCode) return;
    const room = this.rooms.get(session.roomCode);
    if (!room) return;
    const p = room.findPlayerById(session.playerId);
    if (p) {
      p.connected = false;
      this.touchRoom(room.roomCode);
      if (!room.hasAnyConnectedHuman()) {
        // 无人在线时暂停 AI 定时器，避免后台空转；重连后由 maybeDriveAI 自动恢复
        room.clearTimers();
      }
      this.broadcastRoom(room);
    }
  }

  private maybeDriveAI(room: HeiHeiJianRoom) {
    if (room.phase !== 'PLAYING') return;
    const active = room.findPlayerBySeat(room.currentTurnSeat);
    if (!active || !active.isAI) return;

    const delay = 750 + Math.floor(Math.random() * 450);
    room.scheduleAI(() => {
      if (room.phase !== 'PLAYING') return;
      const current = room.findPlayerBySeat(room.currentTurnSeat);
      if (!current || !current.isAI) return;

      const move = chooseAIMove({
        mySeat: current.seat,
        myHand: current.hand,
        mySecretTeam: current.secretTeam,
        currentTrickCombo: room.currentTrickCombo,
        currentTrickLeaderSeat: room.currentTrickLeaderSeat,
        tablePointPot: room.tablePointPot,
        isFinalTrickIntercept: room.pendingFinishWinningTeam !== null,
        players: room.players.map((p) => ({
          seat: p.seat,
          cardCount: p.hand.length,
          publicTeam: p.publicTeam,
        })),
      });

      if (move && move.length > 0) {
        const res = room.playCards(current.seat, move);
        if (!res.ok) {
          // 防御性回退
          if (room.currentTrickCombo) {
            room.pass(current.seat);
          } else {
            const fallback = findLegalPlays(current.hand, null)[0];
            if (fallback) {
              room.playCards(current.seat, fallback.cards.map((c) => c.id));
            }
          }
        }
      } else if (room.currentTrickCombo) {
        room.pass(current.seat);
      } else {
        const fallback = findLegalPlays(current.hand, null)[0];
        if (fallback) {
          room.playCards(current.seat, fallback.cards.map((c) => c.id));
        }
      }

      this.broadcastRoom(room);
      this.maybeDriveAI(room);
    }, delay);
  }

  getPublicStats() {
    return {
      activeRooms: this.rooms.size,
      onlineConnections: this.sessions.size,
    };
  }
}
