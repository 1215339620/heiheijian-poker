import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientMessage,
  ClientRoomState,
  RoomSettings,
  ServerMessage,
} from '@shared/types';

const SESSION_KEY = 'heiheijian_session_v1';

interface StoredSession {
  roomCode: string;
  playerId: string;
  playerName: string;
}

function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

function saveSession(session: StoredSession | null) {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

export function useGameSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [connected, setConnected] = useState(false);
  const [roomState, setRoomState] = useState<ClientRoomState | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pushError = useCallback((msg: string) => {
    setErrorMsg(msg);
  }, []);

  useEffect(() => {
    if (!errorMsg) return;
    const t = setTimeout(() => setErrorMsg(null), 3500);
    return () => clearTimeout(t);
  }, [errorMsg]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setErrorMsg('网络连接已断开，正在重连...');
      return;
    }
    ws.send(JSON.stringify(msg));
  }, []);

  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        const saved = loadSession();
        const urlRoom = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
        // 如果用户是通过别的房间邀请链接进来的，不自动重连旧房间
        if (saved?.roomCode && saved?.playerId && (!urlRoom || urlRoom === saved.roomCode)) {
          ws.send(
            JSON.stringify({
              type: 'RECONNECT',
              roomCode: saved.roomCode,
              playerId: saved.playerId,
            } satisfies ClientMessage)
          );
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string) as ServerMessage;
          if (msg.type === 'ROOM_STATE') {
            setRoomState(msg.state);
            const me = msg.state.players.find((p) => p.seat === msg.state.mySeat);
            saveSession({
              roomCode: msg.state.roomCode,
              playerId: msg.state.myId,
              playerName: me?.name ?? '',
            });
          } else if (msg.type === 'ERROR') {
            setErrorMsg(msg.message);
          } else if (msg.type === 'ROOM_LEFT') {
            setRoomState(null);
            saveSession(null);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!disposed) {
          reconnectTimerRef.current = setTimeout(connect, 1800);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, []);

  return {
    connected,
    roomState,
    errorMsg,
    pushError,
    createRoom: (playerName: string, settings?: Partial<RoomSettings>) =>
      send({ type: 'CREATE_ROOM', playerName, settings }),
    joinRoom: (roomCode: string, playerName: string) => {
      const saved = loadSession();
      send({
        type: 'JOIN_ROOM',
        roomCode,
        playerName,
        playerId: saved?.roomCode === roomCode.trim().toUpperCase() ? saved.playerId : undefined,
      });
    },
    updateSettings: (settings: Partial<RoomSettings>) =>
      send({ type: 'UPDATE_SETTINGS', settings }),
    addAI: () => send({ type: 'ADD_AI' }),
    removeAI: (seat: number) => send({ type: 'REMOVE_AI', seat }),
    startGame: () => send({ type: 'START_GAME' }),
    nextRound: () => send({ type: 'NEXT_ROUND' }),
    playCards: (cardIds: string[]) => send({ type: 'PLAY_CARDS', cardIds }),
    pass: () => send({ type: 'PASS' }),
    sendChat: (text: string) => send({ type: 'SEND_CHAT', text }),
    leaveRoom: () => {
      saveSession(null);
      send({ type: 'LEAVE_ROOM' });
      setRoomState(null);
    },
  };
}
