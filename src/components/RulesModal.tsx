import React from 'react';
import { X, ShieldAlert, Flame, Coins, Users } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="absolute inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5">
      <div className="bg-[#0a2620] border border-amber-500/30 rounded-2xl max-w-2xl w-full max-h-[94%] flex flex-col shadow-2xl overflow-hidden animate-float-in">
        <div className="flex items-center justify-between px-4 py-2.5 sm:px-5 sm:py-4 border-b border-amber-500/20 bg-black/25 shrink-0">
          <div>
            <h2 className="text-base sm:text-xl font-bold text-amber-300">
              紫云-黑黑A · 规则速查
            </h2>
            <p className="text-[11px] sm:text-xs text-emerald-200/70 mt-0.5">
              暗阵营找队友 · 跟花色压牌 · 七级炸弹 · 5/10/K抓分抵消
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 sm:p-2 rounded-lg text-emerald-200/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-5 space-y-4 text-xs sm:text-sm text-emerald-50/90 leading-relaxed flex-1 min-h-0">
          {/* 阵营与发牌 */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 font-bold text-amber-300 text-base">
              <Users className="w-4 h-4" /> 1. 暗阵营、发牌与「3」的处理
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-emerald-100/85">
              <li>
                <b>3 人或 4 人，1 副牌（54 张）</b>。4 人局先手及顺时针下一家各发 14 张，另两家各 13 张；顺时针出牌。
              </li>
              <li>
                <b>暗阵营</b>：持 <b>♠A / ♣A</b> 者为<b>黑尖队</b>，其余为<b>平民队</b>。两张黑尖分属两人为 2v2（或 2v1），一人独占为 1v3（或 1v2）独打。
              </li>
              <li>
                <b>先手</b>：第一局默认持 <b>♠3</b> 先出（也支持房主自定义先手）；后续局由<b>上局赢家中先出完牌者</b>先出。
              </li>
              <li>
                <b>弃 3 规则</b>：手里只有 1~2 张 3 时，开局自动亮牌弃掉；若有 <b>3 个 3 或 4 个 3</b> 则暗留当炸弹，不亮牌。
              </li>
            </ul>
          </section>

          {/* 花色压牌 */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 font-bold text-amber-300 text-base">
              <ShieldAlert className="w-4 h-4" /> 2. 跟花色单张 & 同花色对子（无顺子/连对/飞机）
            </h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="bg-black/25 rounded-xl p-3 border border-emerald-700/40">
                <div className="font-semibold text-amber-200 mb-1">单张规则</div>
                <p className="text-xs text-emerald-100/80 space-y-1">
                  • 同花色大压小：<code className="text-amber-300">2 &gt; 红A &gt; K &gt; ... &gt; 4</code><br />
                  • <b>小王</b>属黑色：可压黑桃/梅花普通牌，压不了黑尖。<br />
                  • <b>大王</b>属红色：可压红桃/方块普通牌，<b>大王不能压小王</b>。<br />
                  • <b>单张黑尖（♠A / ♣A）</b>全场最大单张，可压所有单张及大/小王；两张黑尖同级不可互压。
                </p>
              </div>
              <div className="bg-black/25 rounded-xl p-3 border border-emerald-700/40">
                <div className="font-semibold text-amber-200 mb-1">对子规则</div>
                <p className="text-xs text-emerald-100/80">
                  • 对子由两种不同花色组成（如 ♠5+♥5），下家必须用<b>完全相同花色组合且点数更大</b>的对子（如 ♠8+♥8）才能压。<br />
                  • <b>三条不能压对子</b>！需用杂色 510K 及以上炸弹压对子。
                </p>
              </div>
            </div>
          </section>

          {/* 七级炸弹 */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 font-bold text-amber-300 text-base">
              <Flame className="w-4 h-4" /> 3. 七级炸弹大小阶梯（从大到小）
            </h3>
            <div className="space-y-1.5 text-xs">
              {[
                ['Lv.7 顶级', '双黑尖 (♠A+♣A) / 两黑一红尖', '全场最大，压一切牌型与炸弹', 'border-amber-400/60 bg-amber-500/15 text-amber-200'],
                ['Lv.6', '纯色 5-10-K（同花色）', '花色大小：♠黑桃 > ♣梅花 > ♥红桃 > ♦方块', 'border-emerald-500/40 bg-emerald-950/60'],
                ['Lv.5', '双王炸（大王 + 小王）', '压四条及以下所有炸弹与单/对', 'border-emerald-500/40 bg-emerald-950/60'],
                ['Lv.4', '四条炸弹（4 张同点数）', '含四个3；压红黑尖、杂色510K、三条、对子、单张', 'border-emerald-500/40 bg-emerald-950/60'],
                ['Lv.3', '红黑尖（1红A + 1黑A）', '大过杂色 5-10-K，小于四条与纯色 5-10-K', 'border-emerald-500/40 bg-emerald-950/60'],
                ['Lv.2', '杂色 5-10-K（异色）', '大过三条，可压对子与单张', 'border-emerald-500/40 bg-emerald-950/60'],
                ['Lv.1', '三条（3 张同点数）', '单张炸弹：可压黑尖/大小王等所有单张，但不能压对子', 'border-emerald-500/40 bg-emerald-950/60'],
              ].map(([lv, name, desc, cls]) => (
                <div
                  key={lv}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 rounded-lg border ${cls}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-amber-300 w-16 shrink-0">{lv}</span>
                    <span className="font-semibold text-white">{name}</span>
                  </div>
                  <span className="text-emerald-200/80 text-[11px]">{desc}</span>
                </div>
              ))}
            </div>
          </section>

          {/* 抓分与抵消 */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 font-bold text-amber-300 text-base">
              <Coins className="w-4 h-4" /> 4. 抓分、结束条件与积分抵消
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-emerald-100/85">
              <li>
                <b>5 = 5 分，10 = 10 分，K = 10 分</b>（共 100 分）。一轮出牌无人压过时，最大牌方收走本轮桌面分池。
              </li>
              <li>
                <b>结束条件与尾墩拦截</b>：任意一队全员出完牌即锁定跑牌胜方；若最后一轮桌面上有 5/10/K 分（例如最后一张是红桃 5），需停留等待剩余对手表态：<b>无人压住</b>则分归赢家，<b>若对手压住</b>则本轮分数作废（双方均不得分）并立即结算。
              </li>
              <li>
                <b>未出牌作废 & 分数抵消</b>：未走完玩家手里剩下的 5/10/K 作废不算；双方已抓到的分进行抵消——先走完的队伍若抓分高于对方，则赢得净分差；若对方抓分更高（或持平），则分数抵消，本局未赢得得分值。
              </li>
            </ul>
          </section>
        </div>

        <div className="px-4 py-2.5 sm:px-5 sm:py-3 border-t border-amber-500/20 bg-black/25 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition cursor-pointer"
          >
            我懂了，开打！
          </button>
        </div>
      </div>
    </div>
  );
};
