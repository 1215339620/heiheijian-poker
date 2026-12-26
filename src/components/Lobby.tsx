import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ClipboardPaste,
  Delete,
  Dices,
  DoorOpen,
  Maximize2,
  Pencil,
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

const RANDOM_NICKS = [
  '紫云牌王',
  '格凸大侠',
  '黑尖猎手',
  '安顺老手',
  '贵阳牌神',
  '黄果树侠',
  '五拾K之王',
  '苗乡牌客',
  '屯堡军师',
  '黔中雀圣',
];

export const Lobby: React.FC<LobbyProps> = ({
  connected,
  onCreateRoom,
  onJoinRoom,
  onOpenRules,
}) => {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('heiheijian_nick') || '紫云牌友';
    } catch {
      return '紫云牌友';
    }
  });
  const [maxPlayers, setMaxPlayers] = useState<PlayerCount>(4);
  const [firstPlayerMode, setFirstPlayerMode] = useState<FirstPlayerMode>('SPADE_3');
  const [roomCode, setRoomCode] = useState('');
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const [slowWake, setSlowWake] = useState(false);
  const [editingNickModal, setEditingNickModal] = useState(false);
  const [draftNick, setDraftNick] = useState('');

  const {
    isMobile,
    isCompactLandscape,
    isRotatedLandscape,
    forceLandscape,
    toggleForceLandscape,
    setSuspendRotation,
    requestNativeLandscape,
  } = useLandscape();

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
      setRoomCode(code.trim().toUpperCase().slice(0, 6));
      setTab('join');
    }
  }, []);

  // 组件卸载时确保恢复横屏状态
  useEffect(() => {
    return () => setSuspendRotation(false);
  }, [setSuspendRotation]);

  // 实体键盘输入支持（电脑端在加入房间页也可以直接敲数字）
  useEffect(() => {
    if (tab !== 'join' || editingNickModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (/^[0-9]$/.test(e.key)) {
        setRoomCode((prev) => (prev.length < 6 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        setRoomCode((prev) => prev.slice(0, -1));
      } else if (e.key === 'Enter' && connected && roomCode.trim().length >= 4) {
        onJoinRoom(roomCode.trim(), playerName.trim() || '紫云牌友');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, editingNickModal, connected, roomCode, playerName, onJoinRoom]);

  const persistName = (name: string) => {
    setPlayerName(name);
    try {
      localStorage.setItem('heiheijian_nick', name);
    } catch {
      // ignore
    }
  };

  const pickRandomNick = () => {
    const candidates = RANDOM_NICKS.filter((n) => n !== playerName);
    const next = candidates[Math.floor(Math.random() * candidates.length)] ?? '紫云牌友';
    persistName(next);
  };

  const openUprightNickEditor = () => {
    setDraftNick(playerName);
    setSuspendRotation(true);
    setEditingNickModal(true);
  };

  const closeUprightNickEditor = (save: boolean) => {
    if (save && draftNick.trim()) {
      persistName(draftNick.trim().slice(0, 14));
    }
    setEditingNickModal(false);
    setSuspendRotation(false);
  };

  const appendDigit = (d: string) => {
    setRoomCode((prev) => (prev.length < 6 ? prev + d : prev));
  };

  const backspaceDigit = () => {
    setRoomCode((prev) => prev.slice(0, -1));
  };

  const showPasteHint = (msg: string) => {
    setPasteHint(msg);
    setTimeout(() => setPasteHint(null), 2200);
  };

  const pasteRoomCode = async () => {
    try {
      const text = await navigator.clipboard.readText();
      // 自动从纯房间号、微信邀请语或完整链接中提取 6 位数字房间号
      const match = text.match(/(\d{6})/);
      if (match) {
        setRoomCode(match[1]);
        showPasteHint(`已粘贴房间号 ${match[1]}`);
      } else {
        const cleaned = text.replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 6);
        if (cleaned) {
          setRoomCode(cleaned);
          showPasteHint(`已粘贴 ${cleaned}`);
        } else {
          showPasteHint('剪贴板里没有找到房间号');
        }
      }
    } catch {
      showPasteHint('浏览器限制读取剪贴板，请直接点数字输入');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = playerName.trim() || '紫云牌友';
    if (tab === 'create') {
      onCreateRoom(cleanName, { maxPlayers, firstPlayerMode, customFirstSeat: 0 });
    } else {
      if (!roomCode.trim()) return;
      onJoinRoom(roomCode.trim(), cleanName);
    }
  };

  // 使用内置横屏数字键盘的场景：移动端或横屏加入房间（永不唤起歪掉的系统键盘）
  const useBuiltInKeypad = isMobile || isCompactLandscape;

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
              ? 'max-w-3xl grid grid-cols-12 gap-4 items-center p-3.5 rounded-2xl'
              : 'max-w-md p-6 sm:p-7 rounded-3xl'
          } bg-[#09241d]/90 backdrop-blur-md border border-amber-500/30 shadow-2xl z-10 animate-float-in`}
        >
          <div className={isCompactLandscape ? 'col-span-5 text-left pr-2' : 'text-center mb-6'}>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-semibold mb-2">
              <Sparkles className="w-3 h-3" />
              实时联机扑克
            </div>
            <h1
              className={`${
                isCompactLandscape ? 'text-2xl' : 'text-3xl sm:text-4xl'
              } font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-amber-200 via-amber-300 to-amber-500`}
            >
              紫云-黑黑A
            </h1>
            <p className="text-xs text-emerald-200/75 mt-1.5 leading-relaxed">
              暗阵营找队友 · 跟花色压牌 · 纯色510K · 双黑尖压一切
            </p>

            {/* 横屏左侧顺带放昵称控制，给右侧加入房间数字键盘留足空间 */}
            {isCompactLandscape && (
              <div className="mt-3 p-2.5 rounded-xl bg-black/30 border border-emerald-800/60">
                <div className="text-[10px] text-emerald-300/75 mb-1">当前昵称</div>
                {isRotatedLandscape ? (
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-bold text-sm text-white truncate">{playerName}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={pickRandomNick}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-amber-200 text-[11px] font-bold flex items-center gap-0.5 cursor-pointer"
                        title="随机换个昵称（免弹键盘）"
                      >
                        <Dices className="w-3 h-3" /> 换名
                      </button>
                      <button
                        type="button"
                        onClick={openUprightNickEditor}
                        className="px-2 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 text-[11px] font-bold flex items-center gap-0.5 cursor-pointer"
                        title="临时正向竖屏手打自定义昵称"
                      >
                        <Pencil className="w-3 h-3" /> 手打
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={14}
                      value={playerName}
                      onChange={(e) => persistName(e.target.value)}
                      placeholder="输入牌友昵称"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/40 border border-emerald-700/60 focus:border-amber-400 focus:outline-none text-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={pickRandomNick}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-amber-200 cursor-pointer shrink-0"
                      title="随机昵称"
                    >
                      <Dices className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={isCompactLandscape ? 'col-span-7' : ''}>
            {/* 切换创建/加入 */}
            <div
              className={`grid grid-cols-2 p-1 rounded-xl bg-black/35 border border-emerald-800/50 ${
                isCompactLandscape ? 'mb-2.5' : 'mb-5'
              }`}
            >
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
              {/* 竖屏/桌面端昵称输入框 */}
              {!isCompactLandscape && (
                <div>
                  <label className="block text-[11px] font-medium text-emerald-200/80 mb-1">
                    你的昵称
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={14}
                      value={playerName}
                      onChange={(e) => persistName(e.target.value)}
                      placeholder="输入牌友昵称"
                      className="flex-1 px-3 py-2 rounded-xl bg-black/35 border border-emerald-700/60 focus:border-amber-400 focus:outline-none text-white placeholder-emerald-500/50 text-sm"
                    />
                    <button
                      type="button"
                      onClick={pickRandomNick}
                      className="px-3 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-emerald-700/60 text-amber-200 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Dices className="w-3.5 h-3.5" /> 随机
                    </button>
                  </div>
                </div>
              )}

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
              ) : useBuiltInKeypad ? (
                /* 手机/横屏专用内置 0~9 横屏数字键盘（永不唤起歪掉的系统键盘！） */
                <div className="space-y-2">
                  {/* 6 位房间号显示槽 */}
                  <div className="grid grid-cols-6 gap-1.5">
                    {Array.from({ length: 6 }, (_, idx) => {
                      const ch = roomCode[idx] ?? '';
                      const isCursor = idx === roomCode.length;
                      return (
                        <div
                          key={idx}
                          className={`h-9 rounded-xl border flex items-center justify-center font-mono text-lg font-black transition ${
                            ch
                              ? 'bg-amber-400/15 border-amber-400 text-amber-300'
                              : isCursor
                                ? 'bg-black/45 border-amber-400/70 text-emerald-400'
                                : 'bg-black/35 border-emerald-800/70 text-emerald-700'
                          }`}
                        >
                          {ch || (isCursor ? '_' : '·')}
                        </div>
                      );
                    })}
                  </div>

                  {/* 横屏大按钮 6×2 数字键盘 */}
                  <div className="grid grid-cols-6 gap-1.5">
                    {['1', '2', '3', '4', '5'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => appendDigit(d)}
                        className="h-9 rounded-xl bg-black/45 hover:bg-white/15 active:scale-95 border border-emerald-700/60 text-white font-mono font-black text-base transition cursor-pointer"
                      >
                        {d}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={pasteRoomCode}
                      className="h-9 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/45 active:scale-95 border border-emerald-400/40 text-emerald-100 font-bold text-[11px] flex items-center justify-center gap-0.5 transition cursor-pointer"
                      title="自动粘贴剪贴板中的 6 位房间号"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" /> 粘贴
                    </button>

                    {['6', '7', '8', '9', '0'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => appendDigit(d)}
                        className="h-9 rounded-xl bg-black/45 hover:bg-white/15 active:scale-95 border border-emerald-700/60 text-white font-mono font-black text-base transition cursor-pointer"
                      >
                        {d}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={backspaceDigit}
                      className="h-9 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 active:scale-95 border border-rose-400/40 text-rose-200 font-bold text-xs flex items-center justify-center transition cursor-pointer"
                      title="退格删除"
                    >
                      <Delete className="w-4 h-4" />
                    </button>
                  </div>
                  {pasteHint && (
                    <div className="text-[11px] text-center text-amber-200/90">{pasteHint}</div>
                  )}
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
                disabled={!connected || (tab === 'join' && roomCode.trim().length < 4)}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:brightness-105 active:scale-[0.99] disabled:opacity-45 text-slate-950 font-black text-sm sm:text-base shadow-lg shadow-amber-500/20 transition cursor-pointer"
              >
                {tab === 'create' ? '创建房间，邀友开黑' : '立即加入房间'}
              </button>
            </form>

            {!isCompactLandscape && (
              <p className="text-[11px] text-center text-emerald-300/60 mt-4">
                支持好友微信联机，也可在房内一键添加 AI 机器人凑局或单人练手
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 手打自定义昵称正向弹窗（临时正向显示，确保系统中文键盘不歪，确定后瞬间切回横屏） */}
      {editingNickModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-5">
          <div className="w-full max-w-xs bg-[#0a2620] border border-amber-400/40 rounded-2xl p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-amber-300">修改昵称</h3>
              <p className="text-xs text-emerald-200/70 mt-0.5">
                已临时切换正向输入，确认后自动回到横屏
              </p>
            </div>
            <input
              type="text"
              autoFocus
              maxLength={14}
              value={draftNick}
              onChange={(e) => setDraftNick(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') closeUprightNickEditor(true);
              }}
              placeholder="输入你的昵称"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-amber-400/60 focus:outline-none text-white text-base"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => closeUprightNickEditor(false)}
                className="py-2.5 rounded-xl bg-white/10 text-emerald-100 text-sm font-bold cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => closeUprightNickEditor(true)}
                className="py-2.5 rounded-xl bg-amber-400 text-slate-950 text-sm font-black cursor-pointer"
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
