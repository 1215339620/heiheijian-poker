import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftToLine,
  BookOpen,
  Bot,
  Check,
  Coins,
  Copy,
  Layers,
  LayoutGrid,
  Lightbulb,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  MoveHorizontal,
  RotateCcw,
  Rows2,
  Send,
  Shield,
  Smartphone,
  Sparkles,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  buildHandSegments,
  type CardGroup,
  type HandSortMode,
  insertSelectedAtSlot,
  lockSelectedAsGroup,
  moveSelectedToLeft,
  reconcileCustomGroups,
  reconcileCustomOrder,
  sortHandByCombos,
  splitSegmentsIntoRows,
} from '@shared/handSort';
import {
  canBeat,
  cardShortLabel,
  evaluateCombo,
  findLegalPlays,
  isBlackAce,
  sortHand,
} from '@shared/rules';
import type { Card, ClientRoomState, PublicPlayerState } from '@shared/types';
import { soundFx } from '../utils/sound';
import { useLandscape } from './LandscapeShell';
import { PlayingCard } from './PlayingCard';
import { SettlementModal } from './SettlementModal';

interface GameTableProps {
  state: ClientRoomState;
  onPlayCards: (cardIds: string[]) => void;
  onPass: () => void;
  onNextRound: () => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
  onOpenRules: () => void;
}

const QUICK_CHATS = [
  '要不起，过！',
  '队友在哪点？亮个相嘛！',
  '抓分抓分，莫放跑了！',
  '炸了！管不住咯！',
  '黑尖出来了，快围住！',
  '打得安逸，配合漂亮！',
];

