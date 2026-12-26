import type { Card, EvaluatedCombo, Rank, Suit } from './types.js';

export const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  clubs: '♣',
  hearts: '♥',
  diamonds: '♦',
  joker: '★',
};

export const SUIT_NAMES: Record<Suit, string> = {
  spades: '黑桃',
  clubs: '梅花',
  hearts: '红桃',
  diamonds: '方块',
  joker: '王',
};

/** 纯色 5-10-K 花色大小：黑桃 > 黑梅花 > 红心 > 方片 */
export const PURE_510K_SUIT_POWER: Record<Exclude<Suit, 'joker'>, number> = {
  spades: 4,
  clubs: 3,
  hearts: 2,
  diamonds: 1,
};

export const RANK_LABELS: Record<Rank, string> = {
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
  15: '2',
  16: '小王',
  17: '大王',
};

export const BLACK_SUITS: ReadonlySet<Suit> = new Set(['spades', 'clubs']);
export const RED_SUITS: ReadonlySet<Suit> = new Set(['hearts', 'diamonds']);

export function isBlackAce(card: Card): boolean {
  return card.rank === 14 && (card.suit === 'spades' || card.suit === 'clubs');
}

export function isRedAce(card: Card): boolean {
  return card.rank === 14 && (card.suit === 'hearts' || card.suit === 'diamonds');
}

export function isSmallJoker(card: Card): boolean {
  return card.suit === 'joker' && card.rank === 16;
}

export function isBigJoker(card: Card): boolean {
  return card.suit === 'joker' && card.rank === 17;
}

export function isSpadeThree(card: Card): boolean {
  return card.suit === 'spades' && card.rank === 3;
}

export function getCardPoints(card: Card): number {
  if (card.rank === 5) return 5;
  if (card.rank === 10 || card.rank === 13) return 10;
  return 0;
}

export function sumCardPoints(cards: Card[]): number {
  return cards.reduce((acc, c) => acc + getCardPoints(c), 0);
}

export function cardShortLabel(card: Card): string {
  if (card.suit === 'joker') return RANK_LABELS[card.rank];
  return `${SUIT_SYMBOLS[card.suit]}${RANK_LABELS[card.rank]}`;
}

export function createDeck(): Card[] {
  const suits: Array<Exclude<Suit, 'joker'>> = ['spades', 'clubs', 'hearts', 'diamonds'];
  const suitPrefix: Record<Exclude<Suit, 'joker'>, string> = {
    spades: 'S',
    clubs: 'C',
    hearts: 'H',
    diamonds: 'D',
  };
  const ranks: Rank[] = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  const deck: Card[] = [];

  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({ id: `${suitPrefix[suit]}-${rank}`, suit, rank });
    }
  }
  deck.push({ id: 'J-16', suit: 'joker', rank: 16 });
  deck.push({ id: 'J-17', suit: 'joker', rank: 17 });
  return deck;
}

