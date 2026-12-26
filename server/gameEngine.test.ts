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
          isFinalTrickIntercept: room.pendingFinishWinningTeam !== null,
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
          isFinalTrickIntercept: room.pendingFinishWinningTeam !== null,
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

  it('尾墩拦截规则：最后一张红桃5出完时需停留，对手压住则双方均不得分（作废），对手全过则归赢家', () => {
    // 场景 1：赢家最后一张打 ♥5，对手用 ♥K 压住 -> 双方均不得分，15分全部计入作废分
    const room1 = new HeiHeiJianRoom('400001', 'p0', '玩家0', {
      maxPlayers: 4,
      firstPlayerMode: 'CUSTOM',
      customFirstSeat: 0,
    });
    room1.addHumanPlayer('p1', '玩家1');
    room1.addHumanPlayer('p2', '玩家2');
    room1.addHumanPlayer('p3', '玩家3');
    expect(room1.startRound(createDeterministicRng(777)).ok).toBe(true);

    // 构造精确残局：0、2 为黑尖队（2已走完，0只剩 ♥5）；1、3 为平民队（1 有 ♥K 和 ♦4，3 有 ♣4）
    // 历史已抓分：黑尖队 45 分，平民队 40 分，剩余 15 分正好在 ♥5(5) + ♥K(10)
    const [p0, p1, p2, p3] = room1.players;
    p0.secretTeam = 'BLACK_ACE';
    p2.secretTeam = 'BLACK_ACE';
    p1.secretTeam = 'ORDINARY';
    p3.secretTeam = 'ORDINARY';
    p0.roundPoints = 25;
    p2.roundPoints = 20;
    p1.roundPoints = 25;
    p3.roundPoints = 15;
    p2.hand = [];
    p2.finishOrder = 1;
    room1.finishOrderSeats = [2];
    p0.hand = [{ id: 'H-5', suit: 'hearts', rank: 5 }];
    p1.hand = [
      { id: 'H-13', suit: 'hearts', rank: 13 },
      { id: 'D-4', suit: 'diamonds', rank: 4 },
    ];
    p3.hand = [{ id: 'C-4', suit: 'clubs', rank: 4 }];
    room1.currentTurnSeat = 0;
    room1.currentTrickCombo = null;
    room1.currentTrickLeaderSeat = null;
    room1.tablePointPot = 0;

    // 0 号位打出最后一张 ♥5 -> 不应立刻结算，必须停留在尾墩拦截阶段
    const playH5 = room1.playCards(0, ['H-5']);
    expect(playH5.ok).toBe(true);
    if (playH5.ok) expect(playH5.roundEnded).toBe(false);
    expect(room1.phase).toBe('PLAYING');
    expect(room1.pendingFinishWinningTeam).toBe('BLACK_ACE');
    expect(room1.currentTurnSeat).toBe(1);

    // 1 号位用 ♥K 压住 ♥5 -> 立刻结束，且这 5 分（及 ♥K 的 10 分）不计入黑尖队也不计入平民队！
    const intercept = room1.playCards(1, ['H-13']);
    expect(intercept.ok).toBe(true);
    if (intercept.ok) expect(intercept.roundEnded).toBe(true);
    expect(room1.phase).toBe('ROUND_END');
    expect(room1.settlement!.winningTeam).toBe('BLACK_ACE');
    expect(room1.settlement!.blackAceCapturedPoints).toBe(45);
    expect(room1.settlement!.ordinaryCapturedPoints).toBe(40);
    expect(room1.settlement!.interceptedVoidPoints).toBe(15);
    expect(room1.settlement!.voidedPoints).toBe(15);
    expect(
      room1.settlement!.blackAceCapturedPoints +
        room1.settlement!.ordinaryCapturedPoints +
        room1.settlement!.voidedPoints
    ).toBe(100);

    // 场景 2：同样残局，但如果 1 和 3 都选择「过」（压不住），则 5 分归黑尖队（45 + 5 = 50）
    const room2 = new HeiHeiJianRoom('400002', 'p0', '玩家0', {
      maxPlayers: 4,
      firstPlayerMode: 'CUSTOM',
      customFirstSeat: 0,
    });
    room2.addHumanPlayer('p1', '玩家1');
    room2.addHumanPlayer('p2', '玩家2');
    room2.addHumanPlayer('p3', '玩家3');
    expect(room2.startRound(createDeterministicRng(888)).ok).toBe(true);
    const [q0, q1, q2, q3] = room2.players;
    q0.secretTeam = 'BLACK_ACE';
    q2.secretTeam = 'BLACK_ACE';
    q1.secretTeam = 'ORDINARY';
    q3.secretTeam = 'ORDINARY';
    q0.roundPoints = 25;
    q2.roundPoints = 20;
    q1.roundPoints = 25;
    q3.roundPoints = 15;
    q2.hand = [];
    q2.finishOrder = 1;
    room2.finishOrderSeats = [2];
    q0.hand = [{ id: 'H-5', suit: 'hearts', rank: 5 }];
    q1.hand = [{ id: 'H-13', suit: 'hearts', rank: 13 }];
    q3.hand = [{ id: 'C-4', suit: 'clubs', rank: 4 }];
    room2.currentTurnSeat = 0;
    room2.currentTrickCombo = null;
    room2.currentTrickLeaderSeat = null;
    room2.tablePointPot = 0;

    expect(room2.playCards(0, ['H-5']).ok).toBe(true);
    expect(room2.phase).toBe('PLAYING');
    expect(room2.pass(1).ok).toBe(true);
    expect(room2.phase).toBe('PLAYING');
    expect(room2.pass(3).ok).toBe(true);
    expect(room2.phase).toBe('ROUND_END');
    expect(room2.settlement!.blackAceCapturedPoints).toBe(50);
    expect(room2.settlement!.ordinaryCapturedPoints).toBe(40);
    expect(room2.settlement!.interceptedVoidPoints).toBe(0);
    expect(room2.settlement!.voidedPoints).toBe(10); // q1 手里剩的 ♥K 作废
  });
});
