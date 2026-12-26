export type Suit = 'spades' | 'clubs' | 'hearts' | 'diamonds' | 'joker';

/**
 * 3..10: 3..10
 * 11: J, 12: Q, 13: K, 14: A, 15: 2
 * 16: Small Joker (小王 - 黑色), 17: Big Joker (大王 - 红色)
 */
export type Rank = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17;

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export type ComboType =
  | 'SINGLE'
  | 'PAIR'
  | 'TRIPLE'           // Bomb Tier 1: 只能压单张 & 更小三条，不能压对子
  | 'MIXED_510K'       // Bomb Tier 2: 杂色 5-10-K
  | 'RED_BLACK_ACE'    // Bomb Tier 3: 一红尖 + 一黑尖
  | 'FOUR_OF_A_KIND'   // Bomb Tier 4: 四条炸弹
  | 'JOKER_BOMB'       // Bomb Tier 5: 大小王炸
  | 'PURE_510K'        // Bomb Tier 6: 纯色 5-10-K (♠ > ♣ > ♥ > ♦)
  | 'DOUBLE_BLACK_ACE';// Bomb Tier 7: 双黑尖 / 两黑一红尖 / 四张尖（全场最大）

export interface EvaluatedCombo {
  type: ComboType;
  cards: Card[];
  /** 0 = 非炸弹(单张/对子), 1..7 = 炸弹等级 */
  bombTier: number;
  /** 用于同牌型比较的主点数 (SINGLE/PAIR/TRIPLE/FOUR_OF_A_KIND) */
  primaryRank: number;
  /** 单张花色或纯色510K花色 */
  suit?: Suit;
  /** 纯色510K花色权重: ♠=4, ♣=3, ♥=2, ♦=1 */
  suitPower?: number;
  /** 对子双花色组合键，例如 "clubs+spades" */
  suitComboKey?: string;
  /** 中文展示名称 */
  label: string;
}

export type Team = 'BLACK_ACE' | 'ORDINARY';
export type PublicTeam = Team | 'UNKNOWN';
export type PlayerCount = 3 | 4;
export type FirstPlayerMode = 'SPADE_3' | 'CUSTOM';

export interface RoomSettings {
  maxPlayers: PlayerCount;
  firstPlayerMode: FirstPlayerMode;
  /** 当 firstPlayerMode === 'CUSTOM' 时，第一局指定先手座位号 (0..maxPlayers-1) */
  customFirstSeat: number;
}

export interface DiscardedThreeRecord {
  seat: number;
  playerName: string;
  cards: Card[];
}

export interface TablePlayEntry {
  seat: number;
  playerName: string;
  combo: EvaluatedCombo | null; // null 表示 PASS（过）
  timestamp: number;
}

export interface PublicPlayerState {
  seat: number;
  id: string;
  name: string;
  isAI: boolean;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  cardCount: number;
  /** 本局已抓到的 5/10/K 分数 */
  roundPoints: number;
  /** 多局累计总积分 */
  totalScore: number;
  /** 公开阵营（未亮出黑尖前对他人显示 UNKNOWN；结算时全亮） */
  publicTeam: PublicTeam;
  /** 已经打出的黑尖牌 ID 列表 */
  revealedBlackAces: string[];
  /** 出完牌的名次 (1 = 头游, null = 尚未出完) */
  finishOrder: number | null;
  /** 最近一次在本轮的动作 */
  lastAction: 'PLAY' | 'PASS' | null;
  /** 最近一次出的牌（方便牌桌各自面前展示） */
  lastPlay: EvaluatedCombo | null;
}

