import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Bot,
  Check,
  Copy,
  Crown,
  LogOut,
  Maximize2,
  Play,
  Share2,
  Smartphone,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import type { ClientRoomState, FirstPlayerMode, PlayerCount, RoomSettings } from '@shared/types';
import { useLandscape } from './LandscapeShell';

interface WaitingRoomProps {
  state: ClientRoomState;
  onUpdateSettings: (settings: Partial<RoomSettings>) => void;
  onAddAI: () => void;
  onRemoveAI: (seat: number) => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
  onOpenRules: () => void;
}

export const WaitingRoom: React.FC<WaitingRoomProps> = ({
  state,
  onUpdateSettings,
  onAddAI,
  onRemoveAI,
  onStartGame,
  onLeaveRoom,
  onOpenRules,
}) => {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [lanIp, setLanIp] = useState<string | null>(null);
  const {
    isMobile,
    isCompactLandscape,
    forceLandscape,
    toggleForceLandscape,
    requestNativeLandscape,
  } = useLandscape();

  const me = state.players.find((p) => p.seat === state.mySeat);
  const isHost = Boolean(me?.isHost);
  const isFull = state.players.length === state.settings.maxPlayers;

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((data: { lanIps?: string[] }) => {
        if (data.lanIps && data.lanIps.length > 0) {
          setLanIp(data.lanIps[0]);
        }
      })
      .catch(() => {});
  }, []);

  const inviteUrl = (() => {
    const loc = window.location;
    const host =
      (loc.hostname === 'localhost' || loc.hostname === '127.0.0.1') && lanIp
        ? `${lanIp}${loc.port ? `:${loc.port}` : ''}`
        : loc.host;
    return `${loc.protocol}//${host}/?room=${state.roomCode}`;
  })();

  const copyText = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // fallback ignored
    }
  };

  const seats = Array.from({ length: state.settings.maxPlayers }, (_, idx) => {
    return state.players.find((p) => p.seat === idx) ?? null;
  });

  // ===== 手机横屏零滚动双栏紧凑房间布局（开始按钮永远首屏可见！） =====
  if (isCompactLandscape) {
    return (
      <div className="h-full w-full felt-table flex flex-col overflow-hidden p-2 gap-2">
        {/* 顶部单行房间条 */}
        <div className="px-3 py-1.5 rounded-2xl bg-black/40 border border-amber-500/25 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] text-emerald-300/80 shrink-0">房间</span>
            <span className="font-mono text-lg font-black tracking-[0.18em] text-amber-300 shrink-0">
              {state.roomCode}
            </span>
            <button
              onClick={() => copyText(state.roomCode, 'code')}
              className="p-1 rounded-lg bg-white/8 hover:bg-white/15 text-amber-200 cursor-pointer shrink-0"
              title="复制房间号"
            >
              {copiedType === 'code' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              onClick={() => copyText(inviteUrl, 'link')}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-200 text-[11px] font-semibold cursor-pointer shrink-0"
            >
              {copiedType === 'link' ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" /> 已复制链接
                </>
              ) : (
                <>
                  <Share2 className="w-3 h-3" /> 复制邀请链接
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isMobile && (
              <>
                <button
                  onClick={requestNativeLandscape}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-200 cursor-pointer"
                  title="全屏横屏"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={toggleForceLandscape}
                  className="px-1.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-200 text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
                  title="切换横屏/竖屏"
                >
                  <Smartphone className="w-3 h-3" /> {forceLandscape ? '竖' : '横'}
                </button>
              </>
            )}
            <button
              onClick={onOpenRules}
              className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-amber-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" /> 规则
            </button>
            <button
              onClick={onLeaveRoom}
              className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
              title="离开房间"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 中部双栏主体：左栏座位表，右栏房主配置 + 开始游戏按钮 */}
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-2.5">
          {/* 左栏：座位列表 */}
          <div className="col-span-7 bg-[#09241d]/85 border border-emerald-700/50 rounded-2xl p-2.5 flex flex-col justify-between min-h-0">
            <div className="flex items-center justify-between mb-1.5 shrink-0">
              <h2 className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                顺时针座位（{state.players.length}/{state.settings.maxPlayers}）
              </h2>
              {isHost && !isFull && (
                <button
                  onClick={onAddAI}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/45 text-emerald-100 text-[11px] font-bold cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5" /> + 添加 AI
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 flex-1 content-center">
              {seats.map((player, idx) => (
                <div
                  key={idx}
                  className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-1.5 ${
                    player
                      ? player.seat === state.mySeat
                        ? 'bg-amber-400/12 border-amber-400/60'
                        : 'bg-black/30 border-emerald-700/60'
                      : 'bg-black/15 border-dashed border-emerald-800/70'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center font-bold shrink-0 ${
                        player
                          ? player.isAI
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                            : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                          : 'bg-emerald-950/80 text-emerald-600 border border-emerald-800'
                      }`}
                    >
                      {player ? (
                        player.isAI ? (
                          <Bot className="w-3.5 h-3.5" />
                        ) : (
                          <User className="w-3.5 h-3.5" />
                        )
                      ) : (
                        <span className="text-[11px]">{idx + 1}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-xs">
                        <span className="text-[10px] text-emerald-400/80 font-mono">
                          {idx + 1}号
                        </span>
                        {player ? (
                          <span className="font-bold text-white truncate">{player.name}</span>
                        ) : (
                          <span className="text-emerald-500/70 text-[11px]">空位</span>
                        )}
                        {player?.isHost && (
                          <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                        )}
                      </div>
                      {player && (
                        <div className="text-[10px] text-emerald-300/75 flex items-center gap-1">
                          <span>{player.isAI ? 'AI' : player.seat === state.mySeat ? '你' : '在线'}</span>
                          {state.settings.firstPlayerMode === 'CUSTOM' &&
                            state.settings.customFirstSeat === idx && (
                              <span className="px-1 rounded bg-amber-400/25 text-amber-200 font-bold">
                                先手
                              </span>
                            )}
                        </div>
                      )}
                    </div>
                  </div>

                  {player?.isAI && isHost && (
                    <button
                      onClick={() => onRemoveAI(player.seat)}
                      className="p-1 rounded-lg text-rose-300/80 hover:bg-rose-500/20 cursor-pointer shrink-0"
                      title="移除 AI"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="text-[10px] text-emerald-300/70 truncate mt-1.5 pt-1 border-t border-emerald-800/50">
              局域网地址：<span className="font-mono text-amber-200">{inviteUrl}</span>
            </div>
          </div>

          {/* 右栏：房主设置 + 开始牌局按钮（始终一屏直达，无需滚动！） */}
          <div className="col-span-5 bg-[#09241d]/85 border border-amber-500/30 rounded-2xl p-2.5 flex flex-col justify-between min-h-0">
            <div className="space-y-2">
              <div className="text-xs font-bold text-amber-300">
                {isHost ? '房主开局设置' : '当前房间规则'}
              </div>

              {isHost ? (
                <>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    {([4, 3] as PlayerCount[]).map((c) => (
                      <button
                        key={c}
                        onClick={() => onUpdateSettings({ maxPlayers: c })}
                        className={`py-1.5 rounded-lg border font-bold cursor-pointer ${
                          state.settings.maxPlayers === c
                            ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                            : 'bg-black/25 border-emerald-800 text-emerald-300/70'
                        }`}
                      >
                        {c} 人局
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    {([
                      ['SPADE_3', '首局 ♠3 先手'],
                      ['CUSTOM', '自定义先手'],
                    ] as Array<[FirstPlayerMode, string]>).map(([mode, label]) => (
                      <button
                        key={mode}
                        onClick={() => onUpdateSettings({ firstPlayerMode: mode })}
                        className={`py-1.5 rounded-lg border font-bold cursor-pointer ${
                          state.settings.firstPlayerMode === mode
                            ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                            : 'bg-black/25 border-emerald-800 text-emerald-300/70'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {state.settings.firstPlayerMode === 'CUSTOM' && (
                    <div className="flex flex-wrap gap-1 text-[10px]">
                      {seats.map((_, idx) => (
                        <button
                          key={idx}
                          onClick={() => onUpdateSettings({ customFirstSeat: idx })}
                          className={`px-2 py-1 rounded-md border font-bold cursor-pointer ${
                            state.settings.customFirstSeat === idx
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-black/30 border-emerald-800 text-emerald-200/80'
                          }`}
                        >
                          {idx + 1}号先手
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-xs text-emerald-200/85 space-y-1 bg-black/25 rounded-xl p-2.5 border border-emerald-800/50">
                  <div>模式：{state.settings.maxPlayers} 人一副牌（54张）</div>
                  <div>
                    首局先手：
                    {state.settings.firstPlayerMode === 'SPADE_3'
                      ? '♠3 持有者'
                      : `${state.settings.customFirstSeat + 1}号位`}
                  </div>
                </div>
              )}
            </div>

            {/* 底部固定显眼开始按钮 */}
            <div className="pt-2">
              {isHost ? (
                <button
                  onClick={onStartGame}
                  disabled={!isFull}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:brightness-105 disabled:opacity-40 text-slate-950 font-black text-sm flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/25 transition cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {isFull
                    ? '发牌！开始黑黑尖'
                    : `差 ${state.settings.maxPlayers - state.players.length} 人（点左上方+AI）`}
                </button>
              ) : (
                <div className="w-full py-2.5 rounded-xl bg-black/35 border border-emerald-800/60 text-center text-xs text-emerald-200/85 font-semibold">
                  已入座，等待房主开始游戏...
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== 桌面端 / 竖屏端标准布局 =====
  return (
    <div className="h-full w-full felt-table overflow-y-auto p-3 sm:p-5">
      <div className="min-h-full flex items-center justify-center">
        <div className="w-full max-w-2xl bg-[#09241d]/92 backdrop-blur-md border border-amber-500/30 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden animate-float-in">
          {/* 顶栏 */}
          <div className="px-5 py-4 bg-black/30 border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-emerald-300/80">房间号</span>
                <span className="font-mono text-2xl font-black tracking-[0.2em] text-amber-300">
                  {state.roomCode}
                </span>
                <button
                  onClick={() => copyText(state.roomCode, 'code')}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-amber-200 transition cursor-pointer"
                  title="复制房间号"
                >
                  {copiedType === 'code' ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
              <div className="text-[11px] text-emerald-300/70 mt-0.5 flex items-center gap-2">
                <span>{state.settings.maxPlayers} 人局 · 1 副牌</span>
                <span>·</span>
                <span>
                  {state.settings.firstPlayerMode === 'SPADE_3'
                    ? '首局黑桃3先手'
                    : `首局自定义：${state.settings.customFirstSeat + 1}号位先手`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => copyText(inviteUrl, 'link')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-200 text-xs font-semibold transition cursor-pointer"
              >
                {copiedType === 'link' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" /> 已复制链接
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" /> 复制邀请链接
                  </>
                )}
              </button>
              {isMobile && (
                <button
                  onClick={toggleForceLandscape}
                  className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-emerald-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" /> 切横屏
                </button>
              )}
              <button
                onClick={onOpenRules}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-emerald-200 transition cursor-pointer"
                title="规则说明"
              >
                <BookOpen className="w-4 h-4" />
              </button>
              <button
                onClick={onLeaveRoom}
                className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 transition cursor-pointer"
                title="离开房间"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* 邀请地址提示 */}
            <div className="px-3.5 py-2 rounded-xl bg-black/25 border border-emerald-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-emerald-200/80">
                好友联机地址：
                <span className="font-mono text-amber-200 ml-1 break-all">{inviteUrl}</span>
              </span>
            </div>

            {/* 座位列表 */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-bold text-amber-200 flex items-center gap-1.5">
                  <Users className="w-4 h-4" />
                  牌桌座位（顺时针顺序 · {state.players.length}/{state.settings.maxPlayers}）
                </h2>
                {isHost && !isFull && (
                  <button
                    onClick={onAddAI}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-semibold transition cursor-pointer"
                  >
                    <Bot className="w-3.5 h-3.5" /> + 添加 AI 机器人
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {seats.map((player, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-2xl border flex items-center justify-between transition ${
                      player
                        ? player.seat === state.mySeat
                          ? 'bg-amber-400/12 border-amber-400/60'
                          : 'bg-black/30 border-emerald-700/60'
                        : 'bg-black/15 border-dashed border-emerald-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center font-bold shrink-0 ${
                          player
                            ? player.isAI
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                              : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                            : 'bg-emerald-950/80 text-emerald-600 border border-emerald-800'
                        }`}
                      >
                        {player ? (
                          player.isAI ? (
                            <Bot className="w-4 h-4" />
                          ) : (
                            <User className="w-4 h-4" />
                          )
                        ) : (
                          <span className="text-xs">{idx + 1}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-emerald-400/80 font-mono">
                            {idx + 1}号位
                          </span>
                          {player ? (
                            <span className="font-bold text-white truncate text-sm">{player.name}</span>
                          ) : (
                            <span className="text-emerald-500/70 text-xs">等待加入...</span>
                          )}
                          {player?.isHost && (
                            <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          )}
                        </div>
                        {player && (
                          <div className="text-[11px] text-emerald-300/70 flex items-center gap-1.5 mt-0.5">
                            <span>
                              {player.isAI ? '智能 AI' : player.seat === state.mySeat ? '你自己' : '在线真人'}
                            </span>
                            {state.settings.firstPlayerMode === 'CUSTOM' &&
                              state.settings.customFirstSeat === idx && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-semibold">
                                  首局先手
                                </span>
                              )}
                          </div>
                        )}
                      </div>
                    </div>

                    {player?.isAI && isHost && (
                      <button
                        onClick={() => onRemoveAI(player.seat)}
                        className="p-1.5 rounded-lg text-rose-300/80 hover:text-rose-200 hover:bg-rose-500/20 transition cursor-pointer"
                        title="移除此 AI"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* 房主设置区 */}
            {isHost && (
              <div className="p-3.5 rounded-2xl bg-black/25 border border-emerald-800/60 space-y-2.5">
                <div className="text-xs font-bold text-amber-300">房主开局配置</div>
                <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <span className="text-emerald-300/80 block mb-1">人数切换</span>
                    <div className="grid grid-cols-2 gap-2">
                      {([4, 3] as PlayerCount[]).map((c) => (
                        <button
                          key={c}
                          onClick={() => onUpdateSettings({ maxPlayers: c })}
                          className={`py-1.5 rounded-lg border font-semibold transition cursor-pointer ${
                            state.settings.maxPlayers === c
                              ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                              : 'bg-black/25 border-emerald-800 text-emerald-300/70'
                          }`}
                        >
                          {c} 人局
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="text-emerald-300/80 block mb-1">第一局先手方式</span>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        ['SPADE_3', '♠3 先手'],
                        ['CUSTOM', '自定义座位'],
                      ] as Array<[FirstPlayerMode, string]>).map(([mode, label]) => (
                        <button
                          key={mode}
                          onClick={() => onUpdateSettings({ firstPlayerMode: mode })}
                          className={`py-1.5 rounded-lg border font-semibold transition cursor-pointer ${
                            state.settings.firstPlayerMode === mode
                              ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                              : 'bg-black/25 border-emerald-800 text-emerald-300/70'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {state.settings.firstPlayerMode === 'CUSTOM' && (
                  <div className="text-xs">
                    <span className="text-emerald-300/80 block mb-1">指定第一局先手座位</span>
                    <div className="flex flex-wrap gap-2">
                      {seats.map((p, idx) => (
                        <button
                          key={idx}
                          onClick={() => onUpdateSettings({ customFirstSeat: idx })}
                          className={`px-3 py-1 rounded-lg border font-semibold transition cursor-pointer ${
                            state.settings.customFirstSeat === idx
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-black/30 border-emerald-800 text-emerald-200/80'
                          }`}
                        >
                          {idx + 1}号位 {p ? `(${p.name})` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 底部开始按钮 */}
            <div>
              {isHost ? (
                <button
                  onClick={onStartGame}
                  disabled={!isFull}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:brightness-105 disabled:opacity-40 text-slate-950 font-black text-base flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-current" />
                  {isFull
                    ? '发牌！开始黑黑尖'
                    : `还差 ${state.settings.maxPlayers - state.players.length} 人（可邀好友或点击“添加 AI”）`}
                </button>
              ) : (
                <div className="w-full py-3 rounded-2xl bg-black/30 border border-emerald-800/60 text-center text-sm text-emerald-200/80">
                  等待房主开始游戏...
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
