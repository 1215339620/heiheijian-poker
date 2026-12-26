import crypto from 'node:crypto';
import {
  canBeat,
  cardShortLabel,
  createDeck,
  evaluateCombo,
  filterInitialThrees,
  isBlackAce,
  isSpadeThree,
  shuffleDeck,
  sortHand,
  sumCardPoints,
} from '../shared/rules.js';
import type {
  Card,
  ChatBubble,
  ClientRoomState,
  DiscardedThreeRecord,
  EvaluatedCombo,
  GamePhase,
  PublicPlayerState,
  PublicTeam,
  RoomSettings,
  RoundSettlement,
  TablePlayEntry,
  Team,
} from '../shared/types.js';

export interface InternalPlayer {
  seat: number;
  id: string;
  name: string;
  isAI: boolean;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  hand: Card[];
  roundPoints: number;
  totalScore: number;
  secretTeam: Team;
  publicTeam: PublicTeam;
  revealedBlackAces: string[];
  finishOrder: number | null;
  lastAction: 'PLAY' | 'PASS' | null;
  lastPlay: EvaluatedCombo | null;
}

export class HeiHeiJianRoom {
  readonly roomCode: string;
  phase: GamePhase = 'WAITING';
  settings: RoomSettings;
  roundNumber = 0;
  players: InternalPlayer[] = [];

  currentTurnSeat = 0;
  roundStarterSeat = 0;
  nextRoundStarterSeat: number | null = null;
  currentTrickCombo: EvaluatedCombo | null = null;
  currentTrickLeaderSeat: number | null = null;
  passedSeatsSinceLastPlay = new Set<number>();
  tablePointPot = 0;
  /** 尾墩拦截状态：当某队全员走完且本轮桌上有分时，暂存胜方与最后走完者，等待剩余对手表态 */
  pendingFinishWinningTeam: Team | null = null;
  pendingFinishWinnerSeat: number | null = null;
  interceptedVoidPoints = 0;
  trickHistory: TablePlayEntry[] = [];
  discardedThrees: DiscardedThreeRecord[] = [];
  hiddenThreeBombExists = false;
  finishOrderSeats: number[] = [];
  announcement: ClientRoomState['announcement'] = null;
  settlement: RoundSettlement | null = null;
  chatBubbles: ChatBubble[] = [];

  private aiTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(roomCode: string, hostId: string, hostName: string, settings?: Partial<RoomSettings>) {
    this.roomCode = roomCode;
    this.settings = {
      maxPlayers: settings?.maxPlayers === 3 ? 3 : 4,
      firstPlayerMode: settings?.firstPlayerMode === 'CUSTOM' ? 'CUSTOM' : 'SPADE_3',
      customFirstSeat: settings?.customFirstSeat ?? 0,
    };
    this.players.push(this.createPlayer(0, hostId, hostName, false, true));
  }

  private createPlayer(
    seat: number,
    id: string,
    name: string,
    isAI: boolean,
    isHost: boolean
  ): InternalPlayer {
    return {
      seat,
      id,
      name,
      isAI,
      isHost,
      connected: true,
      ready: true,
      hand: [],
      roundPoints: 0,
      totalScore: 0,
      secretTeam: 'ORDINARY',
      publicTeam: 'UNKNOWN',
      revealedBlackAces: [],
      finishOrder: null,
      lastAction: null,
      lastPlay: null,
    };
  }

  private setAnnouncement(text: string, tone: 'info' | 'gold' | 'danger' | 'success' = 'info') {
    this.announcement = {
      id: crypto.randomUUID(),
      text,
      tone,
    };
  }