export interface RoundSettlement {
  roundNumber: number;
  winningTeam: Team;
  blackAceSeats: number[];
  ordinarySeats: number[];
  isSoloBlackAce: boolean;
  finishOrderSeats: number[];
  blackAceCapturedPoints: number;
  ordinaryCapturedPoints: number;
  voidedPoints: number;
  /** 尾墩被对手压住而作废的桌面分（双方均不得分） */
  interceptedVoidPoints: number;
  winningTeamCaptured: number;
  losingTeamCaptured: number;
  /** 胜方抓分 - 负方抓分 */
  rawPointDiff: number;
  /** 是否被对方的抓分抵消（胜方抓分 <= 负方抓分） */
  wasOffset: boolean;
  /** 抵消后净得分值（若被抵消则为 0） */
  netScoreValue: number;
  /** 每位玩家本局积分变化与新总分 */
  playerResults: Array<{
    seat: number;
    name: string;
    team: Team;
    capturedPoints: number;
    remainingCards: Card[];
    voidedHandPoints: number;
    scoreDelta: number;
    totalScore: number;
    finishOrder: number | null;
  }>;
  nextFirstSeat: number;
}

export interface ChatBubble {
  id: string;
  seat: number;
  playerName: string;
  text: string;
  timestamp: number;
}

export type GamePhase = 'WAITING' | 'PLAYING' | 'ROUND_END';

export interface ClientRoomState {
  roomCode: string;
  phase: GamePhase;
  settings: RoomSettings;
  roundNumber: number;
  mySeat: number;
  myId: string;
  /** 仅发给当前玩家自己的手牌 */
  myHand: Card[];
  /** 当前玩家自己是否持有黑尖（仅自己可见） */
  myKnownTeam: Team | null;
  players: PublicPlayerState[];
  /** 当前轮到谁出牌 (0..maxPlayers-1) */
  currentTurnSeat: number;
  /** 本局首发先手座位 */
  roundStarterSeat: number;
  /** 当前牌桌上需要压制的牌型 (null 表示自由出牌) */
  currentTrickCombo: EvaluatedCombo | null;
  /** 当前牌桌最大牌的打出者座位 */
  currentTrickLeaderSeat: number | null;
  /** 当前这一轮牌桌上累计的 5/10/K 分池 */
  tablePointPot: number;
  /** 是否正处于「赢家已全员走完、等待对手决定是否压住尾墩分」阶段 */
  isFinalTrickIntercept: boolean;
  /** 当前轮次出牌记录 */
  trickHistory: TablePlayEntry[];
  /** 开局亮牌弃掉的 3 记录 */
  discardedThrees: DiscardedThreeRecord[];
  /** 是否有玩家暗留了三个/四个 3（不透露是谁） */
  hiddenThreeBombExists: boolean;
  /** 最近一次重要广播（如身份揭晓、收分提示） */
  announcement: {
    id: string;
    text: string;
    tone: 'info' | 'gold' | 'danger' | 'success';
  } | null;
  /** 本局结算结果 (phase === 'ROUND_END' 时存在) */
  settlement: RoundSettlement | null;
  /** 最近快捷语聊气泡 */
  chatBubbles: ChatBubble[];
}

// ===== WebSocket 消息协议 =====

export type ClientMessage =
  | { type: 'CREATE_ROOM'; playerName: string; settings?: Partial<RoomSettings> }
  | { type: 'JOIN_ROOM'; roomCode: string; playerName: string; playerId?: string }
  | { type: 'RECONNECT'; roomCode: string; playerId: string }
  | { type: 'UPDATE_SETTINGS'; settings: Partial<RoomSettings> }
  | { type: 'ADD_AI' }
  | { type: 'REMOVE_AI'; seat: number }
  | { type: 'START_GAME' }
  | { type: 'NEXT_ROUND' }
  | { type: 'PLAY_CARDS'; cardIds: string[] }
  | { type: 'PASS' }
  | { type: 'SEND_CHAT'; text: string }
  | { type: 'LEAVE_ROOM' };

export type ServerMessage =
  | { type: 'ROOM_STATE'; state: ClientRoomState }
  | { type: 'ERROR'; message: string }
  | { type: 'ROOM_LEFT' };
