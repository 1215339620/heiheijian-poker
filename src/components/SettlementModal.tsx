import React from 'react';
import { Crown, Flame, RotateCw, Scale, Trophy } from 'lucide-react';
import type { RoundSettlement } from '@shared/types';
import { useLandscape } from './LandscapeShell';
import { PlayingCard } from './PlayingCard';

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
  const winningLabel = settlement.winningTeam === 'BLACK_ACE' ? '黑尖队（♠A ♣A）' : '平民队';
  const nextStarter = settlement.playerResults.find((r) => r.seat === settlement.nextFirstSeat);

  return (
    <div className="absolute inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5">
      <div
        className={`w-full ${
          isCompactLandscape ? 'max-w-3xl rounded-2xl' : 'max-w-2xl rounded-2xl sm:rounded-3xl'
        } bg-[#0a2620] border border-amber-400/40 shadow-2xl overflow-hidden max-h-[96%] flex flex-col animate-float-in`}
      >
        {/* 头部结果横幅 */}
        <div
          className={`${
            isCompactLandscape ? 'px-4 py-2' : 'px-6 py-5'
          } border-b border-amber-500/20 text-center shrink-0 ${
            settlement.wasOffset
              ? 'bg-gradient-to-b from-slate-800/80 to-transparent'
              : 'bg-gradient-to-b from-amber-500/20 to-transparent'
          }`}
        >
          {!isCompactLandscape && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/35 border border-amber-400/30 text-amber-200 text-xs font-semibold mb-2">
              第 {settlement.roundNumber} 局结算 ·{' '}
              {settlement.isSoloBlackAce ? '独打局（双黑尖1人独占）' : '团队暗战局'}
            </div>
          )}

          <h2
            className={`${
              isCompactLandscape ? 'text-base sm:text-lg' : 'text-2xl sm:text-3xl'
            } font-black text-white flex items-center justify-center gap-2`}
          >
            {settlement.wasOffset ? (
              <>
                <Scale className={isCompactLandscape ? 'w-4 h-4 text-sky-300' : 'w-7 h-7 text-sky-300'} />
                <span>{winningLabel}先走，但分数被抵消！</span>
              </>
            ) : (
              <>
                <Trophy className={isCompactLandscape ? 'w-4 h-4 text-amber-400' : 'w-7 h-7 text-amber-400'} />
                <span className="text-amber-300">{winningLabel} 纯获胜！</span>
              </>
            )}
          </h2>

          <p className={`${isCompactLandscape ? 'text-[11px] mt-0.5' : 'text-xs sm:text-sm mt-1.5'} text-emerald-100/80`}>
            {settlement.wasOffset
              ? `跑牌胜方抓 ${settlement.winningTeamCaptured} 分 ≤ 负方抓 ${settlement.losingTeamCaptured} 分，抵消净得分 0`
              : `跑牌胜方抓 ${settlement.winningTeamCaptured} 分 > 负方抓 ${settlement.losingTeamCaptured} 分，净赢 ${settlement.netScoreValue} 分！`}
          </p>
        </div>

        {/* 核心抓分对比卡片 */}
        <div
          className={`overflow-y-auto ${
            isCompactLandscape ? 'p-2.5 space-y-2' : 'p-5 space-y-4'
          } flex-1 min-h-0`}
        >
          <div className={`grid grid-cols-3 ${isCompactLandscape ? 'gap-2' : 'gap-2.5'} text-center`}>
            <div className={`${isCompactLandscape ? 'p-1.5 rounded-xl' : 'p-3 rounded-2xl'} bg-amber-500/12 border border-amber-400/35`}>
              <div className="text-[10px] sm:text-[11px] text-amber-200/80">黑尖队抓分</div>
              <div className={`${isCompactLandscape ? 'text-lg' : 'text-2xl'} font-black text-amber-300`}>
                {settlement.blackAceCapturedPoints}
              </div>
            </div>
            <div className={`${isCompactLandscape ? 'p-1.5 rounded-xl' : 'p-3 rounded-2xl'} bg-emerald-500/12 border border-emerald-400/35`}>
              <div className="text-[10px] sm:text-[11px] text-emerald-200/80">平民队抓分</div>
              <div className={`${isCompactLandscape ? 'text-lg' : 'text-2xl'} font-black text-emerald-300`}>
                {settlement.ordinaryCapturedPoints}
              </div>
            </div>
            <div className={`${isCompactLandscape ? 'p-1.5 rounded-xl' : 'p-3 rounded-2xl'} bg-black/30 border border-slate-600/40`}>
              <div className="text-[10px] sm:text-[11px] text-slate-300/80">
                作废分
                {settlement.interceptedVoidPoints > 0 && (
                  <span className="text-rose-300 ml-1">
                    (含尾墩被压{settlement.interceptedVoidPoints})
                  </span>
                )}
              </div>
              <div className={`${isCompactLandscape ? 'text-lg' : 'text-2xl'} font-black text-slate-300`}>
                {settlement.voidedPoints}
              </div>
            </div>
          </div>

          {/* 玩家明细表（横屏用 2 列网格，一屏全展示无需滚动） */}
          <div className={isCompactLandscape ? 'grid grid-cols-2 gap-1.5' : 'space-y-2'}>
            {settlement.playerResults.map((r) => {
              const isMe = r.seat === mySeat;
              const isBlack = r.team === 'BLACK_ACE';
              return (
                <div
                  key={r.seat}
                  className={`${
                    isCompactLandscape
                      ? 'px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2'
                      : 'p-3 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5'
                  } border ${
                    isMe
                      ? 'bg-amber-400/10 border-amber-400/50'
                      : 'bg-black/25 border-emerald-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                        isBlack
                          ? 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                          : 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                      }`}
                    >
                      {isBlack ? '黑尖' : '平民'}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-white text-xs sm:text-sm flex items-center gap-1 truncate">
                        <span className="truncate">{r.name}</span>
                        {isMe && <span className="text-[10px] text-amber-300 shrink-0">(你)</span>}
                        {r.finishOrder === 1 && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] px-1 py-0.5 rounded bg-amber-400 text-slate-950 font-extrabold shrink-0">
                            <Crown className="w-2.5 h-2.5" /> 头游
                          </span>
                        )}
                        {r.finishOrder && r.finishOrder > 1 && (
                          <span className="text-[9px] px-1 rounded bg-white/10 text-emerald-200 shrink-0">
                            第{r.finishOrder}名
                          </span>
                        )}
                        {!r.finishOrder && (
                          <span className="text-[9px] px-1 rounded bg-rose-500/20 text-rose-300 shrink-0">
                            未走完
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-emerald-200/70">
                        抓分 <b className="text-amber-200">{r.capturedPoints}</b>
                        {r.voidedHandPoints > 0 && (
                          <span className="ml-1.5 text-slate-400">
                            (剩{r.voidedHandPoints}分废)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 剩余手牌预览（非紧凑模式显示） + 本局/总积分 */}
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    {!isCompactLandscape && r.remainingCards.length > 0 && (
                      <div className="flex -space-x-4 overflow-hidden max-w-[140px]">
                        {r.remainingCards.slice(0, 5).map((card) => (
                          <PlayingCard key={card.id} card={card} size="xs" />
                        ))}
                        {r.remainingCards.length > 5 && (
                          <span className="ml-5 self-center text-[10px] text-emerald-300/70">
                            +{r.remainingCards.length - 5}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm sm:text-base font-black ${
                          r.scoreDelta > 0
                            ? 'text-amber-300'
                            : r.scoreDelta < 0
                              ? 'text-rose-400'
                              : 'text-slate-300'
                        }`}
                      >
                        {r.scoreDelta > 0 ? `+${r.scoreDelta}` : r.scoreDelta}
                      </div>
                      <div className="text-[10px] text-emerald-200/70">
                        总 {r.totalScore > 0 ? `+${r.totalScore}` : r.totalScore}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 底部按钮（永远固定在底栏不滚动丢失） */}
        <div
          className={`${
            isCompactLandscape ? 'px-4 py-2' : 'px-5 py-4'
          } bg-black/35 border-t border-amber-500/20 flex items-center justify-between gap-3 shrink-0`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={onLeaveRoom}
              className="px-3.5 py-1.5 sm:py-2 rounded-xl bg-white/5 hover:bg-white/10 text-emerald-200 text-xs sm:text-sm font-semibold transition cursor-pointer shrink-0"
            >
              退出房间
            </button>
            <span className="text-[11px] text-emerald-200/80 hidden sm:flex items-center gap-1 truncate">
              <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              下局先手：<b className="text-amber-300">{nextStarter?.name}</b>
            </span>
          </div>

          {isHost ? (
            <button
              onClick={onNextRound}
              className="px-6 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-105 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/20 transition cursor-pointer shrink-0"
            >
              <RotateCw className="w-4 h-4" /> 再来一局
            </button>
          ) : (
            <div className="text-xs text-emerald-300/80">等待房主开启下一局...</div>
          )}
        </div>
      </div>
    </div>
  );
};
