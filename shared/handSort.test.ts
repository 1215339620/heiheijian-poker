import { describe, expect, it } from 'vitest';
import {
  buildHandSegments,
  insertSelectedAtSlot,
  lockSelectedAsGroup,
  moveSelectedToLeft,
  reconcileCustomGroups,
  reconcileCustomOrder,
  sortHandByCombos,
  splitSegmentsIntoRows,
} from './handSort.js';
import type { Card, Rank, Suit } from './types.js';

function c(suit: Suit, rank: Rank): Card {
  if (suit === 'joker') return { id: `J-${rank}`, suit: 'joker', rank };
  const p = { spades: 'S', clubs: 'C', hearts: 'H', diamonds: 'D' }[suit];
  return { id: `${p}-${rank}`, suit, rank };
}

describe('自定义插牌、510K自动归组与双排切分逻辑', () => {
  it('sortHandByCombos 正确提取双黑尖、纯色510K、杂色510K、对子且不丢牌不重牌', () => {
    const hand = [
      c('spades', 5),
      c('spades', 10),
      c('spades', 13),
      c('hearts', 5),
      c('clubs', 10),
      c('diamonds', 13),
      c('spades', 14),
      c('clubs', 14),
      c('hearts', 8),
      c('diamonds', 8),
      c('clubs', 4),
    ];

    const { ordered, groups } = sortHandByCombos(hand);
    expect(ordered).toHaveLength(hand.length);
    expect(new Set(ordered.map((x) => x.id))).toEqual(new Set(hand.map((x) => x.id)));

    expect(groups.map((g) => g.label)).toEqual([
      '黑黑尖',
      '纯色♠510K',
      '杂色510K',
      '对子',
    ]);
  });

  it('moveSelectedToLeft 和 insertSelectedAtSlot 支持多张非连续牌精准插入', () => {
    const order = ['A', 'B', 'C', 'D', 'E'];

    // 批量置左
    expect(moveSelectedToLeft(order, ['B', 'D'])).toEqual(['B', 'D', 'A', 'C', 'E']);

    // 选中 [B, D] 插入到最左 (slot 0)
    expect(insertSelectedAtSlot(order, ['B', 'D'], 0)).toEqual(['B', 'D', 'A', 'C', 'E']);

    // 选中 [B, D] 插入到 C 和 D 之间 (slot 3)
    expect(insertSelectedAtSlot(order, ['B', 'D'], 3)).toEqual(['A', 'C', 'B', 'D', 'E']);

    // 选中 [B] 插入到最右 (slot 5)
    expect(insertSelectedAtSlot(order, ['B'], 5)).toEqual(['A', 'C', 'D', 'E', 'B']);
  });

  it('lockSelectedAsGroup 成组自动识别牌型标签，且出牌/拆散后自动清理失效组', () => {
    const hand = [
      c('hearts', 5),
      c('hearts', 10),
      c('hearts', 13),
      c('clubs', 7),
      c('spades', 9),
    ];
    const order = hand.map((x) => x.id);
    const { nextOrder, nextGroups } = lockSelectedAsGroup(hand, order, [], ['H-5', 'H-10', 'H-13']);

    expect(nextGroups).toHaveLength(1);
    expect(nextGroups[0].label).toBe('纯色510K');
    expect(nextOrder.slice(0, 3)).toEqual(['H-5', 'H-10', 'H-13']);

    // 如果把其中一张插到别处导致不连续，组应自动解散而不渲染错乱
    const brokenOrder = insertSelectedAtSlot(nextOrder, ['H-10'], 5);
    expect(reconcileCustomGroups(brokenOrder, nextGroups)).toHaveLength(0);

    // 出掉 2 张只剩 1 张时，组也自动解散
    const remainingHand = [hand[0], hand[3], hand[4]];
    const reconciledOrder = reconcileCustomOrder(remainingHand, nextOrder);
    expect(reconciledOrder).toEqual(['H-5', 'C-7', 'S-9']);
    expect(reconcileCustomGroups(reconciledOrder, nextGroups)).toHaveLength(0);
  });

  it('splitSegmentsIntoRows 双排切分绝不把 5-10-K 分组切裂到两排', () => {
    const hand = [
      c('spades', 5),
      c('spades', 10),
      c('spades', 13),
      c('hearts', 5),
      c('hearts', 10),
      c('hearts', 13),
      c('clubs', 4),
      c('clubs', 6),
      c('clubs', 7),
      c('clubs', 8),
      c('clubs', 9),
    ];
    const { ordered, groups } = sortHandByCombos(hand);
    const segments = buildHandSegments(ordered, groups);
    const rows = splitSegmentsIntoRows(segments, ordered.length, true);

    expect(rows).toHaveLength(2);
    // 每个分组必须完整留在某一排里
    const allRenderedCards = rows.flat().flatMap((s) => s.cards);
    expect(allRenderedCards).toHaveLength(hand.length);
    for (const row of rows) {
      for (const seg of row) {
        if (seg.group) {
          expect(seg.cards).toHaveLength(seg.group.cardIds.length);
        }
      }
    }
  });
});