export const GameTable: React.FC<GameTableProps> = ({
  state,
  onPlayCards,
  onPass,
  onNextRound,
  onSendChat,
  onLeaveRoom,
  onOpenRules,
}) => {
  const {
    isMobile,
    isCompactLandscape,
    forceLandscape,
    toggleForceLandscape,
    requestNativeLandscape,
    stageWidth,
  } = useLandscape();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortMode, setSortMode] = useState<HandSortMode>('rank');
  const [customOrder, setCustomOrder] = useState<string[]>([]);
  const [customGroups, setCustomGroups] = useState<CardGroup[]>([]);
  const [insertMode, setInsertMode] = useState(false);
  const [dualRow, setDualRow] = useState(() => !isCompactLandscape && isMobile);

  // 横竖屏切换时自动适配默认排布（横屏单排大扇面，竖屏双排全览）
  useEffect(() => {
    setDualRow(isMobile && !isCompactLandscape);
  }, [isMobile, isCompactLandscape]);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(() => soundFx.isUnlocked());
  const [hintIndex, setHintIndex] = useState(0);
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [bombShake, setBombShake] = useState(false);
  const [nowTs, setNowTs] = useState(() => Date.now());

  const prevAnnouncementId = useRef<string | null>(null);
  const prevTrickTimestamp = useRef<number>(0);
  const prevRoundNumber = useRef<number>(0);
  const prevIsMyTurn = useRef<boolean>(false);

  const isMyTurn = state.phase === 'PLAYING' && state.currentTurnSeat === state.mySeat;
  const me = state.players.find((p) => p.seat === state.mySeat) ?? state.players[0];

  // 计算当前手牌最终展示顺序与分组（永不丢牌、永不多牌）
  const { displayedHand, activeGroups } = useMemo(() => {
    if (sortMode === 'rank') {
      return { displayedHand: sortHand(state.myHand, 'rank'), activeGroups: [] as CardGroup[] };
    }
    if (sortMode === 'suit') {
      return { displayedHand: sortHand(state.myHand, 'suit'), activeGroups: [] as CardGroup[] };
    }
    if (sortMode === 'combo') {
      const { ordered, groups } = sortHandByCombos(state.myHand);
      return { displayedHand: ordered, activeGroups: groups };
    }
    // custom 手动插牌模式
    const reconciledIds = reconcileCustomOrder(state.myHand, customOrder);
    const byId = new Map(state.myHand.map((c) => [c.id, c]));
    const ordered = reconciledIds.map((id) => byId.get(id)).filter((c): c is Card => Boolean(c));
    const groups = reconcileCustomGroups(reconciledIds, customGroups);
    return { displayedHand: ordered, activeGroups: groups };
  }, [state.myHand, sortMode, customOrder, customGroups]);

  const handSegments = useMemo(
    () => buildHandSegments(displayedHand, activeGroups),
    [displayedHand, activeGroups]
  );

  const handRows = useMemo(
    () => splitSegmentsIntoRows(handSegments, displayedHand.length, dualRow),
    [handSegments, displayedHand.length, dualRow]
  );

  // 新开一局时重置自定义顺序与锁组
  useEffect(() => {
    if (state.phase === 'PLAYING' && state.roundNumber !== prevRoundNumber.current) {
      prevRoundNumber.current = state.roundNumber;
      setCustomOrder([]);
      setCustomGroups([]);
      setInsertMode(false);
      setSortMode((prev) => (prev === 'custom' ? 'rank' : prev));
      soundFx.playDeal();
    }
  }, [state.phase, state.roundNumber]);

  // 手牌变化时同步清理已出掉的选中牌、自定义顺序与锁组
  useEffect(() => {
    const handSet = new Set(state.myHand.map((c) => c.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => handSet.has(id));
      if (next.length === 0) setInsertMode(false);
      return next;
    });
    setCustomOrder((prev) => {
      if (prev.length === 0) return prev;
      return reconcileCustomOrder(state.myHand, prev);
    });
    setCustomGroups((prev) => {
      if (prev.length === 0) return prev;
      const validIds = reconcileCustomOrder(state.myHand, customOrder);
      return reconcileCustomGroups(validIds, prev);
    });
    setHintIndex(0);
  }, [state.myHand, state.currentTrickCombo]);

  // 监听手机端音频引擎解锁状态
  useEffect(() => {
    setAudioUnlocked(soundFx.isUnlocked());
    return soundFx.onUnlockChange((unlocked) => setAudioUnlocked(unlocked));
  }, []);

  // 定时清理超时快捷语聊气泡（6秒后自动消失，无需等待下一次广播）
  useEffect(() => {
    if (state.chatBubbles.length === 0) return;
    setNowTs(Date.now());
    const timer = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state.chatBubbles]);

  // 轮到我出牌时播放清脆提示音
  useEffect(() => {
    if (isMyTurn && !prevIsMyTurn.current) {
      soundFx.playMyTurn();
    }
    prevIsMyTurn.current = isMyTurn;
  }, [isMyTurn]);

  // 收分 & 结算音效
  useEffect(() => {
    if (state.announcement && state.announcement.id !== prevAnnouncementId.current) {
      prevAnnouncementId.current = state.announcement.id;
      if (state.announcement.text.includes('收走')) {
        soundFx.playPointSweep();
      }
    }
  }, [state.announcement]);

  useEffect(() => {
    if (state.phase === 'ROUND_END' && state.settlement) {
      if (state.settlement.wasOffset) {
        soundFx.playOffset();
      } else if (state.myKnownTeam && state.settlement.winningTeam === state.myKnownTeam) {
        soundFx.playVictory();
      } else {
        soundFx.playDefeat();
      }
    }
  }, [state.phase, state.settlement, state.myKnownTeam]);

  // 每次出牌 / 过牌播放对应斗地主风音效 + 语音播报 + 炸弹震屏
  useEffect(() => {
    const len = state.trickHistory.length;
    if (len > 0) {
      const latest = state.trickHistory[len - 1];
      if (latest.timestamp > prevTrickTimestamp.current) {
        prevTrickTimestamp.current = latest.timestamp;
        soundFx.playComboFeedback(latest.combo, latest.seat);
        if (latest.combo && latest.combo.bombTier >= 3) {
          setBombShake(true);
          setTimeout(() => setBombShake(false), 460);
        }
      }
    }
  }, [state.trickHistory]);

  const toggleSfxMute = () => {
    const nextMuted = !sfxMuted;
    soundFx.sfxMuted = nextMuted;
    setSfxMuted(nextMuted);
    if (!nextMuted) {
      soundFx.unlock();
      soundFx.playSelect();
    }
  };

  const toggleVoiceMute = () => {
    const nextMuted = !voiceMuted;
    soundFx.voiceMuted = nextMuted;
    setVoiceMuted(nextMuted);
    if (!nextMuted) {
      soundFx.unlock();
    }
  };

  // 当前选中的牌型实时评估
  const selectedCards = useMemo(() => {
    const set = new Set(selectedIds);
    return state.myHand.filter((c) => set.has(c.id));
  }, [selectedIds, state.myHand]);

  const selectedCombo = useMemo(() => evaluateCombo(selectedCards), [selectedCards]);
  const isInvalidSplitFourThrees = useMemo(() => {
    if (!selectedCombo || selectedCombo.type !== 'TRIPLE' || selectedCombo.primaryRank !== 3) {
      return false;
    }
    return state.myHand.filter((c) => c.rank === 3).length === 4;
  }, [selectedCombo, state.myHand]);

  const canPlaySelected = useMemo(() => {
    if (!isMyTurn || !selectedCombo || isInvalidSplitFourThrees) return false;
    return canBeat(selectedCombo, state.currentTrickCombo);
  }, [isMyTurn, selectedCombo, isInvalidSplitFourThrees, state.currentTrickCombo]);

  const legalHints = useMemo(() => {
    if (!isMyTurn) return [];
    return findLegalPlays(state.myHand, state.currentTrickCombo);
  }, [isMyTurn, state.myHand, state.currentTrickCombo]);

  const toggleCard = (id: string) => {
    setSelectedIds((prev) => {
      const exists = prev.includes(id);
      if (exists) {
        soundFx.playDeselect();
        const next = prev.filter((x) => x !== id);
        if (next.length === 0) setInsertMode(false);
        return next;
      } else {
        soundFx.playSelect();
        return [...prev, id];
      }
    });
  };

  const handleSelectGroup = (group: CardGroup) => {
    const allSelected = group.cardIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      soundFx.playDeselect();
      setSelectedIds((prev) => prev.filter((id) => !group.cardIds.includes(id)));
    } else {
      soundFx.playSelect();
      setSelectedIds([...group.cardIds]);
    }
    setInsertMode(false);
  };

  const handleDissolveCustomGroup = (groupId: string) => {
    soundFx.playDeselect();
    setCustomGroups((prev) => prev.filter((g) => g.id !== groupId));
  };

  const handleSwitchPresetSort = (mode: 'rank' | 'suit' | 'combo') => {
    soundFx.playSelect();
    setSortMode(mode);
    setInsertMode(false);
  };

  const handleMoveLeft = () => {
    if (selectedIds.length === 0) return;
    const baseOrder = displayedHand.map((c) => c.id);
    const nextOrder = moveSelectedToLeft(baseOrder, selectedIds);
    const nextGroups = reconcileCustomGroups(
      nextOrder,
      sortMode === 'custom' ? customGroups : []
    );
    setCustomOrder(nextOrder);
    setCustomGroups(nextGroups);
    setSortMode('custom');
    setInsertMode(false);
    setSelectedIds([]);
    soundFx.playSelect();
  };

  const handleLockGroup = () => {
    if (selectedIds.length < 2) return;
    const baseOrder = displayedHand.map((c) => c.id);
    const baseGroups = sortMode === 'custom' ? customGroups : [];
    const { nextOrder, nextGroups } = lockSelectedAsGroup(
      state.myHand,
      baseOrder,
      baseGroups,
      selectedIds
    );
    setCustomOrder(nextOrder);
    setCustomGroups(nextGroups);
    setSortMode('custom');
    setInsertMode(false);
    setSelectedIds([]);
    soundFx.playSelect();
  };

  const handleInsertAtSlot = (slotIndex: number) => {
    if (selectedIds.length === 0) {
      setInsertMode(false);
      return;
    }
    const baseOrder = displayedHand.map((c) => c.id);
    const nextOrder = insertSelectedAtSlot(baseOrder, selectedIds, slotIndex);
    const nextGroups = reconcileCustomGroups(
      nextOrder,
      sortMode === 'custom' ? customGroups : []
    );
    setCustomOrder(nextOrder);
    setCustomGroups(nextGroups);
    setSortMode('custom');
    setInsertMode(false);
    setSelectedIds([]);
    soundFx.playSingle();
  };

  const handleHint = () => {
    if (legalHints.length === 0) return;
    soundFx.playSelect();
    setInsertMode(false);
    const pick = legalHints[hintIndex % legalHints.length];
    setSelectedIds(pick.cards.map((c) => c.id));
    setHintIndex((i) => (i + 1) % legalHints.length);
  };

  const handlePlay = () => {
    if (!canPlaySelected) return;
    setInsertMode(false);
    onPlayCards(selectedIds);
    setSelectedIds([]);
  };

  // 计算相对顺时针座位映射（底部=我，顺时针：左 -> 上 -> 右）
  const relativeOpponents = useMemo(() => {
    const n = state.settings.maxPlayers;
    const getByOffset = (offset: number) =>
      state.players.find((p) => p.seat === (state.mySeat + offset) % n)!;
    if (n === 3) {
      return {
        left: getByOffset(1),
        top: null as PublicPlayerState | null,
        right: getByOffset(2),
      };
    }
    return {
      left: getByOffset(1),
      top: getByOffset(2),
      right: getByOffset(3),
    };
  }, [state.players, state.mySeat, state.settings.maxPlayers]);

  const latestChatBySeat = useMemo(() => {
    const map = new Map<number, string>();
    for (const b of state.chatBubbles) {
      if (nowTs - b.timestamp < 6500) {
        map.set(b.seat, b.text);
      }
    }
    return map;
  }, [state.chatBubbles, nowTs]);

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(state.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // ignore
    }
  };

  const myBlackAcesCount = state.myHand.filter(isBlackAce).length + me.revealedBlackAces.length;

  return (
    <div
      className={`h-full w-full felt-table flex flex-col overflow-hidden select-none relative ${
        bombShake ? 'animate-bomb-shake' : ''
      }`}
    >
      {/* ===== 顶部信息栏 ===== */}
      <header
        className={`${
          isCompactLandscape ? 'px-2.5 py-1' : 'px-3 sm:px-5 py-2'
        } bg-black/35 border-b border-amber-500/20 flex items-center justify-between gap-2 z-20 shrink-0`}
      >
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          <button
            onClick={copyRoomCode}
            className="flex items-center gap-1 px-2 py-0.5 sm:py-1 rounded-lg bg-black/40 border border-amber-500/30 text-[11px] sm:text-xs font-mono text-amber-300 hover:bg-black/60 transition cursor-pointer shrink-0"
            title="点击复制房间号"
          >
            <span>房 {state.roomCode}</span>
            {copiedCode ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3 opacity-70" />
            )}
          </button>

          <span className="text-[11px] sm:text-xs text-emerald-200/80 hidden sm:inline shrink-0">
            第{state.roundNumber}局 · ↻顺时针
          </span>

          {/* 自己暗阵营私有徽章 */}
          {state.myKnownTeam && (
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-bold border shrink-0 ${
                state.myKnownTeam === 'BLACK_ACE'
                  ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                  : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
              }`}
            >
              <Shield className="w-3 h-3" />
              {state.myKnownTeam === 'BLACK_ACE'
                ? myBlackAcesCount >= 2
                  ? '双黑尖独打'
                  : '黑尖队(暗)'
                : '平民队'}
            </span>
          )}

          {/* 横屏模式下将亮3弃牌紧凑放在顶栏中间，节省纵向空间 */}
          {isCompactLandscape && state.discardedThrees.length > 0 && (
            <span className="text-[10px] text-emerald-200/75 truncate hidden md:inline">
              亮3:{' '}
              {state.discardedThrees
                .map((d) => `${d.playerName}(${d.cards.map(cardShortLabel).join('')})`)
                .join(' ')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {!audioUnlocked && !sfxMuted && (
            <button
              onClick={() => {
                soundFx.unlock();
                soundFx.playSelect();
              }}
              className="px-2 py-0.5 sm:py-1 rounded-lg bg-amber-400 text-slate-950 font-extrabold text-[10px] sm:text-[11px] animate-pulse cursor-pointer"
              title="手机浏览器需点击激活声音"
            >
              🔊开声
            </button>
          )}
          <button
            onClick={toggleSfxMute}
            className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-200 text-xs transition cursor-pointer"
            title={sfxMuted ? '开启牌桌音效' : '关闭牌桌音效'}
          >
            {sfxMuted ? (
              <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-300" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
            )}
            <span className="hidden lg:inline">音效</span>
          </button>
          <button
            onClick={toggleVoiceMute}
            className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-200 text-xs transition cursor-pointer"
            title={voiceMuted ? '开启出牌语音' : '关闭出牌语音'}
          >
            {voiceMuted ? (
              <MicOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-300" />
            ) : (
              <Mic className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300" />
            )}
            <span className="hidden lg:inline">语音</span>
          </button>
          {isMobile && (
            <>
              <button
                onClick={requestNativeLandscape}
                className="p-1 sm:p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-200 transition cursor-pointer"
                title="全屏横屏"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={toggleForceLandscape}
                className="px-1.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-200 text-[10px] font-bold flex items-center gap-0.5 transition cursor-pointer"
                title="切换横屏/竖屏"
              >
                <Smartphone className="w-3 h-3" />
                <span>{forceLandscape ? '竖' : '横'}</span>
              </button>
            </>
          )}
          <button
            onClick={onOpenRules}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-amber-200 text-[11px] font-semibold transition cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">规则</span>
          </button>
          <button
            onClick={onLeaveRoom}
            className="p-1 sm:p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 transition cursor-pointer"
            title="退出房间"
          >
            <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      </header>

      {/* ===== 开局弃3公示 + 系统公告（非紧凑横屏显示独立行；紧凑横屏改为浮层不占高度） ===== */}
      {!isCompactLandscape && (
        <div className="px-3 pt-1.5 flex flex-wrap items-center justify-center gap-2 z-10 shrink-0">
          {state.discardedThrees.length > 0 && (
            <div className="px-2.5 py-1 rounded-full bg-black/35 border border-emerald-700/50 text-[11px] text-emerald-200/85 flex items-center gap-1.5 flex-wrap">
              <span className="text-amber-300 font-semibold">亮3弃牌:</span>
              {state.discardedThrees.map((d) => (
                <span key={d.seat} className="inline-flex items-center gap-0.5">
                  {d.playerName}({d.cards.map(cardShortLabel).join('')})
                </span>
              ))}
            </div>
          )}

          {state.announcement && (
            <div
              key={state.announcement.id}
              className={`px-3 py-1 rounded-full text-xs font-semibold border animate-float-in ${
                state.announcement.tone === 'danger'
                  ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                  : state.announcement.tone === 'gold'
                    ? 'bg-amber-400/15 border-amber-400/50 text-amber-200'
                    : state.announcement.tone === 'success'
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                      : 'bg-black/40 border-emerald-700/60 text-emerald-100'
              }`}
            >
              {state.announcement.text}
            </div>
          )}
        </div>
      )}

      {/* ===== 主牌桌区域（上 / 左 / 中央出牌区 / 右） ===== */}
      <main
        className={`flex-1 min-h-0 flex flex-col justify-between ${
          isCompactLandscape ? 'px-2 py-1' : 'px-2 sm:px-5 py-2'
        } relative`}
      >
        {/* 顶家（仅4人局显示） */}
        <div
          className={`flex justify-center shrink-0 ${
            isCompactLandscape ? 'min-h-[34px]' : 'min-h-[68px]'
          }`}
        >
          {relativeOpponents.top && (
            <OpponentPanel
              player={relativeOpponents.top}
              isActive={
                state.phase === 'PLAYING' && state.currentTurnSeat === relativeOpponents.top.seat
              }
              chatText={latestChatBySeat.get(relativeOpponents.top.seat)}
              position="top"
              compact={isCompactLandscape}
            />
          )}
        </div>

        {/* 中段：左家 + 中央桌面 + 右家 */}
        <div className="flex-1 min-h-0 flex items-center justify-between gap-2 sm:gap-4 my-0.5">
          {/* 左家（顺时针下家） */}
          <div
            className={`${
              isCompactLandscape ? 'w-[126px]' : 'w-[110px] sm:w-[175px]'
            } shrink-0 flex justify-start`}
          >
            {relativeOpponents.left && (
              <OpponentPanel
                player={relativeOpponents.left}
                isActive={
                  state.phase === 'PLAYING' && state.currentTurnSeat === relativeOpponents.left.seat
                }
                chatText={latestChatBySeat.get(relativeOpponents.left.seat)}
                position="left"
                compact={isCompactLandscape}
              />
            )}
          </div>

          {/* 中央出牌 felt 区域 */}
          <div
            className={`flex-1 max-w-xl h-full ${
              isCompactLandscape ? 'max-h-[118px] rounded-[22px] p-1.5' : 'max-h-[240px] rounded-[36px] p-3 sm:p-4'
            } bg-black/20 felt-ring flex flex-col items-center justify-center relative`}
          >
            {/* 桌面分池徽章 + 尾墩拦截提示 + 横屏浮动公告 */}
            <div className="absolute top-1 left-1/2 -translate-x-1/2 flex items-center gap-1.5 max-w-[96%]">
              <div
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border shrink-0 transition-all ${
                  state.tablePointPot > 0
                    ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-lg shadow-amber-500/30 scale-105'
                    : 'bg-black/35 text-emerald-200/70 border-emerald-700/50'
                }`}
              >
                <Coins className="w-3 h-3" />
                分池：{state.tablePointPot}分
              </div>

              {state.isFinalTrickIntercept && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/85 text-white border border-rose-300 animate-pulse shrink-0">
                  尾墩拦截：压住则此分作废！
                </span>
              )}

              {isCompactLandscape && state.announcement && !state.isFinalTrickIntercept && (
                <span
                  key={state.announcement.id}
                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-black/50 border border-amber-400/35 text-amber-100 truncate max-w-[260px]"
                >
                  {state.announcement.text}
                </span>
              )}
            </div>

            {/* 当前桌面上最大牌展示 */}
            {state.currentTrickCombo ? (
              <div className={`flex flex-col items-center ${isCompactLandscape ? 'mt-4' : 'mt-5'} animate-float-in`}>
                <div className="flex items-center justify-center -space-x-3 sm:-space-x-2">
                  {state.currentTrickCombo.cards.map((card) => (
                    <PlayingCard
                      key={card.id}
                      card={card}
                      size={isCompactLandscape ? 'sm' : 'md'}
                    />
                  ))}
                </div>
                <div className={`${isCompactLandscape ? 'mt-1' : 'mt-2.5'} flex items-center gap-1.5`}>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold ${
                      state.currentTrickCombo.bombTier >= 5
                        ? 'bg-amber-400 text-slate-950'
                        : state.currentTrickCombo.bombTier >= 1
                          ? 'bg-rose-500/80 text-white'
                          : 'bg-black/45 text-amber-200 border border-amber-500/30'
                    }`}
                  >
                    {state.currentTrickCombo.label}
                  </span>
                  <span className="text-[10px] sm:text-xs text-emerald-200/80">
                    {state.players.find((p) => p.seat === state.currentTrickLeaderSeat)?.name}
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-center text-emerald-200/55 mt-3">
                {!isCompactLandscape && <Sparkles className="w-6 h-6 mx-auto mb-1 opacity-50" />}
                <div className="text-xs sm:text-sm font-semibold">
                  {state.phase === 'PLAYING'
                    ? isMyTurn
                      ? '轮到你自由领出！'
                      : `等待 ${state.players.find((p) => p.seat === state.currentTurnSeat)?.name} 领出...`
                    : '本局已结束'}
                </div>
              </div>
            )}
          </div>

          {/* 右家 */}
          <div
            className={`${
              isCompactLandscape ? 'w-[126px]' : 'w-[110px] sm:w-[175px]'
            } shrink-0 flex justify-end`}
          >
            {relativeOpponents.right && (
              <OpponentPanel
                player={relativeOpponents.right}
                isActive={
                  state.phase === 'PLAYING' && state.currentTurnSeat === relativeOpponents.right.seat
                }
                chatText={latestChatBySeat.get(relativeOpponents.right.seat)}
                position="right"
                compact={isCompactLandscape}
              />
            )}
          </div>
        </div>
      </main>

      {/* ===== 底部我的操作区与手牌 ===== */}
      <section
        className={`bg-gradient-to-t from-black/80 via-black/45 to-transparent ${
          isCompactLandscape ? 'pt-1 pb-1.5 px-2' : 'pt-2 pb-3 sm:pb-4 px-2 sm:px-5'
        } shrink-0 z-20`}
      >
        {/* 选中牌型实时预览 & 操作/理牌区 */}
        <div
          className={`max-w-5xl mx-auto flex flex-col items-center ${
            isCompactLandscape ? 'gap-1 mb-1' : 'gap-2 mb-2.5'
          }`}
        >
          {/* 选中牌型提示 / 我的语聊气泡 */}
          {(latestChatBySeat.get(state.mySeat) || selectedCards.length > 0) && (
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {latestChatBySeat.get(state.mySeat) && (
                <span className="px-2.5 py-0.5 rounded-full bg-white text-slate-900 text-[11px] font-bold shadow animate-float-in">
                  💬 {latestChatBySeat.get(state.mySeat)}
                </span>
              )}
              {selectedCards.length > 0 && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    !selectedCombo || isInvalidSplitFourThrees
                      ? 'bg-rose-950/80 border-rose-500/50 text-rose-300'
                      : canPlaySelected
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                        : 'bg-amber-950/80 border-amber-500/50 text-amber-300'
                  }`}
                >
                  {!selectedCombo
                    ? '不合法牌型（无顺子/连对/三带）'
                    : isInvalidSplitFourThrees
                      ? '有四个3时不能拆出三个3，请直接出四个3炸弹'
                      : !isMyTurn
                        ? `已选：${selectedCombo.label}`
                        : canPlaySelected
                          ? `✓ ${selectedCombo.label} · 可出牌`
                          : `✗ ${selectedCombo.label} · 压不过桌面牌`}
                </span>
              )}
            </div>
          )}

          {/* 操作按钮条（横屏单行整合：左状态+理牌，右出牌+插牌，双手拇指超顺手！） */}
          <div className="w-full flex flex-wrap items-center justify-between gap-1.5">
            {/* 左侧：我的状态条 */}
            <div
              className={`flex items-center gap-1.5 ${
                isCompactLandscape ? 'px-2 py-1 rounded-xl' : 'px-3 py-1.5 rounded-2xl'
              } border ${
                isMyTurn
                  ? 'bg-amber-400/15 border-amber-400 animate-turn-glow'
                  : 'bg-black/40 border-emerald-800/60'
              }`}
            >
              <div className="w-6 h-6 rounded-full bg-amber-400/25 border border-amber-400/50 flex items-center justify-center text-amber-200 font-bold text-[11px]">
                我
              </div>
              <div className="leading-tight">
                <div className="text-[11px] font-bold text-white flex items-center gap-1">
                  <span className="max-w-[72px] truncate">{me.name}</span>
                  {me.finishOrder && (
                    <span className="px-1 rounded bg-amber-400 text-slate-950 text-[9px]">
                      第{me.finishOrder}名
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-emerald-200/80 flex items-center gap-1.5">
                  <span>余{me.cardCount}张</span>
                  <span className="text-amber-300 font-bold">抓{me.roundPoints}分</span>
                  <span className="hidden sm:inline text-emerald-300/70">
                    总{me.totalScore >= 0 ? `+${me.totalScore}` : me.totalScore}
                  </span>
                </div>
              </div>
            </div>

            {/* 紧凑横屏时把理牌与插牌按钮直接融合到同一排中间，省出整整 40px 给手牌 */}
            {isCompactLandscape && displayedHand.length > 0 && (
              <div className="flex items-center gap-1 px-1.5 py-1 rounded-xl bg-black/35 border border-emerald-800/50">
                {(
                  [
                    ['rank', '点数'],
                    ['combo', '510K'],
                    ['suit', '花色'],
                  ] as Array<['rank' | 'combo' | 'suit', string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    onClick={() => handleSwitchPresetSort(mode)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                      sortMode === mode
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/5 text-emerald-200/80'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <span className="w-px h-3.5 bg-emerald-700/60 mx-0.5" />
                <button
                  onClick={handleMoveLeft}
                  disabled={selectedIds.length === 0}
                  className="px-1.5 py-0.5 rounded-md bg-white/8 disabled:opacity-30 text-amber-200 text-[10px] font-bold cursor-pointer"
                >
                  置左
                </button>
                <button
                  onClick={() => {
                    soundFx.playSelect();
                    setInsertMode((v) => !v);
                  }}
                  disabled={selectedIds.length === 0}
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer disabled:opacity-30 ${
                    insertMode ? 'bg-amber-400 text-slate-950' : 'bg-white/8 text-amber-200'
                  }`}
                >
                  {insertMode ? '取消' : '插牌'}
                </button>
                <button
                  onClick={handleLockGroup}
                  disabled={selectedIds.length < 2}
                  className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 disabled:opacity-30 text-emerald-100 text-[10px] font-bold cursor-pointer"
                >
                  成组
                </button>
              </div>
            )}

            {/* 中/右：出牌主控制按钮（加大触控热区，手机大拇指极易点中） */}
            {state.phase === 'PLAYING' && me.cardCount > 0 && (
              <div className="flex items-center gap-2 mx-auto sm:mx-0">
                <button
                  onClick={onPass}
                  disabled={!isMyTurn || !state.currentTrickCombo}
                  className={`${
                    isCompactLandscape
                      ? 'min-w-[74px] px-5 py-2.5 text-sm'
                      : 'min-w-[92px] px-6 py-2.5 text-sm sm:text-base'
                  } rounded-xl bg-slate-700/95 hover:bg-slate-600 active:scale-95 disabled:opacity-35 border border-slate-400/70 text-white font-extrabold shadow transition cursor-pointer`}
                >
                  过 / 不要
                </button>

                <button
                  onClick={handleHint}
                  disabled={!isMyTurn || legalHints.length === 0}
                  className={`${
                    isCompactLandscape
                      ? 'min-w-[66px] px-3.5 py-2.5 text-sm'
                      : 'min-w-[78px] px-4 py-2.5 text-sm sm:text-base'
                  } rounded-xl bg-emerald-700/90 hover:bg-emerald-600 active:scale-95 disabled:opacity-35 border border-emerald-400/50 text-white font-extrabold flex items-center justify-center gap-1 shadow transition cursor-pointer`}
                >
                  <Lightbulb className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>提示</span>
                  {isMyTurn && legalHints.length > 0 && (
                    <span className="text-[11px] opacity-85">({legalHints.length})</span>
                  )}
                </button>

                {selectedIds.length > 0 && (
                  <button
                    onClick={() => setSelectedIds([])}
                    className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 text-emerald-100 transition cursor-pointer"
                    title="清空选牌"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}

                <button
                  onClick={handlePlay}
                  disabled={!canPlaySelected}
                  className={`${
                    isCompactLandscape
                      ? 'min-w-[82px] px-5 py-2.5 text-sm'
                      : 'min-w-[96px] px-6 py-2.5 text-sm sm:text-base'
                  } rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-105 active:scale-95 disabled:opacity-35 text-slate-950 font-black flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/25 transition cursor-pointer`}
                >
                  <Send className="w-4 h-4 shrink-0" /> 出牌
                </button>
              </div>
            )}

            {/* 最右侧：快捷语聊 + 非紧凑横屏下的单双排切换 */}
            <div className="flex items-center gap-1.5 relative">
              {!isCompactLandscape && (
                <button
                  onClick={() => {
                    soundFx.playSelect();
                    setDualRow((v) => !v);
                  }}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    dualRow
                      ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                      : 'bg-black/40 hover:bg-black/60 border-emerald-700/60 text-emerald-100'
                  }`}
                  title="切换手机双排全览或单排手牌"
                >
                  {dualRow ? <Rows2 className="w-3.5 h-3.5" /> : <LayoutGrid className="w-3.5 h-3.5" />}
                  <span>{dualRow ? '双排' : '单排'}</span>
                </button>
              )}

              <button
                onClick={() => setShowChatMenu((v) => !v)}
                className={`${
                  isCompactLandscape ? 'p-1.5' : 'p-2'
                } rounded-xl bg-black/40 hover:bg-black/60 border border-emerald-700/60 text-emerald-100 transition cursor-pointer`}
                title="快捷语聊"
              >
                <MessageSquare className="w-4 h-4 text-amber-300" />
              </button>

              {showChatMenu && (
                <div className="absolute bottom-10 right-0 w-52 bg-[#0a2620] border border-amber-400/40 rounded-2xl shadow-2xl p-1.5 space-y-0.5 z-30 animate-float-in">
                  {QUICK_CHATS.map((line) => (
                    <button
                      key={line}
                      onClick={() => {
                        onSendChat(line);
                        setShowChatMenu(false);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-emerald-100 hover:bg-amber-400/20 hover:text-amber-200 transition cursor-pointer"
                    >
                      {line}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 桌面端 / 竖屏端独立理牌与自定义插牌工具条 */}
          {!isCompactLandscape && displayedHand.length > 0 && (
            <div className="w-full flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-2xl bg-black/35 border border-emerald-800/50">
              <div className="flex items-center gap-1">
                {(
                  [
                    ['rank', '点数'],
                    ['combo', '510K'],
                    ['suit', '花色'],
                  ] as Array<['rank' | 'combo' | 'suit', string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    onClick={() => handleSwitchPresetSort(mode)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      sortMode === mode
                        ? 'bg-amber-400 text-slate-950 shadow-sm'
                        : 'bg-white/5 hover:bg-white/15 text-emerald-200/80'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {sortMode === 'custom' && (
                  <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">
                    自定义
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={handleMoveLeft}
                  disabled={selectedIds.length === 0}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 disabled:opacity-35 text-amber-200 text-[11px] font-bold transition cursor-pointer"
                  title="把选中的牌一起移到最左边"
                >
                  <ArrowLeftToLine className="w-3 h-3" />
                  置左
                </button>

                <button
                  onClick={() => {
                    soundFx.playSelect();
                    setInsertMode((v) => !v);
                  }}
                  disabled={selectedIds.length === 0}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer disabled:opacity-35 ${
                    insertMode
                      ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-200'
                      : 'bg-white/8 hover:bg-white/15 text-amber-200'
                  }`}
                  title="把选中的牌插入到任意两张牌中间"
                >
                  <MoveHorizontal className="w-3 h-3" />
                  {insertMode ? '取消插牌' : '插牌'}
                </button>

                <button
                  onClick={handleLockGroup}
                  disabled={selectedIds.length < 2}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-35 border border-emerald-400/35 text-emerald-100 text-[11px] font-bold transition cursor-pointer"
                  title="把选中的 2 张以上牌锁成一组（点组标签可一键全选出牌）"
                >
                  <Layers className="w-3 h-3" />
                  成组
                </button>
              </div>
            </div>
          )}

          {/* 插牌模式指引条 */}
          {insertMode && selectedIds.length > 0 && (
            <div className="w-full px-3 py-1 rounded-xl bg-amber-400/20 border border-amber-400/60 text-amber-100 text-[11px] font-bold flex items-center justify-between gap-2 animate-float-in">
              <span>
                👇 点击任意 <b className="text-amber-300">▼</b> 空位，将选中的 {selectedIds.length} 张牌插入此处
              </span>
              <button
                onClick={() => setInsertMode(false)}
                className="px-2 py-0.5 rounded bg-black/40 text-amber-200 hover:text-white text-[10px] cursor-pointer"
              >
                取消
              </button>
            </div>
          )}
        </div>

        {/* 手牌扇区（横屏宽幅单排自适应全览 / 竖屏双排全览 + 分组标签 + ▼ 插牌；顶部留足 pt-4 防选中抬牌裁切） */}
        <div
          className={`w-full ${
            isCompactLandscape && !insertMode ? 'overflow-x-auto' : 'overflow-x-auto'
          } pb-0.5`}
        >
          {displayedHand.length > 0 ? (
            <div
              className={`flex flex-col items-center ${
                isCompactLandscape ? 'gap-1 pt-4 px-2' : 'gap-2 pt-4 px-1 sm:px-4'
              }`}
            >
              {handRows.map((rowSegments, rowIdx) => {
                const rowFirstIndex = rowSegments[0]?.startIndex ?? 0;
                const lastSeg = rowSegments[rowSegments.length - 1];
                const rowEndIndex = lastSeg
                  ? lastSeg.startIndex + lastSeg.cards.length
                  : displayedHand.length;
                const cardSize = isCompactLandscape
                  ? 'landscape'
                  : dualRow && handRows.length > 1
                    ? 'md'
                    : 'lg';
                const overlapCls = insertMode
                  ? 'gap-0.5'
                  : isCompactLandscape
                    ? displayedHand.length >= 16
                      ? stageWidth < 760
                        ? '-space-x-9'
                        : '-space-x-8'
                      : displayedHand.length >= 13
                        ? '-space-x-7'
                        : displayedHand.length >= 10
                          ? '-space-x-6'
                          : '-space-x-4'
                    : dualRow && handRows.length > 1
                      ? '-space-x-5 sm:-space-x-5'
                      : '-space-x-6 sm:-space-x-7';

                return (
                  <div
                    key={rowIdx}
                    className={`flex items-end justify-center ${
                      isCompactLandscape
                        ? 'flex-nowrap gap-x-1.5 min-w-fit'
                        : 'flex-wrap gap-y-2 gap-x-2 sm:gap-x-3 max-w-full'
                    }`}
                  >
                    {/* 行首插牌槽位 */}
                    {insertMode && (
                      <InsertSlotButton
                        onClick={() => handleInsertAtSlot(rowFirstIndex)}
                        label="最左"
                      />
                    )}

                    {rowSegments.map((seg, segIdx) => {
                      const group = seg.group;
                      const groupSelected =
                        group !== null &&
                        group.cardIds.every((id) => selectedIds.includes(id));

                      return (
                        <div
                          key={group ? group.id : `ungrouped-${rowIdx}-${segIdx}`}
                          className={`flex flex-col items-center shrink-0 ${
                            group
                              ? `px-1 pt-0.5 pb-0.5 rounded-xl border ${
                                  group.bombTier >= 5
                                    ? 'bg-amber-400/12 border-amber-400/45'
                                    : group.bombTier >= 1
                                      ? 'bg-emerald-500/12 border-emerald-400/35'
                                      : 'bg-white/5 border-white/15'
                                }`
                              : ''
                          }`}
                        >
                          {/* 分组顶部快捷全选标签 */}
                          {group && (
                            <div className="flex items-center gap-0.5 mb-0.5">
                              <button
                                type="button"
                                onClick={() => handleSelectGroup(group)}
                                className={`px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold transition cursor-pointer ${
                                  groupSelected
                                    ? 'bg-amber-400 text-slate-950 shadow'
                                    : group.bombTier >= 5
                                      ? 'bg-amber-500/25 text-amber-200 hover:bg-amber-400/40'
                                      : 'bg-black/45 text-emerald-100 hover:bg-emerald-500/30'
                                }`}
                                title="点击一键选中/取消整组牌"
                              >
                                {group.label}
                              </button>
                              {group.isCustom && (
                                <button
                                  type="button"
                                  onClick={() => handleDissolveCustomGroup(group.id)}
                                  className="p-0.5 rounded-full bg-black/40 hover:bg-rose-500/40 text-emerald-200/80 hover:text-white transition cursor-pointer"
                                  title="解除此分组"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              )}
                            </div>
                          )}

                          {/* 段内卡牌 */}
                          <div className={`flex items-end ${overlapCls}`}>
                            {seg.cards.map((card, cardIdxInSeg) => {
                              const globalIdx = seg.startIndex + cardIdxInSeg;
                              return (
                                <React.Fragment key={card.id}>
                                  <PlayingCard
                                    card={card}
                                    size={cardSize}
                                    selected={selectedIds.includes(card.id)}
                                    onClick={() => toggleCard(card.id)}
                                  />
                                  {insertMode && globalIdx + 1 < rowEndIndex && (
                                    <InsertSlotButton
                                      onClick={() => handleInsertAtSlot(globalIdx + 1)}
                                    />
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    {/* 行尾插牌槽位 */}
                    {insertMode && (
                      <InsertSlotButton
                        onClick={() => handleInsertAtSlot(rowEndIndex)}
                        label="最右"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs sm:text-sm text-amber-300 font-bold py-4 text-center">
              🎉 你的手牌已全部出完！等待队友或牌局结算...
            </div>
          )}
        </div>
      </section>

      {/* ===== 结算弹窗 ===== */}
      {state.phase === 'ROUND_END' && state.settlement && (
        <SettlementModal
          settlement={state.settlement}
          isHost={me.isHost}
          mySeat={state.mySeat}
          onNextRound={onNextRound}
          onLeaveRoom={onLeaveRoom}
        />
      )}
    </div>
  );
};

// ===== 插牌空位按钮（手机防误触点击式插入） =====
const InsertSlotButton: React.FC<{ onClick: () => void; label?: string }> = ({
  onClick,
  label,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="self-center mx-0.5 px-1.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 font-black text-[11px] leading-none shadow-md shadow-amber-500/30 flex flex-col items-center justify-center gap-0.5 shrink-0 transition cursor-pointer z-30"
    title="点此将选中牌插入这个位置"
  >
    <span>▼</span>
    {label && <span className="text-[9px]">{label}</span>}
  </button>
);

// ===== 对手座位组件 =====
interface OpponentPanelProps {
  player: PublicPlayerState;
  isActive: boolean;
  chatText?: string;
  position: 'top' | 'left' | 'right';
  compact?: boolean;
}

const OpponentPanel: React.FC<OpponentPanelProps> = ({
  player,
  isActive,
  chatText,
  position,
  compact = false,
}) => {
  const teamBadge =
    player.publicTeam === 'BLACK_ACE'
      ? { text: '♠♣黑尖', cls: 'bg-amber-400/25 text-amber-200 border-amber-400/60' }
      : player.publicTeam === 'ORDINARY'
        ? { text: '平民队', cls: 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50' }
        : { text: '?暗阵营', cls: 'bg-black/40 text-slate-300 border-slate-600/50' };

  // 横屏顶家专用超紧凑单行样式，给中央牌桌和底部手牌留足空间
  if (compact && position === 'top') {
    return (
      <div className="flex items-center gap-2 relative">
        <div
          className={`px-2.5 py-1 rounded-xl border backdrop-blur-sm flex items-center gap-2 transition-all ${
            isActive
              ? 'bg-amber-400/18 border-amber-400 animate-turn-glow'
              : 'bg-black/40 border-emerald-800/70'
          }`}
        >
          <span className="text-xs font-bold text-white max-w-[74px] truncate">{player.name}</span>
          <span className="px-1.5 py-0.5 rounded bg-white/10 text-white text-[10px] font-bold">
            {player.cardCount}张
          </span>
          <span className="text-[10px] text-amber-300 font-bold">{player.roundPoints}分</span>
          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${teamBadge.cls}`}>
            {teamBadge.text}
          </span>
          {player.finishOrder ? (
            <span className="text-[10px] font-bold text-amber-300">第{player.finishOrder}名</span>
          ) : isActive ? (
            <span className="text-[10px] font-bold text-amber-300 animate-pulse">出牌中</span>
          ) : null}
        </div>
        {player.lastAction === 'PASS' && (
          <span className="px-2 py-0.5 rounded-full bg-slate-900/80 border border-slate-600/60 text-[10px] font-bold text-slate-300">
            过
          </span>
        )}
        {player.lastAction === 'PLAY' && player.lastPlay && (
          <div className="flex -space-x-3.5 opacity-90">
            {player.lastPlay.cards.map((c) => (
              <PlayingCard key={c.id} card={c} size="xs" />
            ))}
          </div>
        )}
        {chatText && (
          <div className="px-2 py-0.5 rounded-lg bg-white text-slate-900 text-[10px] font-bold shadow max-w-[130px] truncate">
            {chatText}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col ${
        position === 'right'
          ? 'items-end'
          : position === 'left'
            ? 'items-start'
            : 'items-center'
      } gap-1 relative`}
    >
      {/* 快捷语聊气泡 */}
      {chatText && (
        <div className="px-2 py-0.5 rounded-xl bg-white text-slate-900 text-[10px] font-bold shadow-lg max-w-[135px] animate-float-in">
          {chatText}
        </div>
      )}

      {/* 玩家信息卡片 */}
      <div
        className={`${
          compact ? 'px-2 py-1.5 rounded-xl min-w-[114px]' : 'px-2.5 py-2 rounded-2xl min-w-[106px] sm:min-w-[148px]'
        } border backdrop-blur-sm transition-all ${
          isActive
            ? 'bg-amber-400/18 border-amber-400 animate-turn-glow'
            : 'bg-black/38 border-emerald-800/70'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <div
            className={`${
              compact ? 'w-6 h-6' : 'w-7 h-7 sm:w-8 sm:h-8'
            } rounded-full flex items-center justify-center shrink-0 border ${
              player.isAI
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                : 'bg-amber-400/20 border-amber-400/50 text-amber-200'
            }`}
          >
            {player.isAI ? <Bot className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-[11px] sm:text-xs font-bold text-white truncate flex items-center gap-1">
              <span>{player.name}</span>
              {!player.connected && !player.isAI && (
                <span className="text-[9px] text-rose-400">(离)</span>
              )}
            </div>
            <div className="flex items-center gap-1 mt-0.5 text-[10px]">
              <span className="px-1 py-0.5 rounded bg-white/10 text-white font-bold">
                {player.cardCount}张
              </span>
              <span className="text-amber-300 font-bold">{player.roundPoints}分</span>
            </div>
          </div>
        </div>

        <div className="mt-1 flex items-center justify-between gap-1">
          <span className={`px-1.5 py-0.5 rounded-md text-[9px] sm:text-[10px] font-bold border ${teamBadge.cls}`}>
            {teamBadge.text}
          </span>
          {player.finishOrder ? (
            <span className="text-[10px] font-bold text-amber-300">第{player.finishOrder}名</span>
          ) : isActive ? (
            <span className="text-[10px] font-bold text-amber-300 animate-pulse">
              {player.isAI ? '思考' : '出牌'}
            </span>
          ) : (
            <span className="text-[10px] text-emerald-300/60">
              总{player.totalScore >= 0 ? `+${player.totalScore}` : player.totalScore}
            </span>
          )}
        </div>
      </div>

      {/* 该玩家本轮最近动作（过 / 出的小牌预览） */}
      {player.lastAction === 'PASS' && (
        <span className="px-2 py-0.5 rounded-full bg-slate-900/80 border border-slate-600/60 text-[10px] font-bold text-slate-300">
          过 / 不要
        </span>
      )}
      {player.lastAction === 'PLAY' && player.lastPlay && (
        <div className="flex -space-x-3 opacity-90">
          {player.lastPlay.cards.map((c) => (
            <PlayingCard key={c.id} card={c} size="xs" />
          ))}
        </div>
      )}
    </div>
  );
};
