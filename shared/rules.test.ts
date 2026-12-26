import { describe, expect, it } from 'vitest';
import {
  canBeat,
  createDeck,
  evaluateCombo,
  filterInitialThrees,
  findLegalPlays,
  sumCardPoints,
} from './rules.js';
import type { Card, Rank, Suit } from './types.js';

function c(suit: Suit, rank: Rank): Card {
  if (suit === 'joker') {
    return { id: `J-${rank}`, suit: 'joker', rank };
  }
  const p = { spades: 'S', clubs: 'C', hearts: 'H', diamonds: 'D' }[suit];
  return { id: `${p}-${rank}`, suit, rank };
}

describe('贵州黑黑尖（黑黑A）规则引擎', () => {
  it('一副牌54张，总分刚好为100分', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(54);
    expect(sumCardPoints(deck)).toBe(100);
  });

  it('3 的亮牌弃置规则：1~2张3弃掉，3~4张3保留当炸弹', () => {
    const r1 = filterInitialThrees([c('spades', 3), c('hearts', 5), c('clubs', 10)]);
    expect(r1.discardedThrees).toHaveLength(1);
    expect(r1.keptHand).toHaveLength(2);
    expect(r1.keptThreeBomb).toBe(false);

    const r2 = filterInitialThrees([c('spades', 3), c('hearts', 3), c('clubs', 10)]);
    expect(r2.discardedThrees).toHaveLength(2);
    expect(r2.keptHand).toHaveLength(1);

    const r3 = filterInitialThrees([
      c('spades', 3),
      c('hearts', 3),
      c('clubs', 3),
      c('diamonds', 9),
    ]);
    expect(r3.discardedThrees).toHaveLength(0);
    expect(r3.keptHand).toHaveLength(4);
    expect(r3.keptThreeBomb).toBe(true);
  });

  it('不支持顺子、连对、三带一、单张3、对3', () => {
    expect(evaluateCombo([c('spades', 3)])).toBeNull();
    expect(evaluateCombo([c('spades', 3), c('hearts', 3)])).toBeNull();
    // 顺子不合法
    expect(
      evaluateCombo([
        c('spades', 4),
        c('spades', 5),
        c('spades', 6),
        c('spades', 7),
        c('spades', 8),
      ])
    ).toBeNull();
    // 三带一不合法
    expect(
      evaluateCombo([c('spades', 6), c('hearts', 6), c('clubs', 6), c('diamonds', 8)])
    ).toBeNull();
    // 连对不合法
    expect(
      evaluateCombo([c('spades', 6), c('hearts', 6), c('spades', 7), c('hearts', 7)])
    ).toBeNull();
  });

  it('单张花色、大小王颜色归属、以及黑尖通吃规则', () => {
    const s4 = evaluateCombo([c('spades', 4)])!;
    const s2 = evaluateCombo([c('spades', 15)])!;
    const c9 = evaluateCombo([c('clubs', 9)])!;
    const h5 = evaluateCombo([c('hearts', 5)])!;
    const d14 = evaluateCombo([c('diamonds', 14)])!;
    const smallJ = evaluateCombo([c('joker', 16)])!;
    const bigJ = evaluateCombo([c('joker', 17)])!;
    const sA = evaluateCombo([c('spades', 14)])!;
    const cA = evaluateCombo([c('clubs', 14)])!;

    // 同花色大压小，不同花色普通牌不能压
    expect(canBeat(s2, s4)).toBe(true);
    expect(canBeat(c9, s4)).toBe(false);
    expect(canBeat(h5, s4)).toBe(false);

    // 小王压黑桃和梅花，不能压红桃/方块
    expect(canBeat(smallJ, s2)).toBe(true);
    expect(canBeat(smallJ, c9)).toBe(true);
    expect(canBeat(smallJ, h5)).toBe(false);
    expect(canBeat(smallJ, d14)).toBe(false);

    // 大王压红桃和方块，不能压黑桃/梅花，且大王不能压小王
    expect(canBeat(bigJ, h5)).toBe(true);
    expect(canBeat(bigJ, d14)).toBe(true);
    expect(canBeat(bigJ, s2)).toBe(false);
    expect(canBeat(bigJ, smallJ)).toBe(false);
    expect(canBeat(smallJ, bigJ)).toBe(false);

    // 黑尖（♠A、♣A）压所有普通单张、小王、大王，且不能互压
    expect(canBeat(sA, smallJ)).toBe(true);
    expect(canBeat(sA, bigJ)).toBe(true);
    expect(canBeat(cA, smallJ)).toBe(true);
    expect(canBeat(cA, bigJ)).toBe(true);
    expect(canBeat(cA, s2)).toBe(true);
    expect(canBeat(sA, h5)).toBe(true);
    expect(canBeat(sA, cA)).toBe(false);
    expect(canBeat(cA, sA)).toBe(false);
    expect(canBeat(smallJ, sA)).toBe(false);
    expect(canBeat(bigJ, cA)).toBe(false);
  });

  it('对子必须完全同花色组合才能压，且三条不能压对子', () => {
    const pairSH5 = evaluateCombo([c('spades', 5), c('hearts', 5)])!;
    const pairSH8 = evaluateCombo([c('spades', 8), c('hearts', 8)])!;
    const pairSC9 = evaluateCombo([c('spades', 9), c('clubs', 9)])!;
    const redAcePair = evaluateCombo([c('hearts', 14), c('diamonds', 14)])!;
    const pairHD9 = evaluateCombo([c('hearts', 9), c('diamonds', 9)])!;
    const triple7 = evaluateCombo([c('spades', 7), c('hearts', 7), c('clubs', 7)])!;
    const mixed510k = evaluateCombo([c('spades', 5), c('hearts', 10), c('clubs', 13)])!;

    expect(pairSH5.type).toBe('PAIR');
    expect(redAcePair.type).toBe('PAIR');
    expect(canBeat(pairSH8, pairSH5)).toBe(true);
    expect(canBeat(pairSC9, pairSH5)).toBe(false);
    expect(canBeat(redAcePair, pairHD9)).toBe(true);

    // 三条不能压对子，但能压单张（包括黑尖）
    expect(canBeat(triple7, pairSH5)).toBe(false);
    expect(canBeat(triple7, evaluateCombo([c('spades', 14)])!)).toBe(true);

    // 杂色510K可以压对子
    expect(canBeat(mixed510k, pairSH5)).toBe(true);
  });

  it('完整的七级炸弹大小顺序校验', () => {
    const triple3 = evaluateCombo([c('spades', 3), c('clubs', 3), c('hearts', 3)])!;
    const triple2 = evaluateCombo([c('spades', 15), c('clubs', 15), c('hearts', 15)])!;
    const mixed510k = evaluateCombo([c('spades', 5), c('hearts', 10), c('diamonds', 13)])!;
    const redBlackA = evaluateCombo([c('hearts', 14), c('spades', 14)])!;
    const four3 = evaluateCombo([
      c('spades', 3),
      c('clubs', 3),
      c('hearts', 3),
      c('diamonds', 3),
    ])!;
    const fourK = evaluateCombo([
      c('spades', 13),
      c('clubs', 13),
      c('hearts', 13),
      c('diamonds', 13),
    ])!;
    const jokerBomb = evaluateCombo([c('joker', 16), c('joker', 17)])!;
    const pureD = evaluateCombo([c('diamonds', 5), c('diamonds', 10), c('diamonds', 13)])!;
    const pureH = evaluateCombo([c('hearts', 5), c('hearts', 10), c('hearts', 13)])!;
    const pureC = evaluateCombo([c('clubs', 5), c('clubs', 10), c('clubs', 13)])!;
    const pureS = evaluateCombo([c('spades', 5), c('spades', 10), c('spades', 13)])!;
    const doubleBlackA = evaluateCombo([c('spades', 14), c('clubs', 14)])!;
    const threeAcesWithDoubleBlack = evaluateCombo([
      c('spades', 14),
      c('clubs', 14),
      c('hearts', 14),
    ])!;

    const ladder = [
      triple3,
      triple2,
      mixed510k,
      redBlackA,
      four3,
      fourK,
      jokerBomb,
      pureD,
      pureH,
      pureC,
      pureS,
      doubleBlackA,
    ];

    for (let i = 0; i < ladder.length - 1; i++) {
      expect(canBeat(ladder[i + 1], ladder[i])).toBe(true);
      expect(canBeat(ladder[i], ladder[i + 1])).toBe(false);
    }

    // 两黑一红尖与双黑尖同属最高级，可压四条、王炸、黑桃纯510K，不可被任何牌压
    expect(threeAcesWithDoubleBlack.bombTier).toBe(7);
    expect(canBeat(threeAcesWithDoubleBlack, fourK)).toBe(true);
    expect(canBeat(threeAcesWithDoubleBlack, pureS)).toBe(true);
    expect(canBeat(pureS, threeAcesWithDoubleBlack)).toBe(false);
  });

  it('findLegalPlays 能精准提示合法压牌且不会提示三条压对子', () => {
    const hand = [
      c('spades', 6),
      c('hearts', 6),
      c('clubs', 6),
      c('spades', 9),
      c('hearts', 9),
      c('spades', 14),
    ];
    const targetPair = evaluateCombo([c('spades', 8), c('hearts', 8)])!;
    const beats = findLegalPlays(hand, targetPair);
    // 只有 ♠9+♥9 能压，三条6不能压对子
    expect(beats).toHaveLength(1);
    expect(beats[0].type).toBe('PAIR');
    expect(beats[0].primaryRank).toBe(9);
    expect(beats.some((b) => b.type === 'TRIPLE')).toBe(false);
  });

  it('手里有四个3时，findLegalPlays 不会拆分出三个3（避免剩死牌单3）', () => {
    const hand = [
      c('spades', 3),
      c('clubs', 3),
      c('hearts', 3),
      c('diamonds', 3),
      c('spades', 7),
    ];
    const leads = findLegalPlays(hand, null);
    expect(leads.some((l) => l.type === 'TRIPLE' && l.primaryRank === 3)).toBe(false);
    expect(leads.some((l) => l.type === 'FOUR_OF_A_KIND' && l.primaryRank === 3)).toBe(true);
  });
});
