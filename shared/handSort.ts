import { evaluateCombo, isBlackAce, isBigJoker, isRedAce, isSmallJoker, sortHand } from './rules.js';
import type { Card, Rank, Suit } from './types.js';

export type HandSortMode = 'rank' | 'suit' | 'combo' | 'custom';

export interface CardGroup {
  id: string;
  label: string;
  cardIds: string[];
  /** true = 玩家手动锁组（可点击×解散）；false = 自动 510K/炸弹归组 */
  isCustom: boolean;
  /** 高亮等级：0=普通/对子，1+=炸弹 */
  bombTier: number;
}

export interface HandSegment {
  group: CardGroup | null;
  cards: Card[];
  /** 在整副手牌顺序中的起始全局下标 */
  startIndex: number;
}

/**
 * 智能「5-10-K / 炸弹优先」一键理牌：
 * 自动提取：双黑尖 -> 纯色510K -> 双王炸 -> 四条 -> 红黑尖 -> 杂色510K -> 三条 -> 对子 -> 剩余单张
 */
export function sortHandByCombos(hand: Card[]): { ordered: Card[]; groups: CardGroup[] } {
  const pool = [...hand];
  const ordered: Card[] = [];
  const groups: CardGroup[] = [];
  let seq = 0;

  const takeByIds = (ids: string[], label: string, bombTier: number) => {
    const idSet = new Set(ids);
    const taken: Card[] = [];
    for (let i = pool.length - 1; i >= 0; i--) {
      if (idSet.has(pool[i].id)) {
        taken.push(pool[i]);
        pool.splice(i, 1);
      }
    }
    const sortedTaken = sortHand(taken, 'rank');
    ordered.push(...sortedTaken);
    groups.push({
      id: `auto-${++seq}`,
      label,
      cardIds: sortedTaken.map((c) => c.id),
      isCustom: false,
      bombTier,
    });
  };

  // 1. Lv.7 双黑尖 (♠A + ♣A)
  const sA = pool.find((c) => c.id === 'S-14');
  const cA = pool.find((c) => c.id === 'C-14');
  if (sA && cA) {
    takeByIds([sA.id, cA.id], '黑黑尖', 7);
  }

  // 2. Lv.6 纯色 5-10-K (按 ♠ > ♣ > ♥ > ♦)
  const pureSuits: Array<{ suit: Exclude<Suit, 'joker'>; symbol: string }> = [
    { suit: 'spades', symbol: '♠' },
    { suit: 'clubs', symbol: '♣' },
    { suit: 'hearts', symbol: '♥' },
    { suit: 'diamonds', symbol: '♦' },
  ];
  for (const { suit, symbol } of pureSuits) {
    const f = pool.find((c) => c.suit === suit && c.rank === 5);
    const t = pool.find((c) => c.suit === suit && c.rank === 10);
    const k = pool.find((c) => c.suit === suit && c.rank === 13);
    if (f && t && k) {
      takeByIds([f.id, t.id, k.id], `纯色${symbol}510K`, 6);
    }
  }

  // 3. Lv.5 双王炸
  const sj = pool.find(isSmallJoker);
  const bj = pool.find(isBigJoker);
  if (sj && bj) {
    takeByIds([sj.id, bj.id], '双王炸', 5);
  }

  // 4. Lv.4 四条炸弹（从大到小）
  const rankDesc: Rank[] = [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3];
  for (const r of rankDesc) {
    const same = pool.filter((c) => c.rank === r && c.suit !== 'joker');
    if (same.length === 4) {
      takeByIds(
        same.map((c) => c.id),
        '四条炸',
        4
      );
    }
  }

  // 5. Lv.3 一红尖 + 一黑尖
  while (true) {
    const blackA = pool.find(isBlackAce);
    const redA = pool.find(isRedAce);
    if (!blackA || !redA) break;
    takeByIds([blackA.id, redA.id], '红黑尖', 3);
  }

  // 6. Lv.2 杂色 5-10-K（尽量优先用不拆三条的 5/10/K）
  while (true) {
    const fives = pool.filter((c) => c.rank === 5);
    const tens = pool.filter((c) => c.rank === 10);
    const kings = pool.filter((c) => c.rank === 13);
    if (fives.length === 0 || tens.length === 0 || kings.length === 0) break;

    const pickOne = (arr: Card[]) => (arr.length === 3 ? arr[arr.length - 1] : arr[0]);
    const f = pickOne(fives);
    const t = pickOne(tens);
    const k = pickOne(kings);
    takeByIds([f.id, t.id, k.id], '杂色510K', 2);
  }

  // 7. Lv.1 三条
  for (const r of rankDesc) {
    const same = pool.filter((c) => c.rank === r && c.suit !== 'joker');
    if (same.length === 3) {
      takeByIds(
        same.map((c) => c.id),
        '三条',
        1
      );
    }
  }

  // 8. 普通对子（非 3）
  for (const r of rankDesc) {
    if (r === 3) continue;
    const same = pool.filter((c) => c.rank === r && c.suit !== 'joker');
    if (same.length === 2) {
      takeByIds(
        same.map((c) => c.id),
        '对子',
        0
      );
    }
  }

  // 9. 剩余单张按点数降序放在末尾
  const leftover = sortHand(pool, 'rank');
  ordered.push(...leftover);

  return { ordered, groups };
}

