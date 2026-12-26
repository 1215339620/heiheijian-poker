import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Clock,
  Coins,
  Copy,
  HelpCircle,
  LayoutGrid,
  Maximize2,
  Mic,
  MicOff,
  RotateCcw,
  Rows2,
  Smartphone,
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

  useEffect(() => {
    setDualRow(isMobile && !isCompactLandscape);
  }, [isMobile, isCompactLandscape]);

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

  // 新开一局时重置自定义顺序与锁组，默认回到点数排序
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

  // 定时清理超时快捷语聊气泡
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

  // 每次出牌 / 过牌播放对应音效 + 普通话报牌 + 炸弹震屏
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

  // 计算相对顺时针座位（底部=我，顺时针：左 -> 上 -> 右）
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

  // 底部手牌区与悬浮按钮区的精确固定高度偏移（彻底杜绝任何操作顶起其他玩家，且与选牌上浮/510K标签留足间距）
  const isTwoRowMobile = dualRow && handRows.length > 1;
  const actionButtonsBottom = isCompactLandscape
    ? 'bottom-[160px]'
    : isTwoRowMobile
      ? 'bottom-[232px]'
      : 'bottom-[198px]';
  const handTrayBottom = isCompactLandscape ? 'bottom-[34px]' : 'bottom-[44px]';

  return (
    <div
      className={`h-full w-full felt-table relative overflow-hidden select-none ${
        bombShake ? 'animate-bomb-shake' : ''
      }`}
    >
      {/* ===== 背景竹影暗纹 + 牌桌中央水印（纯粹装饰，零布局占用） ===== */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <svg
          className="absolute -top-6 -left-6 w-52 h-40 opacity-[0.08] text-emerald-950"
          viewBox="0 0 200 140"
          fill="currentColor"
        >
          <path d="M10 10 C60 20, 90 50, 125 90 C80 75, 45 50, 10 10 Z" />
          <path d="M40 0 C90 15, 130 35, 175 65 C120 55, 78 35, 40 0 Z" />
          <path d="M0 45 C42 52, 75 76, 102 118 C65 104, 30 82, 0 45 Z" />
        </svg>
        <svg
          className="absolute -top-6 -right-6 w-52 h-40 opacity-[0.08] text-emerald-950 scale-x-[-1]"
          viewBox="0 0 200 140"
          fill="currentColor"
        >
          <path d="M10 10 C60 20, 90 50, 125 90 C80 75, 45 50, 10 10 Z" />
          <path d="M40 0 C90 15, 130 35, 175 65 C120 55, 78 35, 40 0 Z" />
        </svg>

        {/* 中央水印 */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 text-center ${
            isCompactLandscape ? 'top-[36%]' : 'top-[38%]'
          }`}
        >
          <div
            className={`${
              isCompactLandscape ? 'text-4xl' : 'text-5xl sm:text-6xl'
            } font-black tracking-[0.18em] text-[#041813]/45 whitespace-nowrap`}
          >
            紫云·黑黑A
          </div>
          <div className="text-[11px] tracking-[0.25em] text-emerald-100/20 font-semibold mt-0.5">
            第 {state.roundNumber} 局 · ↻ 顺时针
          </div>
        </div>
      </div>

      {/* ===== 顶左悬浮工具（退出 + 房号 + 规则） ===== */}
      <div className="absolute top-2 left-2.5 z-30 flex items-center gap-1.5">
        <button
          onClick={onLeaveRoom}
          className="w-8 h-8 rounded-full bg-[#061b16]/75 hover:bg-[#061b16]/95 border border-emerald-400/25 text-emerald-100 flex items-center justify-center shadow transition cursor-pointer"
          title="退出房间"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <button
          onClick={copyRoomCode}
          className="h-8 px-2.5 rounded-full bg-[#061b16]/75 hover:bg-[#061b16]/95 border border-emerald-400/25 text-xs font-mono text-amber-200 flex items-center gap-1.5 shadow transition cursor-pointer"
          title="点击复制房间号"
        >
          <span>房号 {state.roomCode}</span>
          {copiedCode ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3 h-3 opacity-65" />
          )}
        </button>

        <button
          onClick={onOpenRules}
          className="w-8 h-8 rounded-full bg-[#061b16]/75 hover:bg-[#061b16]/95 border border-emerald-400/25 text-amber-200 flex items-center justify-center shadow transition cursor-pointer"
          title="规则速查"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
      </div>

      {/* ===== 顶右悬浮工具（开声 + 音效 + 语音 + 全屏 + 横竖切换） ===== */}
      <div className="absolute top-2 right-2.5 z-30 flex items-center gap-1.5">
        {!audioUnlocked && !sfxMuted && (
          <button
            onClick={() => {
              soundFx.unlock();
              soundFx.playSelect();
            }}
            className="h-8 px-2.5 rounded-full bg-amber-400 text-slate-950 font-extrabold text-[11px] animate-pulse shadow cursor-pointer"
            title="点击激活手机声音"
          >
            🔊开声
          </button>
        )}

        <button
          onClick={toggleSfxMute}
          className="w-8 h-8 rounded-full bg-[#061b16]/75 hover:bg-[#061b16]/95 border border-emerald-400/25 flex items-center justify-center shadow transition cursor-pointer"
          title={sfxMuted ? '开启音效' : '关闭音效'}
        >
          {sfxMuted ? (
            <VolumeX className="w-4 h-4 text-rose-300" />
          ) : (
            <Volume2 className="w-4 h-4 text-amber-300" />
          )}
        </button>

        <button
          onClick={toggleVoiceMute}
          className="w-8 h-8 rounded-full bg-[#061b16]/75 hover:bg-[#061b16]/95 border border-emerald-400/25 flex items-center justify-center shadow transition cursor-pointer"
          title={voiceMuted ? '开启报牌语音' : '关闭报牌语音'}
        >
          {voiceMuted ? (
            <MicOff className="w-4 h-4 text-rose-300" />
          ) : (
            <Mic className="w-4 h-4 text-emerald-300" />
          )}
        </button>

        {isMobile && (
          <>
            <button
              onClick={requestNativeLandscape}
              className="w-8 h-8 rounded-full bg-[#061b16]/75 hover:bg-[#061b16]/95 border border-emerald-400/25 text-emerald-100 flex items-center justify-center shadow transition cursor-pointer"
              title="全屏横屏"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={toggleForceLandscape}
              className="h-8 px-2 rounded-full bg-[#061b16]/75 hover:bg-[#061b16]/95 border border-emerald-400/25 text-emerald-100 text-[10px] font-bold flex items-center gap-0.5 shadow transition cursor-pointer"
              title="切换横屏/竖屏"
            >
              <Smartphone className="w-3 h-3" />
              <span>{forceLandscape ? '竖' : '横'}</span>
            </button>
          </>
        )}
      </div>

      {/* ===== 固定锚定：顶家（4人局） ===== */}
      {relativeOpponents.top && (
        <div className={`absolute left-1/2 -translate-x-1/2 z-20 ${isCompactLandscape ? 'top-1' : 'top-1.5'}`}>
          <OpponentChip
            player={relativeOpponents.top}
            isActive={
              state.phase === 'PLAYING' && state.currentTurnSeat === relativeOpponents.top.seat
            }
            chatText={latestChatBySeat.get(relativeOpponents.top.seat)}
            position="top"
            compact={isCompactLandscape}
          />
        </div>
      )}

      {/* ===== 固定锚定：左家（永不被底部牌顶起） ===== */}
      {relativeOpponents.left && (
        <div
          className={`absolute left-2.5 z-20 -translate-y-1/2 ${
            isCompactLandscape ? 'top-[31%]' : 'top-[34%]'
          }`}
        >
          <OpponentChip
            player={relativeOpponents.left}
            isActive={
              state.phase === 'PLAYING' && state.currentTurnSeat === relativeOpponents.left.seat
            }
            chatText={latestChatBySeat.get(relativeOpponents.left.seat)}
            position="left"
            compact={isCompactLandscape}
          />
        </div>
      )}

      {/* ===== 固定锚定：右家（永不被底部牌顶起） ===== */}
      {relativeOpponents.right && (
        <div
          className={`absolute right-2.5 z-20 -translate-y-1/2 ${
            isCompactLandscape ? 'top-[31%]' : 'top-[34%]'
          }`}
        >
          <OpponentChip
            player={relativeOpponents.right}
            isActive={
              state.phase === 'PLAYING' && state.currentTurnSeat === relativeOpponents.right.seat
            }
            chatText={latestChatBySeat.get(relativeOpponents.right.seat)}
            position="right"
            compact={isCompactLandscape}
          />
        </div>
      )}

      {/* ===== 固定锚定：中央开阔出牌区 + 分池 + 亮3/公告浮标 ===== */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 z-10 flex flex-col items-center pointer-events-none ${
          isCompactLandscape
            ? relativeOpponents.top
              ? 'top-[44px]'
              : 'top-[18px]'
            : 'top-[13%] sm:top-[15%]'
        }`}
      >
        {/* 分池金胶囊 + 尾墩拦截/系统公告（同行并排，不额外增高挤占下方按钮空间） */}
        <div className="flex items-center justify-center gap-1.5 flex-nowrap max-w-[460px] sm:max-w-[560px]">
          <div
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-extrabold border shadow shrink-0 transition-all ${
              state.tablePointPot > 0
                ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 border-amber-100 shadow-amber-500/30'
                : 'bg-[#061b16]/65 text-amber-200/85 border-amber-400/30'
            }`}
          >
            <Coins className="w-3.5 h-3.5" />
            本轮分池 {state.tablePointPot}分
          </div>

          {state.isFinalTrickIntercept ? (
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-500/90 text-white border border-rose-200 animate-pulse shadow shrink-0">
              尾墩拦截：压住则此分作废！
            </span>
          ) : state.announcement ? (
            <span
              key={state.announcement.id}
              className="px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold bg-[#061b16]/72 border border-emerald-400/25 text-emerald-100/95 truncate max-w-[230px] sm:max-w-[340px] animate-float-in"
            >
              {state.announcement.text}
            </span>
          ) : state.discardedThrees.length > 0 && !state.currentTrickCombo ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#061b16]/60 border border-emerald-400/20 text-emerald-200/80 truncate max-w-[230px] sm:max-w-[340px]">
              亮3:{' '}
              {state.discardedThrees
                .map((d) => `${d.playerName}(${d.cards.map(cardShortLabel).join('')})`)
                .join(' ')}
            </span>
          ) : null}
        </div>

        {/* 当前桌面最大牌 */}
        {state.currentTrickCombo ? (
          <div className={`${isCompactLandscape ? 'mt-1' : 'mt-2'} flex flex-col items-center animate-float-in`}>
            <div className="flex items-center justify-center -space-x-2.5 sm:-space-x-2">
              {state.currentTrickCombo.cards.map((card) => (
                <PlayingCard
                  key={card.id}
                  card={card}
                  size={isCompactLandscape ? 'sm' : 'md'}
                />
              ))}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shadow ${
                  state.currentTrickCombo.bombTier >= 5
                    ? 'bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950'
                    : state.currentTrickCombo.bombTier >= 1
                      ? 'bg-rose-500/90 text-white'
                      : 'bg-[#061b16]/80 text-amber-200 border border-amber-400/35'
                }`}
              >
                {state.currentTrickCombo.label}
              </span>
              <span className="text-[11px] text-emerald-100/85 font-semibold drop-shadow">
                {state.players.find((p) => p.seat === state.currentTrickLeaderSeat)?.name}
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-4 text-xs sm:text-sm font-bold text-emerald-100/70 drop-shadow">
            {state.phase === 'PLAYING'
              ? isMyTurn
                ? '轮到你自由领出！'
                : `等待 ${state.players.find((p) => p.seat === state.currentTurnSeat)?.name} 领出...`
              : '本局已结束'}
          </div>
        )}
      </div>

      {/* ===== 固定锚定：悬浮出牌大按钮区（独立绝对层，绝不顶起对手） ===== */}
      {state.phase === 'PLAYING' && me.cardCount > 0 && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 z-30 flex flex-col items-center ${actionButtonsBottom}`}
        >
          {/* 悬浮选中牌型提示 / 插牌指引 / 我的语聊气泡 */}
          <div
            className={`absolute ${
              isCompactLandscape ? '-top-6' : '-top-7'
            } left-1/2 -translate-x-1/2 flex items-center gap-1.5 whitespace-nowrap`}
          >
            {latestChatBySeat.get(state.mySeat) && (
              <span className="px-2.5 py-0.5 rounded-full bg-white text-slate-900 text-[11px] font-bold shadow animate-float-in">
                💬 {latestChatBySeat.get(state.mySeat)}
              </span>
            )}
            {insertMode && selectedIds.length > 0 ? (
              <span className="px-3 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold shadow flex items-center gap-1.5">
                👇 点击手牌间 ▼ 插入这 {selectedIds.length} 张牌
                <button
                  type="button"
                  onClick={() => setInsertMode(false)}
                  className="px-1.5 py-0.5 rounded bg-slate-950/20 hover:bg-slate-950/35 text-[10px] cursor-pointer"
                >
                  取消
                </button>
              </span>
            ) : (
              selectedCards.length > 0 && (
                <span
                  className={`px-3 py-0.5 rounded-full text-[11px] font-bold border shadow ${
                    !selectedCombo || isInvalidSplitFourThrees
                      ? 'bg-rose-950/90 border-rose-400/60 text-rose-200'
                      : canPlaySelected
                        ? 'bg-emerald-900/90 border-emerald-400 text-emerald-100'
                        : 'bg-[#061b16]/90 border-amber-400/60 text-amber-200'
                  }`}
                >
                  {!selectedCombo
                    ? '不合法牌型（无顺子/连对/三带）'
                    : isInvalidSplitFourThrees
                      ? '有四个3时不能拆出三个3，请直接出四个3'
                      : !isMyTurn
                        ? `已选：${selectedCombo.label}`
                        : canPlaySelected
                          ? `✓ ${selectedCombo.label}`
                          : `✗ ${selectedCombo.label} · 压不过`}
                </span>
              )
            )}
          </div>

          {/* 三颗欢乐斗地主风光泽大胶囊按钮 */}
          {isMyTurn && (
            <div className="flex items-center gap-2.5 sm:gap-3.5 animate-float-in">
              <button
                onClick={onPass}
                disabled={!state.currentTrickCombo}
                className={`${
                  isCompactLandscape
                    ? 'min-w-[88px] h-9 px-4 text-sm'
                    : 'min-w-[104px] h-10 px-5 text-sm sm:text-base'
                } rounded-full btn-gloss-slate text-white font-black tracking-wide active:scale-95 disabled:opacity-40 transition cursor-pointer`}
              >
                不要 / 过
              </button>

              <button
                onClick={handleHint}
                disabled={legalHints.length === 0}
                className={`${
                  isCompactLandscape
                    ? 'min-w-[78px] h-9 px-4 text-sm'
                    : 'min-w-[94px] h-10 px-5 text-sm sm:text-base'
                } rounded-full btn-gloss-green text-white font-black tracking-wide active:scale-95 disabled:opacity-40 transition cursor-pointer`}
              >
                提示{legalHints.length > 0 ? `(${legalHints.length})` : ''}
              </button>

              <button
                onClick={handlePlay}
                disabled={!canPlaySelected}
                className={`${
                  isCompactLandscape
                    ? 'min-w-[88px] h-9 px-5 text-sm'
                    : 'min-w-[104px] h-10 px-6 text-sm sm:text-base'
                } rounded-full btn-gloss-gold text-white font-black tracking-wide active:scale-95 disabled:opacity-40 transition cursor-pointer drop-shadow`}
              >
                出牌
              </button>

              {selectedIds.length > 0 && (
                <button
                  onClick={() => setSelectedIds([])}
                  className="w-8 h-8 rounded-full bg-[#061b16]/80 hover:bg-[#061b16] border border-emerald-400/30 text-emerald-100 flex items-center justify-center active:scale-95 transition cursor-pointer"
                  title="重选"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===== 固定锚定：我的手牌大扇面（切换 510K/点数 基线 0 像素位移！） ===== */}
      <div
        className={`absolute inset-x-0 z-20 ${handTrayBottom} overflow-x-auto overflow-y-visible`}
      >
        {displayedHand.length > 0 ? (
          <div
            className={`flex flex-col items-center gap-1.5 ${
              isCompactLandscape ? 'pt-5 pb-0.5 px-2' : 'pt-6 pb-1 px-3'
            } min-w-fit`}
          >
            {handRows.map((rowSegments, rowIdx) => {
              const rowFirstIndex = rowSegments[0]?.startIndex ?? 0;
              const lastSeg = rowSegments[rowSegments.length - 1];
              const rowEndIndex = lastSeg
                ? lastSeg.startIndex + lastSeg.cards.length
                : displayedHand.length;
              const cardSize = isCompactLandscape
                ? insertMode
                  ? 'sm'
                  : 'landscape'
                : isTwoRowMobile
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
                  : isTwoRowMobile
                    ? '-space-x-5'
                    : '-space-x-6 sm:-space-x-7';

              return (
                <div
                  key={rowIdx}
                  className={`flex items-end justify-center ${
                    isCompactLandscape
                      ? 'flex-nowrap gap-x-2 min-w-fit'
                      : 'flex-wrap gap-y-5 gap-x-2.5 max-w-full'
                  }`}
                >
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
                        className="relative flex items-end shrink-0"
                      >
                        {/* 绝对悬浮分组标签：完全不占用纵向文档流，切换 510K 绝不把牌或对手顶高！ */}
                        {group && (
                          <div
                            className={`absolute ${
                              isCompactLandscape ? '-top-[18px]' : '-top-5'
                            } left-1/2 -translate-x-1/2 flex items-center gap-0.5 z-30 whitespace-nowrap`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectGroup(group)}
                              className={`px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black shadow transition cursor-pointer ${
                                groupSelected
                                  ? 'bg-amber-400 text-slate-950'
                                  : group.bombTier >= 5
                                    ? 'bg-gradient-to-r from-amber-400/90 to-amber-500/90 text-slate-950'
                                    : group.bombTier >= 1
                                      ? 'bg-amber-500/35 border border-amber-300/60 text-amber-100 backdrop-blur-sm'
                                      : 'bg-[#061b16]/85 border border-emerald-300/35 text-emerald-100'
                              }`}
                              title="点击一键选中/取消整组"
                            >
                              {group.label}
                            </button>
                            {group.isCustom && (
                              <button
                                type="button"
                                onClick={() => handleDissolveCustomGroup(group.id)}
                                className="w-4 h-4 rounded-full bg-[#061b16]/90 hover:bg-rose-500 text-emerald-200 hover:text-white flex items-center justify-center transition cursor-pointer"
                                title="解除此分组"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        )}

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
          <div className="text-sm text-amber-200 font-extrabold py-8 text-center drop-shadow">
            🎉 你的手牌已全部出完！等待牌局结算...
          </div>
        )}
      </div>

      {/* ===== 固定锚定：底部超薄欢乐斗地主状态与理牌栏 ===== */}
      <footer
        className={`absolute bottom-0 inset-x-0 z-30 ${
          isCompactLandscape ? 'h-[34px] px-2.5' : 'h-[42px] px-3 sm:px-5'
        } bg-gradient-to-r from-[#051612]/94 via-[#0a2921]/88 to-[#051612]/94 border-t border-amber-400/25 flex items-center justify-between gap-2`}
      >
        {/* 左侧：我的头像（微突出）+ 暗阵营 + 昵称 + 抓分 */}
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`${
              isCompactLandscape ? 'w-9 h-9 -mt-2.5' : 'w-11 h-11 -mt-3'
            } rounded-full bg-gradient-to-b from-amber-200 to-amber-500 p-0.5 shrink-0 shadow-lg ${
              isMyTurn ? 'animate-turn-glow' : ''
            }`}
          >
            <div className="w-full h-full rounded-full bg-[#0b2e26] flex items-center justify-center text-amber-200 font-black text-xs">
              我
            </div>
          </div>

          {state.myKnownTeam && (
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${
                state.myKnownTeam === 'BLACK_ACE'
                  ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                  : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
              }`}
            >
              {state.myKnownTeam === 'BLACK_ACE'
                ? myBlackAcesCount >= 2
                  ? '双黑尖独打'
                  : '黑尖队(暗)'
                : '平民队'}
            </span>
          )}

          <span className="text-xs font-bold text-white truncate max-w-[78px] sm:max-w-[110px]">
            {me.name}
          </span>

          <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300 shrink-0">
            <Coins className="w-3.5 h-3.5" />
            抓分 {me.roundPoints}
          </span>

          <span className="hidden md:inline text-[11px] text-emerald-200/75 shrink-0">
            总 {me.totalScore >= 0 ? `+${me.totalScore}` : me.totalScore}
          </span>
        </div>

        {/* 右侧：理牌分段 + 手动插牌 + 聊天 */}
        <div className="flex items-center gap-1.5 shrink-0 relative">
          {displayedHand.length > 0 && (
            <>
              <div className="flex items-center bg-[#04120e]/80 border border-emerald-400/25 rounded-full p-0.5">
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
                    className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold transition cursor-pointer ${
                      sortMode === mode
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-emerald-200/75 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center bg-[#04120e]/80 border border-emerald-400/25 rounded-full p-0.5">
                <button
                  onClick={handleMoveLeft}
                  disabled={selectedIds.length === 0}
                  className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold text-amber-200 hover:bg-white/10 disabled:opacity-35 transition cursor-pointer"
                >
                  置左
                </button>
                <button
                  onClick={() => {
                    soundFx.playSelect();
                    setInsertMode((v) => !v);
                  }}
                  disabled={selectedIds.length === 0}
                  className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold transition cursor-pointer disabled:opacity-35 ${
                    insertMode ? 'bg-amber-400 text-slate-950' : 'text-amber-200 hover:bg-white/10'
                  }`}
                >
                  {insertMode ? '取消' : '插牌'}
                </button>
                <button
                  onClick={handleLockGroup}
                  disabled={selectedIds.length < 2}
                  className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold text-emerald-200 hover:bg-white/10 disabled:opacity-35 transition cursor-pointer"
                >
                  成组
                </button>
              </div>
            </>
          )}

          {!isCompactLandscape && isMobile && (
            <button
              onClick={() => {
                soundFx.playSelect();
                setDualRow((v) => !v);
              }}
              className="p-1.5 rounded-full bg-[#04120e]/80 border border-emerald-400/25 text-emerald-100 cursor-pointer"
              title="切换双排/单排"
            >
              {dualRow ? <Rows2 className="w-3.5 h-3.5" /> : <LayoutGrid className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            onClick={() => setShowChatMenu((v) => !v)}
            className="px-3 py-1 rounded-full btn-gloss-green text-white text-[11px] font-black shadow active:scale-95 transition cursor-pointer"
          >
            聊天
          </button>

          {showChatMenu && (
            <div className="absolute bottom-10 right-0 w-52 bg-[#08241d]/96 border border-amber-400/40 rounded-2xl shadow-2xl p-1.5 space-y-0.5 z-40 animate-float-in">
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
      </footer>

      {/* ===== 欢乐斗地主风结算弹窗 ===== */}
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

// ===== 插牌空位按钮 =====
const InsertSlotButton: React.FC<{ onClick: () => void; label?: string }> = ({
  onClick,
  label,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="self-center mx-0.5 px-1 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 font-black text-[10px] leading-none shadow-md shadow-amber-500/30 flex flex-col items-center justify-center gap-0.5 shrink-0 transition cursor-pointer z-30"
    title="点此将选中牌插入这个位置"
  >
    <span>▼</span>
    {label && <span className="text-[8px]">{label}</span>}
  </button>
);

// ===== 欢乐斗地主风固定坐标对手组件（不随底部手牌变化而移动） =====
interface OpponentChipProps {
  player: PublicPlayerState;
  isActive: boolean;
  chatText?: string;
  position: 'top' | 'left' | 'right';
  compact?: boolean;
}

const OpponentChip: React.FC<OpponentChipProps> = ({
  player,
  isActive,
  chatText,
  position,
  compact = false,
}) => {
  const teamBadge =
    player.publicTeam === 'BLACK_ACE'
      ? { text: '♠♣黑尖队', cls: 'bg-amber-400/25 text-amber-200 border-amber-300/60' }
      : player.publicTeam === 'ORDINARY'
        ? { text: '平民队', cls: 'bg-emerald-500/25 text-emerald-200 border-emerald-300/50' }
        : { text: '?暗阵营', cls: 'bg-[#041410]/80 text-amber-200/80 border-amber-300/30' };

  const avatar = (
    <div
      className={`${compact ? 'w-7 h-7' : 'w-9 h-9 sm:w-10 sm:h-10'} rounded-full p-0.5 shrink-0 ${
        isActive
          ? 'bg-gradient-to-b from-amber-200 to-amber-500 animate-turn-glow'
          : 'bg-gradient-to-b from-emerald-200/75 to-emerald-600/60'
      }`}
    >
      <div className="w-full h-full rounded-full bg-[#0b2e26] flex items-center justify-center text-emerald-100">
        {player.isAI ? (
          <Bot className={compact ? 'w-3.5 h-3.5 text-cyan-300' : 'w-4 h-4 text-cyan-300'} />
        ) : (
          <User className={compact ? 'w-3.5 h-3.5 text-amber-200' : 'w-4 h-4 text-amber-200'} />
        )}
      </div>
    </div>
  );

  const cardCounter = (
    <div
      className={`${
        compact ? 'w-5 h-7 text-[10px]' : 'w-6 h-8 text-[11px]'
      } rounded-md bg-gradient-to-b from-emerald-500 to-emerald-800 border border-amber-200/60 shadow flex items-center justify-center font-black text-white shrink-0`}
      title={`剩余 ${player.cardCount} 张`}
    >
      {player.cardCount}
    </div>
  );

  const actionIndicator = (
    <div className="flex items-center gap-1.5 shrink-0">
      {isActive && (
        <div className="w-7 h-7 rounded-full bg-gradient-to-b from-amber-300 to-orange-500 border-2 border-amber-100 shadow flex items-center justify-center text-slate-950 animate-pulse">
          <Clock className="w-3.5 h-3.5" />
        </div>
      )}
      {player.lastAction === 'PASS' && (
        <span className="px-2.5 py-1 rounded-full bg-white/95 text-slate-800 text-[11px] font-extrabold shadow">
          不出
        </span>
      )}
      {player.lastAction === 'PLAY' && player.lastPlay && (
        compact && position === 'top' ? (
          <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-100 text-[10px] font-bold shadow whitespace-nowrap">
            {player.lastPlay.cards.map(cardShortLabel).join(' ')}
          </span>
        ) : (
          <div className="flex -space-x-3.5 opacity-95">
            {player.lastPlay.cards.map((c) => (
              <PlayingCard key={c.id} card={c} size="xs" />
            ))}
          </div>
        )
      )}
      {player.finishOrder && (
        <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black shadow">
          第{player.finishOrder}名
        </span>
      )}
    </div>
  );

  const infoBlock = (
    <div className={`min-w-0 ${position === 'right' ? 'text-right' : 'text-left'}`}>
      <div className="text-xs font-bold text-white truncate max-w-[74px] sm:max-w-[92px]">
        {player.name}
        {!player.connected && !player.isAI && (
          <span className="text-[9px] text-rose-300 ml-0.5">(离)</span>
        )}
      </div>
      <div
        className={`flex items-center gap-1 mt-0.5 ${
          position === 'right' ? 'justify-end' : 'justify-start'
        }`}
      >
        <span className="text-[10px] font-extrabold text-amber-300">{player.roundPoints}分</span>
        <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold border ${teamBadge.cls}`}>
          {teamBadge.text}
        </span>
      </div>
    </div>
  );

  return (
    <div
      className={`flex items-center gap-2 relative ${
        position === 'right' ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {/* 快捷语聊气泡 */}
      {chatText && (
        <div
          className={`absolute ${
            position === 'top'
              ? 'top-full mt-1 left-1/2 -translate-x-1/2'
              : position === 'left'
                ? '-top-7 left-0'
                : '-top-7 right-0'
          } px-2.5 py-0.5 rounded-full bg-white text-slate-900 text-[11px] font-bold shadow-lg whitespace-nowrap z-40 animate-float-in`}
        >
          {chatText}
        </div>
      )}

      {/* 玩家半透明胶囊主体 */}
      <div
        className={`flex items-center ${compact ? 'gap-1.5 px-1.5 py-0.5' : 'gap-2 px-2 py-1'} rounded-full bg-[#061c17]/80 border backdrop-blur-sm shadow-lg ${
          isActive ? 'border-amber-300/80' : 'border-emerald-400/25'
        } ${position === 'right' ? 'flex-row-reverse' : 'flex-row'}`}
      >
        {avatar}
        {infoBlock}
        {cardCounter}
      </div>

      {/* 向牌桌内侧展开的动作标识（不出 / 思考闹钟 / 出的小牌） */}
      {actionIndicator}
    </div>
  );
};
