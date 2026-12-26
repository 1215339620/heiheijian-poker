import React from 'react';
import {
  getCardPoints,
  isBigJoker,
  isBlackAce,
  isSmallJoker,
  RANK_LABELS,
  SUIT_SYMBOLS,
} from '@shared/rules';
import type { Card } from '@shared/types';

interface PlayingCardProps {
  card: Card;
  size?: 'xs' | 'sm' | 'md' | 'landscape' | 'lg';
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayingCardProps['size']>, string> = {
  xs: 'w-9 h-13 text-[10px] rounded-md',
  sm: 'w-12 h-[68px] text-xs rounded-lg',
  md: 'w-[56px] h-[82px] sm:w-[74px] sm:h-[106px] text-xs sm:text-sm rounded-xl',
  landscape: 'w-[70px] h-[102px] sm:w-[78px] sm:h-[112px] text-[15px] sm:text-base rounded-xl',
  lg: 'w-[68px] h-[98px] sm:w-[82px] sm:h-[118px] text-sm sm:text-base rounded-xl',
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  size = 'lg',
  selected = false,
  disabled = false,
  onClick,
  className = '',
}) => {
  const blackAce = isBlackAce(card);
  const smallJoker = isSmallJoker(card);
  const bigJoker = isBigJoker(card);
  const points = getCardPoints(card);
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds' || bigJoker;

  const bgClass = blackAce
    ? 'bg-gradient-to-b from-slate-900 via-zinc-900 to-amber-950 text-amber-200 border-amber-400 black-ace-glow'
    : bigJoker
      ? 'bg-gradient-to-b from-rose-50 via-amber-50 to-rose-100 text-rose-700 border-rose-300'
      : smallJoker
        ? 'bg-gradient-to-b from-slate-100 via-slate-50 to-slate-200 text-slate-900 border-slate-400'
        : 'bg-gradient-to-b from-white to-stone-100 border-stone-300';

  const textColor = blackAce
    ? 'text-amber-300'
    : isRed
      ? 'text-rose-600'
      : 'text-slate-900';

  const rankText = smallJoker ? '小' : bigJoker ? '大' : RANK_LABELS[card.rank];
  const suitSymbol = smallJoker || bigJoker ? '王' : SUIT_SYMBOLS[card.suit];

  return (
    <button
      type="button"
      disabled={disabled || !onClick}
      onClick={onClick}
      className={[
        'relative select-none border shadow-md transition-all duration-150 flex flex-col justify-between p-1.5 text-left shrink-0',
        SIZE_CLASSES[size],
        bgClass,
        selected
          ? size === 'landscape'
            ? '-translate-y-3 ring-2 ring-amber-400 shadow-xl z-20'
            : '-translate-y-4 sm:-translate-y-5 ring-2 ring-amber-400 shadow-xl z-20'
          : '',
        onClick && !disabled ? 'cursor-pointer hover:-translate-y-1.5 active:scale-95' : 'cursor-default',
        disabled ? 'opacity-60' : '',
        className,
      ].join(' ')}
    >
      {/* 左上角点数与花色 */}
      <div className={`leading-none font-bold flex flex-col items-center w-fit ${textColor}`}>
        <span className="tracking-tighter">{rankText}</span>
        <span className={size === 'xs' ? 'text-[9px]' : 'text-[0.85em]'}>{suitSymbol}</span>
      </div>

      {/* 中央大花色/标识 */}
      <div className="flex-1 flex flex-col items-center justify-center pointer-events-none">
        {blackAce ? (
          <>
            <span className={size === 'xs' ? 'text-base' : size === 'sm' ? 'text-xl' : 'text-3xl'}>
              {SUIT_SYMBOLS[card.suit]}
            </span>
            {size !== 'xs' && (
              <span className="mt-0.5 px-1 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-[9px] font-bold tracking-wider text-amber-200">
                黑尖
              </span>
            )}
          </>
        ) : smallJoker || bigJoker ? (
          <>
            <span className={size === 'xs' ? 'text-sm font-black' : 'text-xl font-black'}>
              {bigJoker ? '👑' : '🃏'}
            </span>
            {size !== 'xs' && (
              <span
                className={`mt-0.5 px-1 rounded text-[9px] font-bold ${
                  bigJoker ? 'bg-rose-600 text-white' : 'bg-slate-800 text-white'
                }`}
              >
                {bigJoker ? '红王' : '黑王'}
              </span>
            )}
          </>
        ) : (
          <span
            className={`${textColor} opacity-90 ${
              size === 'xs' ? 'text-sm' : size === 'sm' ? 'text-lg' : 'text-2xl sm:text-3xl'
            }`}
          >
            {SUIT_SYMBOLS[card.suit]}
          </span>
        )}
      </div>

      {/* 5/10/K 分牌角标 */}
      {points > 0 && size !== 'xs' && (
        <span className="absolute top-1 right-1 px-1 py-0.5 rounded-full bg-amber-500 text-slate-950 font-extrabold text-[9px] leading-tight shadow-sm">
          {points}分
        </span>
      )}

      {/* 右下角倒置小标（大尺寸显示） */}
      {(size === 'md' || size === 'landscape' || size === 'lg') && (
        <div
          className={`leading-none font-bold flex flex-col items-center w-fit self-end rotate-180 opacity-75 text-[0.78em] ${textColor}`}
        >
          <span>{rankText}</span>
        </div>
      )}
    </button>
  );
};