  clearTimers() {
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  scheduleAI(callback: () => void, delayMs: number) {
    this.clearTimers();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      callback();
    }, delayMs);
  }

  findPlayerById(id: string): InternalPlayer | undefined {
    return this.players.find((p) => p.id === id);
  }

  findPlayerBySeat(seat: number): InternalPlayer | undefined {
    return this.players.find((p) => p.seat === seat);
  }

  addHumanPlayer(id: string, name: string): { ok: true; player: InternalPlayer } | { ok: false; error: string } {
    const existing = this.findPlayerById(id);
    if (existing) {
      existing.connected = true;
      if (name.trim()) existing.name = name.trim().slice(0, 14);
      return { ok: true, player: existing };
    }

    if (this.phase !== 'WAITING') {
      return { ok: false, error: '牌局已经开始，无法中途加入新玩家' };
    }

    if (this.players.length >= this.settings.maxPlayers) {
      return { ok: false, error: '房间人数已满' };
    }

    const seat = this.findNextEmptySeat();
    const player = this.createPlayer(seat, id, name.trim().slice(0, 14) || `玩家${seat + 1}`, false, false);
    this.players.push(player);
    this.players.sort((a, b) => a.seat - b.seat);
    return { ok: true, player };
  }

  addAIPlayer(): { ok: true; player: InternalPlayer } | { ok: false; error: string } {
    if (this.phase !== 'WAITING') {
      return { ok: false, error: '只能在等待大厅中添加机器人' };
    }
    if (this.players.length >= this.settings.maxPlayers) {
      return { ok: false, error: '房间人数已满' };
    }
    const aiNames = ['黔灵棋圣', '花溪牌王', '遵义老手', '青岩军师', '黄果树侠'];
    const usedNames = new Set(this.players.map((p) => p.name));
    const seat = this.findNextEmptySeat();
    const name = aiNames.find((n) => !usedNames.has(n)) ?? `贵州AI-${seat + 1}`;
    const ai = this.createPlayer(seat, `ai-${crypto.randomUUID().slice(0, 8)}`, name, true, false);
    this.players.push(ai);
    this.players.sort((a, b) => a.seat - b.seat);
    return { ok: true, player: ai };
  }

  removeAIPlayer(seat: number): { ok: true } | { ok: false; error: string } {
    if (this.phase !== 'WAITING') {
      return { ok: false, error: '只能在等待大厅移除机器人' };
    }
    const idx = this.players.findIndex((p) => p.seat === seat && p.isAI);
    if (idx === -1) {
      return { ok: false, error: '未找到该位置的机器人' };
    }
    this.players.splice(idx, 1);
    return { ok: true };
  }

  removeHumanPlayer(playerId: string): boolean {
    const idx = this.players.findIndex((p) => p.id === playerId && !p.isAI);
    if (idx === -1) return false;
    const removed = this.players[idx];
    if (this.phase === 'WAITING') {
      this.players.splice(idx, 1);
      if (removed.isHost) {
        const nextHuman = this.players.find((p) => !p.isAI && p.connected) ?? this.players.find((p) => !p.isAI);
        if (nextHuman) {
          nextHuman.isHost = true;
        }
      }
      return true;
    } else {
      // 游戏进行中或结算时离开：标记断线，并在房主主动离开时顺延房主权限给其他在线真人
      removed.connected = false;
      if (removed.isHost) {
        const nextHuman = this.players.find((p) => !p.isAI && p.connected && p.id !== playerId);
        if (nextHuman) {
          removed.isHost = false;
          nextHuman.isHost = true;
        }
      }
      return false;
    }
  }

  updateSettings(requesterId: string, patch: Partial<RoomSettings>): { ok: true } | { ok: false; error: string } {
    const requester = this.findPlayerById(requesterId);
    if (!requester?.isHost) {
      return { ok: false, error: '只有房主可以修改房间设置' };
    }
    if (this.phase !== 'WAITING') {
      return { ok: false, error: '牌局开始后无法修改人数和首局设置' };
    }
    if (patch.maxPlayers !== undefined) {
      const targetMax = patch.maxPlayers === 3 ? 3 : 4;
      if (this.players.length > targetMax) {
        return { ok: false, error: `当前房间已有 ${this.players.length} 人，请先移除多余玩家或 AI` };
      }
      this.settings.maxPlayers = targetMax;
      // 修正超范围座位号
      if (this.settings.customFirstSeat >= targetMax) {
        this.settings.customFirstSeat = 0;
      }
      // 重排紧凑座位号
      this.players.forEach((p, i) => {
        p.seat = i;
      });
    }
    if (patch.firstPlayerMode !== undefined) {
      this.settings.firstPlayerMode = patch.firstPlayerMode === 'CUSTOM' ? 'CUSTOM' : 'SPADE_3';
    }
    if (patch.customFirstSeat !== undefined) {
      const seat = Math.max(0, Math.min(this.settings.maxPlayers - 1, Math.floor(patch.customFirstSeat)));
      this.settings.customFirstSeat = seat;
    }
    return { ok: true };
  }

  private findNextEmptySeat(): number {
    const used = new Set(this.players.map((p) => p.seat));
    for (let s = 0; s < this.settings.maxPlayers; s++) {
      if (!used.has(s)) return s;
    }
    return this.players.length;
  }

  hasAnyConnectedHuman(): boolean {
    return this.players.some((p) => !p.isAI && p.connected);
  }

  addChat(seat: number, text: string) {
    const p = this.findPlayerBySeat(seat);
    if (!p) return;
    const clean = text.trim().slice(0, 36);
    if (!clean) return;
    this.chatBubbles.push({
      id: crypto.randomUUID(),
      seat,
      playerName: p.name,
      text: clean,
      timestamp: Date.now(),
    });
    if (this.chatBubbles.length > 8) {
      this.chatBubbles = this.chatBubbles.slice(-8);
    }
  }

  /**
   * 开始新一局游戏（发牌、弃3、确定暗阵营与先手）
   */
  startRound(rng: () => number = Math.random): { ok: true } | { ok: false; error: string } {
    if (this.players.length !== this.settings.maxPlayers) {
      return { ok: false, error: `需要满 ${this.settings.maxPlayers} 人才能开始（可添加 AI 机器人补位）` };
    }

    this.clearTimers();
    this.roundNumber += 1;
    this.phase = 'PLAYING';
    this.settlement = null;
    this.currentTrickCombo = null;
    this.currentTrickLeaderSeat = null;
    this.passedSeatsSinceLastPlay.clear();
    this.tablePointPot = 0;
    this.pendingFinishWinningTeam = null;
    this.pendingFinishWinnerSeat = null;
    this.interceptedVoidPoints = 0;
    this.trickHistory = [];
    this.discardedThrees = [];
    this.hiddenThreeBombExists = false;
    this.finishOrderSeats = [];

    // 重置玩家本局状态
    for (const p of this.players) {
      p.hand = [];
      p.roundPoints = 0;
      p.secretTeam = 'ORDINARY';
      p.publicTeam = 'UNKNOWN';
      p.revealedBlackAces = [];
      p.finishOrder = null;
      p.lastAction = null;
      p.lastPlay = null;
    }

    const deck = shuffleDeck(createDeck(), rng);
    const n = this.settings.maxPlayers;

    // 决定发牌及本局先手
    const rawHands: Card[][] = Array.from({ length: n }, () => []);

    if (n === 3) {
      // 3人局：每人 18 张
      for (let i = 0; i < deck.length; i++) {
        rawHands[i % 3].push(deck[i]);
      }
      if (this.roundNumber === 1) {
        if (this.settings.firstPlayerMode === 'CUSTOM') {
          this.roundStarterSeat = this.settings.customFirstSeat % 3;
        } else {
          const spade3Seat = rawHands.findIndex((h) => h.some(isSpadeThree));
          this.roundStarterSeat = spade3Seat >= 0 ? spade3Seat : 0;
        }
      } else {
        this.roundStarterSeat = (this.nextRoundStarterSeat ?? 0) % 3;
      }
    } else {
      // 4人局：54 张，先手那两家（先手 + 顺时针下一家）各多 1 张（14, 14, 13, 13）
      const isRound1Spade3 = this.roundNumber === 1 && this.settings.firstPlayerMode === 'SPADE_3';
      if (isRound1Spade3) {
        // 先每人发 13 张（共 52 张）
        for (let i = 0; i < 52; i++) {
          rawHands[i % 4].push(deck[i]);
        }
        let spade3Seat = rawHands.findIndex((h) => h.some(isSpadeThree));
        if (spade3Seat >= 0) {
          // ♠3 持有者与顺时针下家多拿 1 张
          rawHands[spade3Seat].push(deck[52]);
          rawHands[(spade3Seat + 1) % 4].push(deck[53]);
        } else {
          // ♠3 在最后两张中，发给 0 号位和 1 号位，拿到 ♠3 的自然也在多拿1张的两家中
          rawHands[0].push(deck[52]);
          rawHands[1].push(deck[53]);
          spade3Seat = rawHands.findIndex((h) => h.some(isSpadeThree));
        }
        this.roundStarterSeat = spade3Seat >= 0 ? spade3Seat : 0;
      } else {
        // 自定义先手（第1局）或上一局赢家头游（第2局起）：先手与顺时针下家拿 14 张
        const starter =
          this.roundNumber === 1
            ? this.settings.customFirstSeat % 4
            : (this.nextRoundStarterSeat ?? 0) % 4;
        this.roundStarterSeat = starter;

        const dealOrder = [starter, (starter + 1) % 4, (starter + 2) % 4, (starter + 3) % 4];
        for (let i = 0; i < 54; i++) {
          rawHands[dealOrder[i % 4]].push(deck[i]);
        }
      }
    }

    // 处理 3 的亮牌弃置规则 & 分配暗阵营
    for (let seat = 0; seat < n; seat++) {
      const player = this.findPlayerBySeat(seat)!;
      const { keptHand, discardedThrees, keptThreeBomb } = filterInitialThrees(rawHands[seat]);
      player.hand = sortHand(keptHand, 'rank');
      if (discardedThrees.length > 0) {
        this.discardedThrees.push({
          seat,
          playerName: player.name,
          cards: discardedThrees,
        });
      }
      if (keptThreeBomb) {
        this.hiddenThreeBombExists = true;
      }

      const hasBlackAce = player.hand.some(isBlackAce);
      player.secretTeam = hasBlackAce ? 'BLACK_ACE' : 'ORDINARY';
      player.publicTeam = 'UNKNOWN';
    }

    this.currentTurnSeat = this.roundStarterSeat;
    const starterPlayer = this.findPlayerBySeat(this.roundStarterSeat)!;
    const reason =
      this.roundNumber === 1
        ? this.settings.firstPlayerMode === 'SPADE_3'
          ? '持有 ♠3'
          : '房主指定先手'
        : '上局赢家头游';

    this.setAnnouncement(
      `第 ${this.roundNumber} 局开始！${starterPlayer.name}（${reason}）先出牌，顺时针轮转`,
      'gold'
    );

    return { ok: true };
  }

  /**
   * 玩家出牌
   */
  playCards(
    seat: number,
    cardIds: string[]
  ): { ok: true; combo: EvaluatedCombo; roundEnded: boolean } | { ok: false; error: string } {
    if (this.phase !== 'PLAYING') {
      return { ok: false, error: '当前不在出牌阶段' };
    }
    if (seat !== this.currentTurnSeat) {
      return { ok: false, error: '还没轮到你出牌' };
    }
    const player = this.findPlayerBySeat(seat);
    if (!player || player.hand.length === 0) {
      return { ok: false, error: '无效玩家或已出完手牌' };
    }

    // 查找并校验手牌
    const handMap = new Map(player.hand.map((c) => [c.id, c]));
    const selectedCards: Card[] = [];
    const seen = new Set<string>();
    for (const id of cardIds) {
      if (seen.has(id)) return { ok: false, error: '不能重复选择同一张牌' };
      const card = handMap.get(id);
      if (!card) return { ok: false, error: '所选牌不在你的手牌中' };
      seen.add(id);
      selectedCards.push(card);
    }

    const combo = evaluateCombo(selectedCards);
    if (!combo) {
      return { ok: false, error: '不合法的牌型（支持单张、对子、三条、510K、红黑尖、四条、王炸、双黑尖）' };
    }

    // 防止手里有 4 个 3 时拆出 3 个 3 导致剩下 1 张永远打不出的死牌 3
    if (combo.type === 'TRIPLE' && combo.primaryRank === 3) {
      const remainingThrees = player.hand.filter((c) => c.rank === 3 && !seen.has(c.id)).length;
      if (remainingThrees > 0) {
        return {
          ok: false,
          error: '手里有四个 3 时不能拆出三个 3（剩单张 3 无法打出），请直接出四个 3 炸弹',
        };
      }
    }

    if (!canBeat(combo, this.currentTrickCombo)) {
      if (this.currentTrickCombo?.type === 'PAIR' && combo.type === 'TRIPLE') {
        return { ok: false, error: '三条只能压单张，不能压对子！' };
      }
      if (this.currentTrickCombo?.type === 'SINGLE' && combo.type === 'SINGLE') {
        return { ok: false, error: '单张需按同花色压大（小王压黑、大王压红、黑尖通吃但黑尖间不能互压）' };
      }
      if (this.currentTrickCombo?.type === 'PAIR' && combo.type === 'PAIR') {
        return { ok: false, error: '对子需要完全相同的两种花色组合且点数更大才能压制' };
      }
      return { ok: false, error: '你出的牌压不过当前桌面上的牌' };
    }

    // 扣除手牌
    player.hand = player.hand.filter((c) => !seen.has(c.id));

    // 新一轮领出时清理旧的桌面展示
    if (this.currentTrickCombo === null) {
      for (const p of this.players) {
        p.lastAction = null;
        p.lastPlay = null;
      }
      this.trickHistory = [];
    }

    // 累加桌面分池 (5/10/K)
    const playedPoints = sumCardPoints(selectedCards);
    this.tablePointPot += playedPoints;

    // ===== 若当前正处于「尾墩拦截阶段」，对手成功压住了赢家的最后一手牌 =====
    // 规则：因为赢家队伍已经全部走完，这笔分既不计入赢家得分，也不计入压牌对手得分，全部作废并立刻结束结算！
    if (this.pendingFinishWinningTeam !== null) {
      player.lastAction = 'PLAY';
      player.lastPlay = combo;
      this.trickHistory.push({
        seat,
        playerName: player.name,
        combo,
        timestamp: Date.now(),
      });
      this.currentTrickCombo = combo;
      this.currentTrickLeaderSeat = seat;

      this.interceptedVoidPoints = this.tablePointPot;
      this.tablePointPot = 0;
      const winningTeam = this.pendingFinishWinningTeam;
      this.pendingFinishWinningTeam = null;
      this.pendingFinishWinnerSeat = null;
      this.finishRound(winningTeam);
      return { ok: true, combo, roundEnded: true };
    }

    this.currentTrickCombo = combo;
    this.currentTrickLeaderSeat = seat;
    this.passedSeatsSinceLastPlay.clear();
    player.lastAction = 'PLAY';
    player.lastPlay = combo;
    this.trickHistory.push({
      seat,
      playerName: player.name,
      combo,
      timestamp: Date.now(),
    });

    // 检查是否打出黑尖（公开暗阵营身份）
    const playedBlackAces = selectedCards.filter(isBlackAce);
    if (playedBlackAces.length > 0) {
      const newlyRevealed: Card[] = [];
      for (const ba of playedBlackAces) {
        if (!player.revealedBlackAces.includes(ba.id)) {
          player.revealedBlackAces.push(ba.id);
          newlyRevealed.push(ba);
        }
      }
      player.publicTeam = 'BLACK_ACE';

      if (newlyRevealed.length > 0) {
        const names = newlyRevealed.map(cardShortLabel).join(' + ');
        this.setAnnouncement(`⚡ ${player.name} 亮出 ${names}！身份揭晓：黑尖队！`, 'danger');
      }

      // 若两张黑尖均已现身，其余未亮黑尖玩家自动明示为平民队
      const totalRevealedBlackAces = this.players.reduce(
        (acc, p) => acc + p.revealedBlackAces.length,
        0
      );
      if (totalRevealedBlackAces >= 2) {
        for (const p of this.players) {
          if (p.publicTeam === 'UNKNOWN') {
            p.publicTeam = 'ORDINARY';
          }
        }
      }
    } else if (combo.bombTier >= 5) {
      this.setAnnouncement(`🔥 ${player.name} 祭出「${combo.label}」！`, 'gold');
    }

    // 检查是否出完手牌
    if (player.hand.length === 0) {
      player.finishOrder = this.finishOrderSeats.length + 1;
      this.finishOrderSeats.push(seat);

      const winnerTeam = this.checkWinningTeam();
      if (winnerTeam) {
        // 如果本轮桌上有 5/10/K 分（如最后一张是红桃5），且场上还有对手未出完牌：
        // 暂不立即结算，停留等待剩余对手表态是否能压住（压住则本轮分作废，双方均不得分）
        const activeOpponents = this.players.filter(
          (p) => p.hand.length > 0 && p.secretTeam !== winnerTeam
        );
        if (this.tablePointPot > 0 && activeOpponents.length > 0) {
          this.pendingFinishWinningTeam = winnerTeam;
          this.pendingFinishWinnerSeat = seat;
          const teamLabel = winnerTeam === 'BLACK_ACE' ? '黑尖队' : '平民队';
          this.setAnnouncement(
            `⚡ ${teamLabel}已全员走完！对手若能压住，本轮桌面 ${this.tablePointPot} 分将作废（不计入双方得分）`,
            'gold'
          );
          this.currentTurnSeat = this.getNextActiveSeat(seat);
          return { ok: true, combo, roundEnded: false };
        }

        // 本轮桌面无分，直接结束结算
        this.finishRound(winnerTeam);
        return { ok: true, combo, roundEnded: true };
      } else {
        this.setAnnouncement(`🎉 ${player.name} 出完手牌，拿下第 ${player.finishOrder} 名！`, 'success');
      }
    }

    // 顺时针轮到下一位还有手牌的玩家
    this.currentTurnSeat = this.getNextActiveSeat(seat);
    return { ok: true, combo, roundEnded: false };
  }

  /**
   * 玩家选择「过 / 不要」
   */
  pass(seat: number): { ok: true; trickCleared: boolean } | { ok: false; error: string } {
    if (this.phase !== 'PLAYING') {
      return { ok: false, error: '当前不在出牌阶段' };
    }
    if (seat !== this.currentTurnSeat) {
      return { ok: false, error: '还没轮到你操作' };
    }
    if (this.currentTrickCombo === null || this.currentTrickLeaderSeat === null) {
      return { ok: false, error: '你是本轮领出方，必须出牌，不能过' };
    }

    const player = this.findPlayerBySeat(seat)!;
    player.lastAction = 'PASS';
    player.lastPlay = null;
    this.passedSeatsSinceLastPlay.add(seat);
    this.trickHistory.push({
      seat,
      playerName: player.name,
      combo: null,
      timestamp: Date.now(),
    });

    // 判断是否除当前牌权持有者外，所有仍在局中的玩家都已 PASS
    const leaderSeat = this.currentTrickLeaderSeat;
    const activeOthers = this.players.filter(
      (p) => p.hand.length > 0 && p.seat !== leaderSeat
    );
    const allOthersPassed = activeOthers.every((p) => this.passedSeatsSinceLastPlay.has(p.seat));

    if (allOthersPassed) {
      const leader = this.findPlayerBySeat(leaderSeat)!;
      if (this.tablePointPot > 0) {
        leader.roundPoints += this.tablePointPot;
        this.setAnnouncement(`💰 ${leader.name} 赢得本轮，收走 ${this.tablePointPot} 分！`, 'gold');
      }
      this.tablePointPot = 0;
      this.currentTrickCombo = null;
      this.currentTrickLeaderSeat = null;
      this.passedSeatsSinceLastPlay.clear();
      // 清理上一轮的桌面出牌/过牌标记，避免残留到新一轮领出前
      for (const p of this.players) {
        p.lastAction = null;
        p.lastPlay = null;
      }

      // 若处于尾墩拦截阶段且所有剩余对手都过牌（无人压住），赢家保住该轮分数并立刻结算！
      if (this.pendingFinishWinningTeam !== null) {
        const winningTeam = this.pendingFinishWinningTeam;
        this.pendingFinishWinningTeam = null;
        this.pendingFinishWinnerSeat = null;
        this.finishRound(winningTeam);
        return { ok: true, trickCleared: true };
      }

      // 若牌权持有者还在局中，由他继续领出；若他已出完手牌，顺时针下一位活跃玩家接风领出
      this.currentTurnSeat =
        leader.hand.length > 0 ? leader.seat : this.getNextActiveSeat(leader.seat);
      return { ok: true, trickCleared: true };
    }

    this.currentTurnSeat = this.getNextActiveSeat(seat);
    return { ok: true, trickCleared: false };
  }

  private getNextActiveSeat(fromSeat: number): number {
    const n = this.settings.maxPlayers;
    for (let step = 1; step <= n; step++) {
      const candidate = (fromSeat + step) % n;
      const p = this.findPlayerBySeat(candidate);
      if (p && p.hand.length > 0) {
        return candidate;
      }
    }
    return fromSeat;
  }

  /**
   * 任意一个队伍的全员都出完牌，则该队获胜、本局立刻结束
   */
  private checkWinningTeam(): Team | null {
    const blackMembers = this.players.filter((p) => p.secretTeam === 'BLACK_ACE');
    const ordinaryMembers = this.players.filter((p) => p.secretTeam === 'ORDINARY');

    if (blackMembers.length > 0 && blackMembers.every((p) => p.hand.length === 0)) {
      return 'BLACK_ACE';
    }
    if (ordinaryMembers.length > 0 && ordinaryMembers.every((p) => p.hand.length === 0)) {
      return 'ORDINARY';
    }
    return null;
  }

  /**
   * 单局结算：
   * - 亮明所有阵营
   * - 剩余未出完玩家手中的 5/10/K 作废不算分
   * - 比较跑牌胜方抓分 vs 负方抓分，进行抵消计算
   * - 设定下一局先手为本局赢家中先出完牌的玩家
   */
  private finishRound(winningTeam: Team) {
    this.clearTimers();
    this.phase = 'ROUND_END';

    // 亮明所有人身份
    for (const p of this.players) {
      p.publicTeam = p.secretTeam;
    }

    const blackPlayers = this.players.filter((p) => p.secretTeam === 'BLACK_ACE');
    const ordinaryPlayers = this.players.filter((p) => p.secretTeam === 'ORDINARY');

    const blackAceCapturedPoints = blackPlayers.reduce((sum, p) => sum + p.roundPoints, 0);
    const ordinaryCapturedPoints = ordinaryPlayers.reduce((sum, p) => sum + p.roundPoints, 0);
    const remainingHandVoidPoints = this.players.reduce((sum, p) => sum + sumCardPoints(p.hand), 0);
    const voidedPoints = remainingHandVoidPoints + this.interceptedVoidPoints;

    const winningTeamCaptured =
      winningTeam === 'BLACK_ACE' ? blackAceCapturedPoints : ordinaryCapturedPoints;
    const losingTeamCaptured =
      winningTeam === 'BLACK_ACE' ? ordinaryCapturedPoints : blackAceCapturedPoints;

    const rawPointDiff = winningTeamCaptured - losingTeamCaptured;
    const wasOffset = rawPointDiff <= 0;
    const netScoreValue = wasOffset ? 0 : rawPointDiff;

    const winners = winningTeam === 'BLACK_ACE' ? blackPlayers : ordinaryPlayers;
    const losers = winningTeam === 'BLACK_ACE' ? ordinaryPlayers : blackPlayers;

    // 零和积分结算（2v2 为 +net/-net；1v3 或 1v2 独打方按对手人数倍率结算）
    const deltaBySeat = new Map<number, number>();
    if (netScoreValue === 0) {
      for (const p of this.players) deltaBySeat.set(p.seat, 0);
    } else if (winners.length === losers.length) {
      for (const p of winners) deltaBySeat.set(p.seat, netScoreValue);
      for (const p of losers) deltaBySeat.set(p.seat, -netScoreValue);
    } else if (winners.length === 1) {
      deltaBySeat.set(winners[0].seat, netScoreValue * losers.length);
      for (const p of losers) deltaBySeat.set(p.seat, -netScoreValue);
    } else if (losers.length === 1) {
      for (const p of winners) deltaBySeat.set(p.seat, netScoreValue);
      deltaBySeat.set(losers[0].seat, -netScoreValue * winners.length);
    } else {
      // 通用兜底
      for (const p of winners) deltaBySeat.set(p.seat, netScoreValue);
      for (const p of losers) deltaBySeat.set(p.seat, -netScoreValue);
    }

    const playerResults = this.players.map((p) => {
      const scoreDelta = deltaBySeat.get(p.seat) ?? 0;
      p.totalScore += scoreDelta;
      return {
        seat: p.seat,
        name: p.name,
        team: p.secretTeam,
        capturedPoints: p.roundPoints,
        remainingCards: [...p.hand],
        voidedHandPoints: sumCardPoints(p.hand),
        scoreDelta,
        totalScore: p.totalScore,
        finishOrder: p.finishOrder,
      };
    });

    // 下一局先手：本局赢家中先出完牌的玩家
    const nextFirstSeat =
      this.finishOrderSeats.find(
        (s) => this.findPlayerBySeat(s)?.secretTeam === winningTeam
      ) ?? winners[0].seat;
    this.nextRoundStarterSeat = nextFirstSeat;

    this.settlement = {
      roundNumber: this.roundNumber,
      winningTeam,
      blackAceSeats: blackPlayers.map((p) => p.seat),
      ordinarySeats: ordinaryPlayers.map((p) => p.seat),
      isSoloBlackAce: blackPlayers.length === 1,
      finishOrderSeats: [...this.finishOrderSeats],
      blackAceCapturedPoints,
      ordinaryCapturedPoints,
      voidedPoints,
      interceptedVoidPoints: this.interceptedVoidPoints,
      winningTeamCaptured,
      losingTeamCaptured,
      rawPointDiff,
      wasOffset,
      netScoreValue,
      playerResults,
      nextFirstSeat,
    };

    const teamLabel = winningTeam === 'BLACK_ACE' ? '黑尖队' : '平民队';
    if (wasOffset) {
      this.setAnnouncement(
        `🏁 ${teamLabel}先走完牌，但抓分（${winningTeamCaptured} vs ${losingTeamCaptured}）被对方抵消，本局净得分 0`,
        'info'
      );
    } else {
      this.setAnnouncement(
        `🏆 ${teamLabel}纯获胜！抓分 ${winningTeamCaptured} : ${losingTeamCaptured}，净赢 ${netScoreValue} 分！`,
        'success'
      );
    }
  }

  /**
   * 构造发给某个具体玩家的防作弊视角状态：
   * - 仅包含自己的手牌与自己的阵营
   * - 其他玩家未亮明黑尖前 publicTeam 一律为 'UNKNOWN'
   */
  toClientState(viewerId: string): ClientRoomState {
    const viewer = this.findPlayerById(viewerId);
    const mySeat = viewer ? viewer.seat : 0;

    const publicPlayers: PublicPlayerState[] = this.players.map((p) => ({
      seat: p.seat,
      id: p.id,
      name: p.name,
      isAI: p.isAI,
      isHost: p.isHost,
      connected: p.connected,
      ready: p.ready,
      cardCount: p.hand.length,
      roundPoints: p.roundPoints,
      totalScore: p.totalScore,
      publicTeam: p.publicTeam,
      revealedBlackAces: [...p.revealedBlackAces],
      finishOrder: p.finishOrder,
      lastAction: p.lastAction,
      lastPlay: p.lastPlay,
    }));

    return {
      roomCode: this.roomCode,
      phase: this.phase,
      settings: { ...this.settings },
      roundNumber: this.roundNumber,
      mySeat,
      myId: viewerId,
      myHand: viewer ? [...viewer.hand] : [],
      myKnownTeam: this.phase === 'WAITING' ? null : (viewer?.secretTeam ?? null),
      players: publicPlayers,
      currentTurnSeat: this.currentTurnSeat,
      roundStarterSeat: this.roundStarterSeat,
      currentTrickCombo: this.currentTrickCombo,
      currentTrickLeaderSeat: this.currentTrickLeaderSeat,
      tablePointPot: this.tablePointPot,
      isFinalTrickIntercept: this.pendingFinishWinningTeam !== null,
      trickHistory: this.trickHistory.slice(-8),
      discardedThrees: this.discardedThrees,
      hiddenThreeBombExists: this.hiddenThreeBombExists,
      announcement: this.announcement,
      settlement: this.settlement,
      chatBubbles: this.chatBubbles.filter((b) => Date.now() - b.timestamp < 9000),
    };
  }
}