/**
 * 同步自定义手牌顺序与真实手牌（出牌后删掉已出牌，补全任何新牌，永不丢牌/多牌）
 */
export function reconcileCustomOrder(hand: Card[], customOrder: string[]): string[] {
  const handIds = new Set(hand.map((c) => c.id));
  const kept = customOrder.filter((id) => handIds.has(id));
  const keptSet = new Set(kept);
  const missing = sortHand(
    hand.filter((c) => !keptSet.has(c.id)),
    'rank'
  ).map((c) => c.id);
  return [...kept, ...missing];
}

/**
 * 清理无效锁组：过滤已出牌、解散不足 2 张的组，以及顺序被打散不再连续的组
 */
export function reconcileCustomGroups(
  orderedIds: string[],
  groups: CardGroup[]
): CardGroup[] {
  const indexMap = new Map(orderedIds.map((id, idx) => [id, idx]));
  const result: CardGroup[] = [];

  for (const g of groups) {
    const present = g.cardIds.filter((id) => indexMap.has(id));
    if (present.length < 2) continue;

    // 按当前手牌中的真实顺序排列，检查是否依然连续相邻
    const sortedByPos = [...present].sort((a, b) => indexMap.get(a)! - indexMap.get(b)!);
    const isContiguous = sortedByPos.every(
      (id, i) => i === 0 || indexMap.get(id)! === indexMap.get(sortedByPos[i - 1])! + 1
    );
    if (!isContiguous) continue;

    result.push({ ...g, cardIds: sortedByPos });
  }

  return result;
}

/**
 * 将选中的 1~多张牌批量移动到最左侧（保持它们彼此的相对顺序）
 */
export function moveSelectedToLeft(currentOrder: string[], selectedIds: string[]): string[] {
  const selectedSet = new Set(selectedIds);
  const moved = currentOrder.filter((id) => selectedSet.has(id));
  const rest = currentOrder.filter((id) => !selectedSet.has(id));
  return [...moved, ...rest];
}

/**
 * 将选中的 1~多张牌插入到当前顺序中的指定空位 targetSlotIndex (0..currentOrder.length)
 */
export function insertSelectedAtSlot(
  currentOrder: string[],
  selectedIds: string[],
  targetSlotIndex: number
): string[] {
  const selectedSet = new Set(selectedIds);
  const clampedSlot = Math.max(0, Math.min(currentOrder.length, targetSlotIndex));
  const moved = currentOrder.filter((id) => selectedSet.has(id));
  const remaining = currentOrder.filter((id) => !selectedSet.has(id));
  const insertAt = currentOrder
    .slice(0, clampedSlot)
    .filter((id) => !selectedSet.has(id)).length;

  return [...remaining.slice(0, insertAt), ...moved, ...remaining.slice(insertAt)];
}

/**
 * 将选中的 2+ 张牌锁成一个自定义分组，并挪到最左侧抱团
 */
