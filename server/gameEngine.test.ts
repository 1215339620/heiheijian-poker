import { describe, expect, it } from 'vitest';
import { chooseAIMove } from './aiPlayer.js';
import { HeiHeiJianRoom } from './gameEngine.js';

function createDeterministicRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('HeiHeiJianRoom 多人状态机与 AI 完整对局模拟', () => {
  it('4人局完整跑完20场模拟：无死锁、总分守恒100分、隐蔽信息防泄露、次局先手正确', () => {
    const room = new HeiHeiJianRoom('100001', 'host-1', '房主', {
      maxPlayers: 4,
      firstPlayerMode: 'SPADE_3',
    });
    room.addAIPlayer();
    room.addAIPlayer();
    room.addAIPlayer();

    let expectedNextStarter: number | null = null;

    for (let round = 1; round <= 20; round++) {
      const res = room.startRound(createDeterministicRng(round * 9973));
      expect(res.ok).toBe(true);

      if (expectedNextStarter !== null) {
        expect(room.roundStarterSeat).toBe(expectedNextStarter);
      }

      // 校验防作弊视角：开局他人阵营均为 UNKNOWN，且只看得到自己手牌
      const hostView = room.toClientState('host-1');
      expect(hostView.myHand.length).toBeGreaterThanOrEqual(11);
      expect(hostView.players.every((p) => p.publicTeam === 'UNKNOWN')).toBe(true);

      let steps = 0;
      while (room.phase === 'PLAYING') {
        steps += 1;
        expect(steps).toBeLessThan(600);
        const seat = room.currentTurnSeat;
        const p = room.findPlayerBySeat(seat)!;
        const move = chooseAIMove({
          mySeat: seat,
          myHand: p.hand,
          mySecretTeam: p.secretTeam,
          currentTrickCombo: room.currentTrickCombo,
          currentTrickLeaderSeat: room.currentTrickLeaderSeat,
          tablePointPot: room.tablePointPot,
          players: room.players.map((pl) => ({
            seat: pl.seat,
            cardCount: pl.hand.length,
            publicTeam: pl.publicTeam,
          })),
        });
        if (move && move.length > 0) {
          const playRes = room.playCards(seat, move);
          expect(playRes.ok).toBe(true);
        } else {
          const passRes = room.pass(seat);
          expect(passRes.ok).toBe(true);
        }
      }

      expect(room.phase).toBe('ROUND_END');
      expect(room.settlement).not.toBeNull();
      const st = room.settlement!;

      // 总分守恒：黑尖队抓分 + 平民队抓分 + 未出完手牌作废分 === 100
      expect(st.blackAceCapturedPoints + st.ordinaryCapturedPoints + st.voidedPoints).toBe(100);

      // 抵消规则校验
      if (st.winningTeamCaptured <= st.losingTeamCaptured) {
        expect(st.wasOffset).toBe(true);
        expect(st.netScoreValue).toBe(0);
        expect(st.playerResults.every((r) => r.scoreDelta === 0)).toBe(true);
      } else {
        expect(st.wasOffset).toBe(false);
        expect(st.netScoreValue).toBe(st.winningTeamCaptured - st.losingTeamCaptured);
        // 零和校验
        const totalDelta = st.playerResults.reduce((acc, r) => acc + r.scoreDelta, 0);
        expect(totalDelta).toBe(0);
      }

      // 下局先手必须是本局赢家队伍中第一个走完的人
      expectedNextStarter = st.nextFirstSeat;
      const nextStarterResult = st.playerResults.find((r) => r.seat === expectedNextStarter)!;
      expect(nextStarterResult.team).toBe(st.winningTeam);
    }
  });

  it('3人局自定义先手模式完整跑完10场模拟', () => {
    const room = new HeiHeiJianRoom('200002', 'host-2', '贵阳玩家', {
      maxPlayers: 3,
      firstPlayerMode: 'CUSTOM',
      customFirstSeat: 2,
    });
    room.addAIPlayer();
    room.addAIPlayer();

    for (let round = 1; round <= 10; round++) {
      const res = room.startRound(createDeterministicRng(round * 31337));
      expect(res.ok).toBe(true);
      if (round === 1) {
        expect(room.roundStarterSeat).toBe(2);
      }

      let steps = 0;
      while (room.phase === 'PLAYING') {
        steps += 1;
        expect(steps).toBeLessThan(600);
        const seat = room.currentTurnSeat;
        const p = room.findPlayerBySeat(seat)!;
        const move = chooseAIMove({
          mySeat: seat,
          myHand: p.hand,
          mySecretTeam: p.secretTeam,
          currentTrickCombo: room.currentTrickCombo,
          currentTrickLeaderSeat: room.currentTrickLeaderSeat,
          tablePointPot: room.tablePointPot,
          players: room.players.map((pl) => ({
            seat: pl.seat,
            cardCount: pl.hand.length,
            publicTeam: pl.publicTeam,
          })),
        });
        if (move && move.length > 0) {
          expect(room.playCards(seat, move).ok).toBe(true);
        } else {
          expect(room.pass(seat).ok).toBe(true);
        }
      }

      const st = room.settlement!;
      expect(st.blackAceCapturedPoints + st.ordinaryCapturedPoints + st.voidedPoints).toBe(100);
    }
  });

  it('回归校验：一轮全员过牌清空桌面状态、禁止拆四个3、房主中途离开权限顺延', () => {
    const room = new HeiHeiJianRoom('300003', 'h1', '房主1', {
      maxPlayers: 3,
      firstPlayerMode: 'CUSTOM',
      customFirstSeat: 0,
    });
    room.addHumanPlayer('h2', '玩家2');
    room.addAIPlayer();
    expect(room.startRound(createDeterministicRng(12345)).ok).toBe(true);

    // 强制给 0 号位四个3 + 一张牌，验证服务端拒绝拆三个3
    const p0 = room.findPlayerBySeat(0)!;
    p0.hand = [
      { id: 'S-3', suit: 'spades', rank: 3 },
      { id: 'C-3', suit: 'clubs', rank: 3 },
      { id: 'H-3', suit: 'hearts', rank: 3 },
      { id: 'D-3', suit: 'diamonds', rank: 3 },
      { id: 'S-9', suit: 'spades', rank: 9 },
    ];
    const splitRes = room.playCards(0, ['S-3', 'C-3', 'H-3']);
    expect(splitRes.ok).toBe(false);

    // 出单张 S-9，其余两家 PASS 后，所有玩家 lastAction / lastPlay 必须清空
    expect(room.playCards(0, ['S-9']).ok).toBe(true);
    expect(room.pass(1).ok).toBe(true);
    const pass2 = room.pass(2);
    expect(pass2.ok).toBe(true);
    expect(room.currentTrickCombo).toBeNull();
    expect(room.players.every((p) => p.lastAction === null && p.lastPlay === null)).toBe(true);

    // 房主在局中离开，房主权限应自动顺延给在线真人 h2
    room.removeHumanPlayer('h1');
    expect(room.findPlayerById('h1')?.isHost).toBe(false);
    expect(room.findPlayerById('h2')?.isHost).toBe(true);
  });
});
