import {
  evaluateCombo,
  findLegalPlays,
  getCardPoints,
  isBlackAce,
  isBigJoker,
  isSmallJoker,
  sumCardPoints,
} from '../shared/rules.js';
import type { Card, EvaluatedCombo, PublicTeam, Team } from '../shared/types.js';

export interface AIDecisionContext {
  mySeat: number;
  myHand: Card[];
  mySecretTeam: Team;
  currentTrickCombo: EvaluatedCombo | null;
  currentTrickLeaderSeat: number | null;
  tablePointPot: number;
  /** 是否处于赢家已走完、对手压住即可让本轮桌面分作废的尾墩阶段 */
  isFinalTrickIntercept?: boolean;
  players: Array<{
    seat: number;
    cardCount: number;
    publicTeam: PublicTeam;
  }>;
}

/**
 * 智能 AI 决策：返回要出的牌 ID 列表，返回 null 表示 PASS（过）。
 * 严格遵守暗阵营信息边界：只看自己的手牌与桌面上已公开的信息，绝不偷看未亮明身份。
 */
export function chooseAIMove(ctx: AIDecisionContext): string[] | null {
  const {
    myHand,
    currentTrickCombo,
    currentTrickLeaderSeat,
    tablePointPot,
    isFinalTrickIntercept,
    players,
    mySecretTeam,
  } = ctx;
  const legalPlays = findLegalPlays(myHand, currentTrickCombo);
  if (legalPlays.length === 0) return null;

  // 尾墩拦截阶段：对方已经全员走完且本轮桌上有分，只要能压住就果断出牌拦截（让这笔分作废，不给赢家）
  if (isFinalTrickIntercept && tablePointPot > 0) {
    return legalPlays[0].cards.map((c) => c.id);
  }

  // 若有一手牌可以直接出完，立刻出！
  const finishingPlay = legalPlays.find((p) => p.cards.length === myHand.length);
  if (finishingPlay) {
    return finishingPlay.cards.map((c) => c.id);
  }

  // ===== 自由领出 =====
  if (!currentTrickCombo) {
    return chooseLeadMove(myHand, legalPlays);
  }

  // ===== 跟牌压制 =====
  const leader = players.find((p) => p.seat === currentTrickLeaderSeat);
  const leaderIsKnownTeammate =
    leader !== undefined &&
    leader.publicTeam !== 'UNKNOWN' &&
    leader.publicTeam === mySecretTeam;

  const leaderIsDangerouslyLow = leader !== undefined && leader.cardCount <= 2;

  // 如果当前牌权已经在已知队友手里，且不是自己马上要赢完，让队友收分/出牌
  if (leaderIsKnownTeammate && myHand.length > 2) {
    return null;
  }

  // 评估本轮是否值得拼大牌/炸弹
  const potIsRich = tablePointPot >= 15;
  const potHasPoints = tablePointPot >= 5;
  const urgentStop = !leaderIsKnownTeammate && leaderIsDangerouslyLow;
  const iAmCloseToWin = myHand.length <= 4;

  // 给每个合法压牌打分（越高越倾向出）
  let bestPlay: EvaluatedCombo | null = null;
  let bestScore = -Infinity;

  for (const play of legalPlays) {
    let score = 0;

    // 1. 牌型成本：普通跟牌成本低，高级炸弹成本高
    if (play.bombTier === 0) {
      score += 40;
      const c = play.cards[0];
      if (play.type === 'SINGLE') {
        if (isBlackAce(c)) {
          // 尽量藏黑尖，除非分池丰厚/快赢了/拦截关键对手
          score -= myHand.length > 6 && !potIsRich && !urgentStop ? 55 : 15;
        } else if (isSmallJoker(c) || isBigJoker(c)) {
          score -= potHasPoints || urgentStop || iAmCloseToWin ? 8 : 26;
        } else {
          // 普通牌优先出小牌
          score -= (play.primaryRank - 4) * 1.6;
        }
      } else {
        // 对子：顺手脱手 2 张不错
        score += 6 - (play.primaryRank - 4) * 1.2;
      }
    } else {
      // 炸弹成本按等级递增
      const bombCostByTier = [0, 22, 34, 46, 56, 66, 76, 95];
      score -= bombCostByTier[play.bombTier] ?? 50;

      // 三个3 / 四个3 炸弹不占别的牌型，成本略低
      if ((play.type === 'TRIPLE' || play.type === 'FOUR_OF_A_KIND') && play.primaryRank === 3) {
        score += 10;
      }
    }

    // 2. 如果这手牌能帮自己直接变成“剩1手单/对/炸弹”，大加分
    const remaining = myHand.length - play.cards.length;
    if (remaining > 0 && remaining <= 4) {
      const restCards = myHand.filter((c) => !play.cards.some((p) => p.id === c.id));
      if (evaluateCombo(restCards) !== null) {
        score += 85; // 下一手就能直接走完！
      }
    }

    // 3. 桌面分池价值激励
    if (potHasPoints) {
      score += tablePointPot * 1.6;
    }

    // 4. 避免往别人可能接走的牌池里白送分牌（除非用炸弹/王/黑尖大概率能拿下）
    const playPoints = sumCardPoints(play.cards);
    if (playPoints > 0 && play.bombTier === 0) {
      score -= playPoints * 0.6;
    }

    // 5. 阻止对手跑牌
    if (urgentStop) {
      score += 48;
    }

    // 6. 自己快跑完时更积极
    if (iAmCloseToWin) {
      score += 24;
    }

    if (score > bestScore) {
      bestScore = score;
      bestPlay = play;
    }
  }

  // 如果最佳选择得分仍为负（代价太大），选择 PASS
  if (!bestPlay || bestScore < -5) {
    return null;
  }

  return bestPlay.cards.map((c) => c.id);
}

function chooseLeadMove(myHand: Card[], legalPlays: EvaluatedCombo[]): string[] {
  // 领出策略：优先出不含分、非黑尖、非王的小对子或小单张，保留炸弹和黑尖
  let best = legalPlays[0];
  let bestScore = -Infinity;

  for (const play of legalPlays) {
    let score = 0;

    // 如果出完这手后，剩下的牌正好一手能出完，极力优先出炸弹/大牌抢权再走完！
    const restCards = myHand.filter((c) => !play.cards.some((p) => p.id === c.id));
    if (restCards.length > 0 && evaluateCombo(restCards) !== null) {
      // 优先出大牌或炸弹确保没人压，然后直接走完
      score += 100 + play.bombTier * 15 + play.primaryRank;
    } else if (play.bombTier === 0) {
      if (play.type === 'PAIR') {
        score += 46 - (play.primaryRank - 4) * 2.2;
      } else {
        const c = play.cards[0];
        if (isBlackAce(c)) {
          score -= 45;
        } else if (isSmallJoker(c) || isBigJoker(c)) {
          score -= 30;
        } else {
          score += 42 - (play.primaryRank - 4) * 2.4;
        }
      }
      // 领出时尽量不要直接白扔 5/10/K 分牌
      const pts = play.cards.reduce((s, c) => s + getCardPoints(c), 0);
      score -= pts * 1.4;
    } else {
      // 平时一般不直接裸甩炸弹领出（三条3/小三条在手牌少时可以考虑）
      score -= 30 + play.bombTier * 12;
      if (play.type === 'TRIPLE' && play.primaryRank <= 6 && myHand.length <= 6) {
        score += 22;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = play;
    }
  }

  return best.cards.map((c) => c.id);
}
