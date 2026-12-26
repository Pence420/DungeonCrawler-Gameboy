import React, { useState } from 'react';
import { Flame, RefreshCw, ScrollText, Shield, X } from 'lucide-react';
import {
  ActiveQuest,
  CAMP_UPGRADES,
  CampUpgradeId,
  QUEST_POOL,
  QuestId,
} from '../game/types';

interface CampModalProps {
  open: boolean;
  onClose: () => void;
  lang: 'id' | 'en';
  campShards: number;
  campUpgrades: Record<CampUpgradeId, number>;
  quests: ActiveQuest[];
  onBuyUpgrade: (id: CampUpgradeId) => void;
  onClaimQuest: (id: QuestId) => void;
  onRefreshQuests: () => void;
}

export const CampModal: React.FC<CampModalProps> = ({
  open,
  onClose,
  lang,
  campShards,
  campUpgrades,
  quests,
  onBuyUpgrade,
  onClaimQuest,
  onRefreshQuests,
}) => {
  const [tab, setTab] = useState<'upgrades' | 'quests'>('upgrades');
  if (!open) return null;

  const isId = lang === 'id';
  const claimableCount = quests.filter((q) => {
    const def = QUEST_POOL.find((d) => d.id === q.id);
    return def && !q.claimed && q.progress >= def.goal;
  }).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] rounded-xl border border-white/15 bg-[#18191e] text-[#f1f0ea] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Flame className="h-4 w-4 text-[#e0b86b]" />
            <div>
              <h2 className="font-pixel text-[11px] tracking-wide">
                {isId ? 'MOSS CAMP' : 'MOSS CAMP'}
              </h2>
              <p className="text-[11px] text-[#9b9aa3]">
                {isId ? 'Upgrade permanen & papan misi' : 'Permanent gear & quest board'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono-num text-xs font-semibold text-[#e0b86b]">
              {campShards} Shards
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close camp"
              className="rounded-md p-1 text-[#9b9aa3] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/10 px-5 pt-2 gap-4">
          <button
            type="button"
            onClick={() => setTab('upgrades')}
            className={`flex items-center gap-1.5 pb-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'upgrades'
                ? 'border-[#e0b86b] text-[#f5f4ef]'
                : 'border-transparent text-[#8b8a93] hover:text-[#d5d4cc]'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            <span>{isId ? 'Upgrade NPC' : 'NPC Upgrades'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('quests')}
            className={`flex items-center gap-1.5 pb-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'quests'
                ? 'border-[#e0b86b] text-[#f5f4ef]'
                : 'border-transparent text-[#8b8a93] hover:text-[#d5d4cc]'
            }`}
          >
            <ScrollText className="h-3.5 w-3.5" />
            <span>
              {isId ? 'Misi' : 'Quests'}
              {claimableCount > 0 ? ` (${claimableCount})` : ''}
            </span>
          </button>
        </div>

        {/* Content */}
        <div className="max-h-[60dvh] overflow-y-auto p-5 space-y-3">
          {tab === 'upgrades' ? (
            <>
              {CAMP_UPGRADES.map((u) => {
                const lv = campUpgrades[u.id] ?? 0;
                const maxed = lv >= u.maxLevel;
                const cost = u.baseCost + lv * u.costStep;
                const canAfford = !maxed && campShards >= cost;
                return (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#f2f1ec]">
                        <span>{isId ? u.nameId : u.nameEn}</span>
                        <span className="font-mono-num text-[10px] text-[#9b9aa3]">
                          Lv {lv}/{u.maxLevel}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#8b8a93]">
                        {isId ? `${u.npcId} · ${u.descId}` : `${u.npcEn} · ${u.descEn}`}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onBuyUpgrade(u.id)}
                      className={`whitespace-nowrap rounded-md px-3 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                        maxed
                          ? 'bg-white/[0.06] text-[#8b8a93] cursor-default'
                          : canAfford
                            ? 'bg-[#e0b86b] text-[#17181c] hover:bg-[#ecd08f]'
                            : 'bg-white/[0.06] text-[#6d6c75] cursor-not-allowed'
                      }`}
                    >
                      {maxed ? 'MAX' : `${cost} Sh`}
                    </button>
                  </div>
                );
              })}
              <p className="pt-1 text-[11px] text-[#787780]">
                {isId
                  ? 'Shard didapat dari mengalahkan monster, membuka rahasia, dan menyelesaikan misi.'
                  : 'Earn Shards by slaying foes, finding secrets, and completing quests.'}
              </p>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between pb-1">
                <span className="text-[11px] text-[#8b8a93]">
                  {isId ? 'Progres tersimpan lintas run' : 'Progress carries across runs'}
                </span>
                <button
                  type="button"
                  onClick={onRefreshQuests}
                  className="flex items-center gap-1 rounded-md bg-white/[0.06] px-2.5 py-1 text-[11px] text-[#c9c8c0] hover:bg-white/12 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{isId ? 'Acak' : 'Reroll'}</span>
                </button>
              </div>
              {quests.map((q) => {
                const def = QUEST_POOL.find((d) => d.id === q.id);
                if (!def) return null;
                const done = q.progress >= def.goal;
                const pct = Math.min(100, Math.round((q.progress / def.goal) * 100));
                return (
                  <div
                    key={q.id}
                    className="rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#f2f1ec]">
                        {isId ? def.titleId : def.titleEn}
                      </span>
                      {q.claimed ? (
                        <span className="text-[10px] font-semibold text-[#8b8a93]">
                          {isId ? 'DIKLAIM' : 'CLAIMED'}
                        </span>
                      ) : done ? (
                        <button
                          type="button"
                          onClick={() => onClaimQuest(q.id)}
                          className="whitespace-nowrap rounded-md bg-[#e0b86b] px-2.5 py-1 text-[11px] font-semibold text-[#17181c] hover:bg-[#ecd08f] cursor-pointer"
                        >
                          +{def.rewardShards} Sh
                        </button>
                      ) : (
                        <span className="font-mono-num text-[11px] text-[#b4b3ab]">
                          {q.progress}/{def.goal}
                        </span>
                      )}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#e0b86b] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
