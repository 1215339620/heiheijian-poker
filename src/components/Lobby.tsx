import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  DoorOpen,
  Maximize2,
  PlusCircle,
  Smartphone,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { FirstPlayerMode, PlayerCount, RoomSettings } from '@shared/types';
import { useLandscape } from './LandscapeShell';

interface LobbyProps {
  connected: boolean;
  onCreateRoom: (playerName: string, settings: Partial<RoomSettings>) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  onOpenRules: () => void;
}

export const Lobby: React.FC<LobbyProps> = ({
  connected,
  onCreateRoom,
  onJoinRoom,
  onOpenRules,
}) => {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('heiheijian_nick') || '贵阳牌友';
    } catch {
      return '贵阳牌友';
    }
  });
  const [maxPlayers, setMaxPlayers] = useState<PlayerCount>(4);
  const [firstPlayerMode, setFirstPlayerMode] = useState<FirstPlayerMode>('SPADE_3');
  const [roomCode, setRoomCode] = useState('');
  const [slowWake, setSlowWake] = useState(false);
  const { isMobile, isCompactLandscape, forceLandscape, toggleForceLandscape, requestNativeLandscape } =
    useLandscape();

  // Render 免费版首次唤醒约需 20~40 秒，超过 3 秒未连上时给出友好提示
  useEffect(() => {
    if (connected) {
      setSlowWake(false);
      return;
    }
    const timer = setTimeout(() => setSlowWake(true), 3000);
    return () => clearTimeout(timer);
  }, [connected]);

  // 如果 URL 带有 ?room=XXXXXX，自动切到加入房间页签
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) {
      setRoomCode(code.trim().toUpperCase());
      setTab('join');
    }
  }, []);

  const persistName = (name: string) => {
    setPlayerName(name);
    try {
      localStorage.setItem('heiheijian_nick', name);
    } catch {
      // ignore
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = playerName.trim() || '贵阳牌友';
    if (tab === 'create') {
      onCreateRoom(cleanName, { maxPlayers, firstPlayerMode, customFirstSeat: 0 });
    } else {
      if (!roomCode.trim()) return;
      onJoinRoom(roomCode.trim(), cleanName);
    }
  };

  return (
    <div className="h-full w-full felt-table overflow-y-auto p-2.5 sm:p-6 relative">
      <div className="min-h-full flex flex-col items-center justify-center">
      {/* 装饰花色暗纹 */}
      <div className="pointer-events-none select-none absolute inset-0 overflow-hidden opacity-[0.06] text-amber-300 font-serif">
        <span className="absolute -top-8 left-8 text-[180px]">♠</span>
        <span className="absolute bottom-0 right-8 text-[200px]">♣</span>
      </div>

      {/* 顶部连接状态 + 横竖屏/全屏 + 规则按钮 */}
      <div
        className={`w-full ${
          isCompactLandscape ? 'max-w-3xl mb-2' : 'max-w-md mb-5'
        } flex items-center justify-between gap-2 z-10 shrink-0`}
      >
        <div
          className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${
            connected
              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/70 border-rose-500/40 text-rose-300'
          }`}
        >
          {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          {connected ? '联机已连接' : slowWake ? '正在唤醒云端服务（约20-40秒）...' : '连接中...'}
        </div>

        <div className="flex items-center gap-1.5">
          {isMobile && (
            <>
              <button
                type="button"
                onClick={requestNativeLandscape}
                className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-white/8 hover:bg-white/15 border border-emerald-600/50 text-emerald-100 transition cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" /> 全屏
              </button>
              <button
                type="button"
                onClick={toggleForceLandscape}
                className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-white/8 hover:bg-white/15 border border-emerald-600/50 text-emerald-100 transition cursor-pointer"
              >
                <Smartphone className="w-3 h-3" /> {forceLandscape ? '切竖屏' : '切横屏'}
              </button>
            </>
          )}
          <button
            onClick={onOpenRules}
            className="flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-200 transition cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            玩法规则
          </button>
        </div>
      </div>

      {/* 主卡片（横屏双栏 / 竖屏单栏） */}
      <div
        className={`w-full ${
          isCompactLandscape
            ? 'max-w-3xl grid grid-cols-12 gap-4 items-center p-4 rounded-2xl'
            : 'max-w-md p-6 sm:p-7 rounded-3xl'
        } bg-[#09241d]/90 backdrop-blur-md border border-amber-500/30 shadow-2xl z-10 animate-float-in`}
      >
        <div className={isCompactLandscape ? 'col-span-5 text-left pr-2' : 'text-center mb-6'}>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-semibold mb-2">
            <Sparkles className="w-3 h-3" />
            贵州特色扑克 · 实时联机
          </div>
          <h1
            className={`${
              isCompactLandscape ? 'text-2xl' : 'text-3xl sm:text-4xl'
            } font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-amber-200 via-amber-300 to-amber-500`}
          >
            黑黑尖 <span className="text-lg font-bold text-amber-200/80">♠A ♣A</span>
          </h1>
          <p className="text-xs text-emerald-200/75 mt-1.5 leading-relaxed">
            暗阵营找队友 · 跟花色压牌 · 纯色510K · 双黑尖压一切
          </p>
          {isCompactLandscape && (
            <p className="text-[11px] text-emerald-300/60 mt-3">
              横屏大视野牌桌，支持多人分房开黑与 AI 补位
            </p>
          )}
        </div>

        <div className={isCompactLandscape ? 'col-span-7' : ''}>
          {/* 切换创建/加入 */}
          <div className={`grid grid-cols-2 p-1 rounded-xl bg-black/35 border border-emerald-800/50 ${isCompactLandscape ? 'mb-3' : 'mb-5'}`}>
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === 'create'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-emerald-200/70 hover:text-white'
              }`}
            >
              <PlusCircle className="w-4 h-4" /> 创建房间
            </button>
            <button
              type="button"
              onClick={() => setTab('join')}
              className={`py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === 'join'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-emerald-200/70 hover:text-white'
              }`}
            >
              <DoorOpen className="w-4 h-4" /> 加入房间
            </button>
          </div>

          <form onSubmit={handleSubmit} className={isCompactLandscape ? 'space-y-2.5' : 'space-y-4'}>
            {/* 昵称 */}
            <div>
              <label className="block text-[11px] font-medium text-emerald-200/80 mb-1">
                你的昵称
              </label>
              <input
                type="text"
                maxLength={14}
                value={playerName}
                onChange={(e) => persistName(e.target.value)}
                placeholder="输入牌友昵称"
                className="w-full px-3 py-2 rounded-xl bg-black/35 border border-emerald-700/60 focus:border-amber-400 focus:outline-none text-white placeholder-emerald-500/50 text-sm"
              />
            </div>

            {tab === 'create' ? (
              <div className={isCompactLandscape ? 'grid grid-cols-2 gap-2.5' : 'space-y-4'}>
                {/* 人数模式 */}
                <div>
                  <label className="block text-[11px] font-medium text-emerald-200/80 mb-1">
                    对局人数
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([4, 3] as PlayerCount[]).map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setMaxPlayers(count)}
                        className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                          maxPlayers === count
                            ? 'bg-amber-400/15 border-amber-400 text-amber-100'
                            : 'bg-black/25 border-emerald-800/60 text-emerald-200/70 hover:border-emerald-600'
                        }`}
                      >
                        <div className="flex items-center gap-1 font-bold text-xs sm:text-sm">
                          <Users className="w-3.5 h-3.5 text-amber-300" />
                          {count}人
                        </div>
                        {!isCompactLandscape && (
                          <div className="text-[11px] text-emerald-200/70 mt-0.5">
                            {count === 4 ? '2v2/1v3' : '2v1/1v2'}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 第一局先手 */}
                <div>
                  <label className="block text-[11px] font-medium text-emerald-200/80 mb-1">
                    首局先手
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFirstPlayerMode('SPADE_3')}
                      className={`px-2 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                        firstPlayerMode === 'SPADE_3'
                          ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                          : 'bg-black/25 border-emerald-800/60 text-emerald-200/70 hover:border-emerald-600'
                      }`}
                    >
                      ♠3 先手
                    </button>
                    <button
                      type="button"
                      onClick={() => setFirstPlayerMode('CUSTOM')}
                      className={`px-2 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                        firstPlayerMode === 'CUSTOM'
                          ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                          : 'bg-black/25 border-emerald-800/60 text-emerald-200/70 hover:border-emerald-600'
                      }`}
                    >
                      自定义
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-emerald-200/80 mb-1">
                  6 位房间号
                </label>
                <input
                  type="text"
                  maxLength={8}
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="例如：842910"
                  className="w-full px-3 py-2.5 rounded-xl bg-black/35 border border-emerald-700/60 focus:border-amber-400 focus:outline-none text-amber-300 font-mono text-lg tracking-[0.25em] text-center placeholder:tracking-normal placeholder:text-sm placeholder:text-emerald-500/50"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={!connected || (tab === 'join' && !roomCode.trim())}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:brightness-105 disabled:opacity-45 text-slate-950 font-black text-sm sm:text-base shadow-lg shadow-amber-500/20 transition cursor-pointer"
            >
              {tab === 'create' ? '创建房间，邀友开黑' : '立即加入房间'}
            </button>
          </form>

          {!isCompactLandscape && (
            <p className="text-[11px] text-center text-emerald-300/60 mt-4">
              支持好友同局域网 / 公网联机，也可在房内一键添加 AI 机器人凑局或单人练手
            </p>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};