export function shuffleDeck(deck: Card[], rng: () => number = Math.random): Card[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * 排序手牌：
 * - mode === 'rank': 黑尖最左，其次大小王，其次按点数降序（2 -> A -> K -> ... -> 4 -> 3），同点按 ♠ ♣ ♥ ♦
 * - mode === 'suit': 按花色分组（黑尖/小王/黑桃/梅花/大王/红桃/方块），每组内按大小降序
 */
export function sortHand(cards: Card[], mode: 'rank' | 'suit' = 'rank'): Card[] {
  const suitOrder: Record<Suit, number> = {
    spades: 4,
    clubs: 3,
    hearts: 2,
    diamonds: 1,
    joker: 5,
  };

  return [...cards].sort((a, b) => {
    if (mode === 'rank') {
      const aWeight = isBlackAce(a) ? 100 : a.rank;
      const bWeight = isBlackAce(b) ? 100 : b.rank;
      if (aWeight !== bWeight) return bWeight - aWeight;
      return suitOrder[b.suit] - suitOrder[a.suit];
    }

    // suit grouping mode
    const groupOrder = (c: Card): number => {
      if (isBlackAce(c)) return 7;
      if (isSmallJoker(c)) return 6;
      if (c.suit === 'spades') return 5;
      if (c.suit === 'clubs') return 4;
      if (isBigJoker(c)) return 3;
      if (c.suit === 'hearts') return 2;
      return 1; // diamonds
    };
    const ga = groupOrder(a);
    const gb = groupOrder(b);
    if (ga !== gb) return gb - ga;
    if (a.rank !== b.rank) return b.rank - a.rank;
    return suitOrder[b.suit] - suitOrder[a.suit];
  });
}

function getSuitComboKey(cards: Card[]): string {
  return cards
    .map((c) => c.suit)
    .sort()
    .join('+');
}

function formatSuitComboLabel(cards: Card[]): string {
  const order: Record<Suit, number> = { spades: 4, clubs: 3, hearts: 2, diamonds: 1, joker: 5 };
  return [...cards]
    .sort((a, b) => order[b.suit] - order[a.suit])
    .map((c) => SUIT_SYMBOLS[c.suit])
    .join('');
}

/**
 * 识别一组牌是否是合法的「黑黑尖」牌型。不合法返回 null。
 *
 * 合法牌型：
 * - 单张 (SINGLE): 任意 1 张非 3 牌
 * - 对子 (PAIR): 2 张同点数非 3 牌，且非双黑尖、非红黑尖
 * - Lv.1 三条 (TRIPLE): 3 张同点数牌（含三个3），不含两黑尖
 * - Lv.2 杂色 5-10-K (MIXED_510K): 5 + 10 + K 非同花色
 * - Lv.3 红黑尖 (RED_BLACK_ACE): 1 张红A + 1 张黑A
 * - Lv.4 四条 (FOUR_OF_A_KIND): 4 张同点数牌（含四个3；4个A归入Lv.7）
 * - Lv.5 王炸 (JOKER_BOMB): 大王 + 小王
 * - Lv.6 纯色 5-10-K (PURE_510K): 同花色 5 + 10 + K
 * - Lv.7 双黑尖 (DOUBLE_BLACK_ACE): ♠A+♣A，或 ♠A+♣A+红A，或 4张A
 */
export function evaluateCombo(cards: Card[]): EvaluatedCombo | null {
  if (!cards || cards.length === 0) return null;

  // 防重复牌
  const idSet = new Set(cards.map((c) => c.id));
  if (idSet.size !== cards.length) return null;

  const n = cards.length;

  // ===== 1 张：单张 =====
  if (n === 1) {
    const c = cards[0];
    // 3 不能作为单张出
    if (c.rank === 3) return null;

    let label: string;
    if (isBlackAce(c)) {
      label = `黑尖单张 · ${cardShortLabel(c)}`;
    } else if (isSmallJoker(c)) {
      label = '黑色最大普通单 · 小王';
    } else if (isBigJoker(c)) {
      label = '红色最大普通单 · 大王';
    } else {
      label = `${SUIT_NAMES[c.suit]}单张 · ${cardShortLabel(c)}`;
    }

    return {
      type: 'SINGLE',
      cards: [...cards],
      bombTier: 0,
      primaryRank: isBlackAce(c) ? 18 : c.rank,
      suit: c.suit,
      label,
    };
  }

  // ===== 2 张：双黑尖 / 王炸 / 红黑尖 / 普通对子 =====
  if (n === 2) {
    const [a, b] = cards;

    // Lv.7 双黑尖 (♠A + ♣A)
    if (isBlackAce(a) && isBlackAce(b)) {
      return {
        type: 'DOUBLE_BLACK_ACE',
        cards: sortHand(cards, 'rank'),
        bombTier: 7,
        primaryRank: 14,
        label: '黑黑尖 · 全场最大炸弹',
      };
    }

    // Lv.5 大小王炸
    if ((isSmallJoker(a) && isBigJoker(b)) || (isBigJoker(a) && isSmallJoker(b))) {
      return {
        type: 'JOKER_BOMB',
        cards: sortHand(cards, 'rank'),
        bombTier: 5,
        primaryRank: 17,
        label: '双王炸',
      };
    }

    // Lv.3 一红尖 + 一黑尖
    if ((isBlackAce(a) && isRedAce(b)) || (isRedAce(a) && isBlackAce(b))) {
      return {
        type: 'RED_BLACK_ACE',
        cards: sortHand(cards, 'rank'),
        bombTier: 3,
        primaryRank: 14,
        label: `红黑尖炸弹 · ${formatSuitComboLabel(cards)}A`,
      };
    }

    // 普通对子：同点数，非 3，非王
    if (a.rank === b.rank && a.rank !== 3 && a.suit !== 'joker' && b.suit !== 'joker') {
      const suitComboKey = getSuitComboKey(cards);
      return {
        type: 'PAIR',
        cards: sortHand(cards, 'rank'),
        bombTier: 0,
        primaryRank: a.rank,
        suitComboKey,
        label: `${formatSuitComboLabel(cards)}对子 · 对${RANK_LABELS[a.rank]}`,
      };
    }

    return null;
  }

  // ===== 3 张：两黑一红尖 / 纯色510K / 杂色510K / 三条 =====
  if (n === 3) {
    const allSameRank = cards.every((c) => c.rank === cards[0].rank && c.suit !== 'joker');
    if (allSameRank) {
      const blackAceCount = cards.filter(isBlackAce).length;
      // 两个黑尖 + 一个红尖 -> 与双黑尖同属最高级 Lv.7
      if (cards[0].rank === 14 && blackAceCount === 2) {
        return {
          type: 'DOUBLE_BLACK_ACE',
          cards: sortHand(cards, 'rank'),
          bombTier: 7,
          primaryRank: 14,
          label: '三尖含双黑 · 全场最大炸弹',
        };
      }
      // 普通三条（含三个3、一黑两红A）-> Lv.1 单张炸弹
      return {
        type: 'TRIPLE',
        cards: sortHand(cards, 'rank'),
        bombTier: 1,
        primaryRank: cards[0].rank,
        label: `三条炸单 · 三个${RANK_LABELS[cards[0].rank]}`,
      };
    }

    // 5-10-K 检查
    const ranks = new Set(cards.map((c) => c.rank));
    if (ranks.size === 3 && ranks.has(5) && ranks.has(10) && ranks.has(13)) {
      const sameSuit = cards.every((c) => c.suit === cards[0].suit && c.suit !== 'joker');
      if (sameSuit) {
        const suit = cards[0].suit as Exclude<Suit, 'joker'>;
        return {
          type: 'PURE_510K',
          cards: sortHand(cards, 'rank'),
          bombTier: 6,
          primaryRank: 13,
          suit,
          suitPower: PURE_510K_SUIT_POWER[suit],
          label: `纯色510K · ${SUIT_NAMES[suit]}${SUIT_SYMBOLS[suit]}`,
        };
      }
      return {
        type: 'MIXED_510K',
        cards: sortHand(cards, 'rank'),
        bombTier: 2,
        primaryRank: 13,
        label: '杂色510K',
      };
    }

    return null;
  }

  // ===== 4 张：四条炸弹（4张A含双黑尖则归入 Lv.7） =====
  if (n === 4) {
    const allSameRank = cards.every((c) => c.rank === cards[0].rank && c.suit !== 'joker');
    if (allSameRank) {
      if (cards[0].rank === 14) {
        return {
          type: 'DOUBLE_BLACK_ACE',
          cards: sortHand(cards, 'rank'),
          bombTier: 7,
          primaryRank: 14,
          label: '四尖含双黑 · 全场最大炸弹',
        };
      }
      return {
        type: 'FOUR_OF_A_KIND',
        cards: sortHand(cards, 'rank'),
        bombTier: 4,
        primaryRank: cards[0].rank,
        label: `四条炸弹 · 四个${RANK_LABELS[cards[0].rank]}`,
      };
    }
    return null;
  }

  return null;
}

/**
 * 判断单张 playCard 是否能压制单张 targetCard
 */
function canSingleBeat(playCard: Card, targetCard: Card): boolean {
  // 单张黑尖不能互压，也没有任何单张能压黑尖
  if (isBlackAce(targetCard)) {
    return false;
  }

  // 单张黑尖（♠A / ♣A）可压任意非黑尖单张（包括小王、大王及所有四花色普通牌）
  if (isBlackAce(playCard)) {
    return true;
  }

  // 目标是大王：非黑尖单张都压不了
  if (isBigJoker(targetCard)) {
    return false;
  }

  // 目标是小王：大王不能压小王（颜色不同），普通牌也压不了；仅黑尖可压（已在上面处理）
  if (isSmallJoker(targetCard)) {
    return false;
  }

  // 目标是普通黑牌（黑桃或梅花）
  if (BLACK_SUITS.has(targetCard.suit)) {
    if (isSmallJoker(playCard)) return true; // 小王可压黑桃和梅花
    if (playCard.suit === targetCard.suit && playCard.rank > targetCard.rank) {
      return true;
    }
    return false;
  }

  // 目标是普通红牌（红桃或方块）
  if (RED_SUITS.has(targetCard.suit)) {
    if (isBigJoker(playCard)) return true; // 大王可压红桃和方块
    if (playCard.suit === targetCard.suit && playCard.rank > targetCard.rank) {
      return true;
    }
    return false;
  }

  return false;
}

/**
 * 判断 play 组合是否可以合法压制 target 组合。
 * 当 target === null 时，任意合法 combo 均可自由打出。
 */
export function canBeat(play: EvaluatedCombo, target: EvaluatedCombo | null): boolean {
  if (!target) return true;

  // 没有任何牌能压制 Lv.7 双黑尖
  if (target.bombTier === 7) return false;

  // ===== 目标是单张 =====
  if (target.type === 'SINGLE') {
    if (play.type === 'SINGLE') {
      return canSingleBeat(play.cards[0], target.cards[0]);
    }
    // 任意炸弹（含 Lv.1 三条）都可以压单张
    return play.bombTier >= 1;
  }

  // ===== 目标是对子 =====
  if (target.type === 'PAIR') {
    if (play.type === 'PAIR') {
      return (
        play.suitComboKey === target.suitComboKey &&
        play.primaryRank > target.primaryRank
      );
    }
    // 三条（Lv.1）不能压对子！必须 Lv.2（杂色510K）及以上炸弹
    return play.bombTier >= 2;
  }

  // ===== 目标是炸弹 (Lv.1 .. Lv.6) =====
  if (play.bombTier === 0) return false;

  // 更高等级炸弹直接压制
  if (play.bombTier > target.bombTier) return true;
  if (play.bombTier < target.bombTier) return false;

  // 同等级炸弹比较
  switch (play.type) {
    case 'TRIPLE':
    case 'FOUR_OF_A_KIND':
      return play.primaryRank > target.primaryRank;
    case 'PURE_510K':
      return (play.suitPower ?? 0) > (target.suitPower ?? 0);
    case 'MIXED_510K':
    case 'RED_BLACK_ACE':
    case 'JOKER_BOMB':
    case 'DOUBLE_BLACK_ACE':
      return false; // 同级不可互压
    default:
      return false;
  }
}

/**
 * 清理开局手牌中的「3」：
 * - 1 张或 2 张 3 -> 亮牌弃掉（返回 discarded）
 * - 3 张或 4 张 3 -> 保留暗藏（不弃）
 */
export function filterInitialThrees(hand: Card[]): {
  keptHand: Card[];
  discardedThrees: Card[];
  keptThreeBomb: boolean;
} {
  const threes = hand.filter((c) => c.rank === 3);
  if (threes.length === 1 || threes.length === 2) {
    return {
      keptHand: hand.filter((c) => c.rank !== 3),
      discardedThrees: threes,
      keptThreeBomb: false,
    };
  }
  return {
    keptHand: [...hand],
    discardedThrees: [],
    keptThreeBomb: threes.length >= 3,
  };
}

/**
 * 枚举某副手牌中所有可合法打出的牌型（如传入 target，则只返回能压制 target 的出牌）。
 * 按推荐成本从低到高排序（先小单/小对，最后才动用高级炸弹）。
 */
export function findLegalPlays(hand: Card[], target: EvaluatedCombo | null): EvaluatedCombo[] {
  const results: EvaluatedCombo[] = [];
  const seenKeys = new Set<string>();

  const pushIfValid = (cards: Card[]) => {
    const combo = evaluateCombo(cards);
    if (!combo) return;
    if (!canBeat(combo, target)) return;
    const key = cards
      .map((c) => c.id)
      .sort()
      .join(',');
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    results.push(combo);
  };

  // 1. 单张
  if (!target || target.type === 'SINGLE') {
    for (const c of hand) {
      pushIfValid([c]);
    }
  }

  // 按点数分组
  const byRank = new Map<Rank, Card[]>();
  for (const c of hand) {
    const list = byRank.get(c.rank) ?? [];
    list.push(c);
    byRank.set(c.rank, list);
  }

  // 2. 同点数 2 / 3 / 4 张（对子、三条、四条、红黑尖、双黑尖、三尖含双黑）
  for (const [rank, group] of byRank) {
    const len = group.length;
    if (len >= 2) {
      for (let i = 0; i < len; i++) {
        for (let j = i + 1; j < len; j++) {
          pushIfValid([group[i], group[j]]);
        }
      }
    }
    // 重要：手里有 4 个 3 时禁止拆出 3 个 3（否则会剩下 1 张无法打出的死牌 3）
    if (len >= 3 && !(rank === 3 && len === 4)) {
      for (let i = 0; i < len; i++) {
        for (let j = i + 1; j < len; j++) {
          for (let k = j + 1; k < len; k++) {
            pushIfValid([group[i], group[j], group[k]]);
          }
        }
      }
    }
    if (len === 4) {
      pushIfValid(group);
    }
  }

  // 3. 王炸
  const smallJoker = hand.find(isSmallJoker);
  const bigJoker = hand.find(isBigJoker);
  if (smallJoker && bigJoker) {
    pushIfValid([smallJoker, bigJoker]);
  }

  // 4. 5-10-K（纯色与杂色；杂色只保留每种代表，避免组合爆炸，优先选非纯色占用牌）
  const fives = byRank.get(5) ?? [];
  const tens = byRank.get(10) ?? [];
  const kings = byRank.get(13) ?? [];

  if (fives.length > 0 && tens.length > 0 && kings.length > 0) {
    // 先找所有纯色 5-10-K
    const pureSuits = new Set<Suit>();
    for (const f of fives) {
      const t = tens.find((c) => c.suit === f.suit);
      const k = kings.find((c) => c.suit === f.suit);
      if (t && k) {
        pureSuits.add(f.suit);
        pushIfValid([f, t, k]);
      }
    }

    // 找一个最优杂色 5-10-K（尽量不拆纯色 510K）
    let bestMixed: Card[] | null = null;
    let bestMixedPenalty = Infinity;
    for (const f of fives) {
      for (const t of tens) {
        for (const k of kings) {
          if (f.suit === t.suit && t.suit === k.suit) continue;
          const penalty =
            (pureSuits.has(f.suit) ? 1 : 0) +
            (pureSuits.has(t.suit) ? 1 : 0) +
            (pureSuits.has(k.suit) ? 1 : 0);
          if (penalty < bestMixedPenalty) {
            bestMixedPenalty = penalty;
            bestMixed = [f, t, k];
          }
        }
      }
    }
    if (bestMixed) {
      pushIfValid(bestMixed);
    }
  }

  // 排序：非炸弹优先于炸弹；同层级从弱到强（保护大牌与黑尖）
  results.sort((a, b) => {
    if (a.bombTier !== b.bombTier) return a.bombTier - b.bombTier;
    if (a.type === 'PURE_510K' && b.type === 'PURE_510K') {
      return (a.suitPower ?? 0) - (b.suitPower ?? 0);
    }
    if (a.primaryRank !== b.primaryRank) return a.primaryRank - b.primaryRank;
    return a.cards.length - b.cards.length;
  });

  return results;
}
