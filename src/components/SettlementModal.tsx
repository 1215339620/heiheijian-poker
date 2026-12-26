import React from 'react';
import { Crown, Flame, RotateCw, Scale, Trophy, User } from 'lucide-react';
import type { RoundSettlement } from '@shared/types';
import { useLandscape } from './LandscapeShell';

interface SettlementModalProps {
  settlement: RoundSettlement;
  isHost: boolean;
  mySeat: number;
  onNextRound: () => void;
  onLeaveRoom: () => void;
}

export const SettlementModal: React.FC<SettlementModalProps> = ({
  settlement,
  isHost,
  mySeat,
  onNextRound,
  onLeaveRoom,
}) => {
  const { isCompactLandscape } = useLandscape();
  const meResult = settlement.playerResults.find((r) => r.seat === mySeat);
  const myTeamWon = meResult?.team === settlement.winningTeam;
  const winningLabel = settlement.winningTeam === 'BLACK_ACE' ? '黑尖队' : '平民队';
  const nextStarter = settlement.playerResults.find((r) => r.seat === settlement.nextFirstSeat);

  const headline = settlement.wasOffset
    ? '平局抵消'
    : myTeamWon
      ? '胜 利'
      : '惜 败';

  const subtitle = settlement.wasOffset
    ? `${winningLabel}先走，但抓分（${settlement.winningTeamCaptured} : ${settlement.losingTeamCaptured}）被抵消 · 净得分 0`
    : `${winningLabel} 纯获胜 · 净赢 +${settlement.netScoreValue} 分`;

  return (
    <div className="absolute inset-0 z-50 bg-[#051a14]/84 backdrop-blur-md flex flex-col items-center justify-between py-3 sm:py-6 px-3 overflow-hidden animate-float-in">
      {/* 顶部金色大标题（欢乐斗地主风） */}
      <div className="text-center shrink-0">
        <div className="inline-flex items-center justify-center gap-2">
          {settlement.wasOffset ? (
            <Scale className="w-7 h-7 sm:w-9 sm:h-9 text-sky-300 drop-shadow" />
          ) : (
            <Trophy
              className={`w-7 h-7 sm:w-9 sm:h-9 drop-shadow ${
                myTeamWon ? 'text-amber-300' : 'text-slate-300'
              }`}
            />
          )}
          <h2
            className={`${
              isCompactLandscape ? 'text-3xl' : 'text-4xl sm:text-5xl'
            } font-black tracking-[0.18em] drop-shadow-[0_4px_12px_rgba(0,0,0,0.55)] ${
              settlement.wasOffset
                ? 'text-sky-200'
                : myTeamWon
                  ? 'text-transparent bg-clip-text bg-gradient-to-b from-yellow-100 via-amber-300 to-orange-400'
                  : 'text-slate-200'
            }`}
          >
            {headline}
          </h2>
        </div>

        <div className="mt-1">
          <span className="inline-block px-3.5 py-0.5 rounded-full bg-[#061c17]/85 border border-amber-300/50 text-amber-200 text-xs font-bold shadow">
            第 {settlement.roundNumber} 局 · {subtitle}
          </span>
        </div>
      </div>

      {/* 中部暖米金磨砂横幅面板（还原欢乐斗地主结算横幅） */}
      <div className="w-full max-w-3xl settlement-ribbon py-2.5 sm:py-4 px-4 sm:px-8 my-1.5 flex-1 min-h-0 flex flex-col justify-center overflow-y-auto">
        {/* 面板顶部：我的阵营头像 + 三项抓分汇总胶囊 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-amber-800/15 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 p-0.5 shadow">
              <div className="w-full h-full rounded-full bg-[#0b2e26] flex items-center justify-center text-amber-200">
                <User className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-black text-white shadow-sm ${
                meResult?.team === 'BLACK_ACE'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                  : 'bg-gradient-to-r from-emerald-500 to-teal-600'
              }`}
            >
              {meResult?.team === 'BLACK_ACE' ? '♠♣ 黑尖队' : '平民队'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs font-bold text-amber-950">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/25 border border-amber-600/25">
              黑尖队抓分 {settlement.blackAceCapturedPoints}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-700/20">
              平民队抓分 {settlement.ordinaryCapturedPoints}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-900/10 border border-slate-700/15 text-slate-700">
              作废分 {settlement.voidedPoints}
              {settlement.interceptedVoidPoints > 0 && (
                <span className="text-rose-700 ml-1">
                  (含尾墩被压{settlement.interceptedVoidPoints})
                </span>
              )}
            </span>
          </div>
        </div>

        {/* 4 列清晰战绩表 */}
        <div className="w-full">
          <div className="grid grid-cols-12 text-[11px] sm:text-xs font-bold text-amber-900/65 px-3 pb-1">
            <div className="col-span-4">昵称</div>
            <div className="col-span-3 text-center">阵营</div>
            <div className="col-span-2 text-center">本局抓分</div>
            <div className="col-span-3 text-right">本局得分 / 总分</div>
          </div>

          <div className="space-y-1">
            {settlement.playerResults.map((r) => {
              const isMe = r.seat === mySeat;
              const isBlack = r.team === 'BLACK_ACE';
              return (
                <div
                  key={r.seat}
                  className={`grid grid-cols-12 items-center px-3 ${
                    isCompactLandscape ? 'py-1' : 'py-1.5 sm:py-2'
                  } rounded-xl text-xs sm:text-sm ${
                    isMe
                      ? 'bg-gradient-to-r from-amber-300/65 via-amber-200/75 to-amber-300/65 border border-amber-500/50 shadow-sm font-extrabold text-amber-950'
                      : 'text-slate-800 border-b border-amber-900/10 last:border-b-0'
                  }`}
                >
                  <div className="col-span-4 flex items-center gap-1.5 min-w-0">
                    {r.finishOrder === 1 && (
                      <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    )}
                    <span className="truncate">{r.name}</span>
                    {isMe && <span className="text-[10px] text-amber-800 shrink-0">(你)</span>}
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/8 text-slate-600 font-semibold shrink-0 hidden sm:inline">
                      {r.finishOrder === 1
                        ? '头游'
                        : r.finishOrder
                          ? `第${r.finishOrder}名`
                          : '未走完'}
                    </span>
                  </div>

                  <div className="col-span-3 text-center font-bold">
                    <span className={isBlack ? 'text-amber-800' : 'text-emerald-800'}>
                      {isBlack ? '♠♣ 黑尖队' : '平民队'}
                    </span>
                  </div>

                  <div className="col-span-2 text-center font-bold text-slate-800">
                    {r.capturedPoints}分
                  </div>

                  <div className="col-span-3 text-right flex items-center justify-end gap-2">
                    <span
                      className={`font-black text-sm sm:text-base ${
                        r.scoreDelta > 0
                          ? 'text-orange-600'
                          : r.scoreDelta < 0
                            ? 'text-slate-600'
                            : 'text-slate-500'
                      }`}
                    >
                      {r.scoreDelta > 0 ? `+${r.scoreDelta}` : r.scoreDelta}
                    </span>
                    <span className="text-[10px] text-slate-500 font-semibold">
                      (总{r.totalScore > 0 ? `+${r.totalScore}` : r.totalScore})
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 底部操作区（下局先手 + 欢乐斗地主双光泽胶囊按钮） */}
      <div className="w-full max-w-3xl flex items-center justify-between sm:justify-center gap-4 relative shrink-0 px-2">
        <div className="sm:absolute sm:left-2 text-xs text-emerald-100/85 font-semibold flex items-center gap-1">
          <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>
            下局先手：<b className="text-amber-300">{nextStarter?.name}</b>
          </span>
        </div>

        <div className="flex items-center gap-3 sm:gap-5">
          <button
            onClick={onLeaveRoom}
            className="min-w-[110px] sm:min-w-[136px] py-2 sm:py-2.5 px-5 rounded-full btn-gloss-blue text-white font-black text-sm active:scale-95 transition cursor-pointer"
          >
            退出房间
          </button>

          {isHost ? (
            <button
              onClick={onNextRound}
              className="min-w-[120px] sm:min-w-[148px] py-2 sm:py-2.5 px-6 rounded-full btn-gloss-gold text-white font-black text-sm flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
            >
              <RotateCw className="w-4 h-4" /> 再来一局
            </button>
          ) : (
            <span className="text-xs text-sky-200/85 font-semibold">
              等待房主开启下一局...
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