export function lockSelectedAsGroup(
  hand: Card[],
  currentOrder: string[],
  existingGroups: CardGroup[],
  selectedIds: string[]
): { nextOrder: string[]; nextGroups: CardGroup[] } {
  const selectedSet = new Set(selectedIds);
  const selectedCards = currentOrder
    .filter((id) => selectedSet.has(id))
    .map((id) => hand.find((c) => c.id === id)!)
    .filter(Boolean);

  if (selectedCards.length < 2) {
    return { nextOrder: currentOrder, nextGroups: existingGroups };
  }

  const nextOrder = moveSelectedToLeft(currentOrder, selectedIds);

  // 从旧组里剥离本次新成组的牌
  const cleanedOld = existingGroups.map((g) => ({
    ...g,
    cardIds: g.cardIds.filter((id) => !selectedSet.has(id)),
  }));

  const evaluated = evaluateCombo(selectedCards);
  let label = '自定组';
  let bombTier = 0;
  if (evaluated) {
    bombTier = evaluated.bombTier;
    switch (evaluated.type) {
      case 'DOUBLE_BLACK_ACE':
        label = '黑黑尖';
        break;
      case 'PURE_510K':
        label = '纯色510K';
        break;
      case 'JOKER_BOMB':
        label = '双王炸';
        break;
      case 'FOUR_OF_A_KIND':
        label = '四条炸';
        break;
      case 'RED_BLACK_ACE':
        label = '红黑尖';
        break;
      case 'MIXED_510K':
        label = '杂色510K';
        break;
      case 'TRIPLE':
        label = '三条';
        break;
      case 'PAIR':
        label = '对子';
        break;
      default:
        label = '自定组';
    }
  }

  const newGroup: CardGroup = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label,
    cardIds: selectedCards.map((c) => c.id),
    isCustom: true,
    bombTier,
  };

  const nextGroups = reconcileCustomGroups(nextOrder, [newGroup, ...cleanedOld]);
  return { nextOrder, nextGroups };
}

/**
 * 将排序后的手牌与分组信息切分为连续的渲染段（组段 + 单牌段）
 */
export function buildHandSegments(orderedCards: Card[], groups: CardGroup[]): HandSegment[] {
  const groupByStartCard = new Map<string, CardGroup>();
  const groupedCardIds = new Set<string>();

  for (const g of groups) {
    if (g.cardIds.length >= 2) {
      groupByStartCard.set(g.cardIds[0], g);
      g.cardIds.forEach((id) => groupedCardIds.add(id));
    }
  }

  const segments: HandSegment[] = [];
  let i = 0;
  while (i < orderedCards.length) {
    const card = orderedCards[i];
    const group = groupByStartCard.get(card.id);
    if (group && i + group.cardIds.length <= orderedCards.length) {
      const slice = orderedCards.slice(i, i + group.cardIds.length);
      const matches = slice.every((c, idx) => c.id === group.cardIds[idx]);
      if (matches) {
        segments.push({ group, cards: slice, startIndex: i });
        i += group.cardIds.length;
        continue;
      }
    }

    // 非成组单张（连续收集）
    const start = i;
    const ungrouped: Card[] = [];
    while (i < orderedCards.length && !groupedCardIds.has(orderedCards[i].id)) {
      ungrouped.push(orderedCards[i]);
      i += 1;
    }
    if (ungrouped.length > 0) {
      segments.push({ group: null, cards: ungrouped, startIndex: start });
    } else {
      // 防御：遇到落单的异常 grouped id，按单牌渲染避免死循环
      segments.push({ group: null, cards: [orderedCards[i]], startIndex: i });
      i += 1;
    }
  }

  return segments;
}

/**
 * 手机双排错落排布切分：
 * - 总张数 <= 8 张：单排居中
 * - 总张数 >= 9 张：尽量均分成上下两排，且绝不把已成组的牌（如 5-10-K）切裂到两排
 */
export function splitSegmentsIntoRows(
  segments: HandSegment[],
  totalCards: number,
  dualRow: boolean
): HandSegment[][] {
  if (!dualRow || totalCards <= 8) {
    return [segments];
  }

  const targetTopCount = Math.ceil(totalCards / 2);
  const topRow: HandSegment[] = [];
  const bottomRow: HandSegment[] = [];
  let topCount = 0;

  for (const seg of segments) {
    if (bottomRow.length > 0) {
      bottomRow.push(seg);
      continue;
    }

    if (seg.group) {
      // 成组段尽量整组放同一排
      if (topCount === 0 || topCount + seg.cards.length <= targetTopCount + 1) {
        topRow.push(seg);
        topCount += seg.cards.length;
      } else {
        bottomRow.push(seg);
      }
    } else {
      // 非成组散牌段可以在任意位置切分以平衡上下排张数
      const remainingSpace = targetTopCount - topCount;
      if (remainingSpace <= 0) {
        bottomRow.push(seg);
      } else if (seg.cards.length <= remainingSpace) {
        topRow.push(seg);
        topCount += seg.cards.length;
      } else {
        topRow.push({
          group: null,
          cards: seg.cards.slice(0, remainingSpace),
          startIndex: seg.startIndex,
        });
        topCount += remainingSpace;
        bottomRow.push({
          group: null,
          cards: seg.cards.slice(remainingSpace),
          startIndex: seg.startIndex + remainingSpace,
        });
      }
    }
  }

  return bottomRow.length > 0 ? [topRow, bottomRow] : [topRow];
}
