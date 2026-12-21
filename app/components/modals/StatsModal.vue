<script setup lang="ts">
import { computed } from 'vue'
import { getDifficultyTierDef } from '~/data/difficultyTiers'
import { formatHp } from '~/engine/config'
import { getBeaconDef, getCharmDef, getTileDef, getTrickDef } from '~/engine/factories'
import { useMetaStore } from '~/stores/useMetaStore'

const open = defineModel<boolean>('open', { default: false })
const metaStore = useMetaStore()

const s = computed(() => metaStore.meta.stats)

const winRate = computed(() => {
  if (s.value.runsPlayed <= 0) return '0%'
  return `${Math.round((s.value.runsWon / s.value.runsPlayed) * 100)}%`
})

const highestTierLabel = computed(() => {
  const t = s.value.highestTierCleared
  if (t === null) return '—'
  const def = getDifficultyTierDef(t)
  return `${def.label} · ${def.name}`
})

function findTopItem(
  map: Record<string, number>,
  lookupName: (id: string) => string | undefined
): { name: string; count: number } | null {
  let bestId: string | null = null
  let bestCount = 0
  for (const [id, count] of Object.entries(map)) {
    if (count > bestCount) {
      bestId = id
      bestCount = count
    }
  }
  if (!bestId) return null
  return { name: lookupName(bestId) ?? bestId, count: bestCount }
}

const favCharm = computed(() => findTopItem(s.value.itemUsage.charms, id => getCharmDef(id)?.name))
const favBeacon = computed(() => findTopItem(s.value.itemUsage.beacons, id => getBeaconDef(id)?.name))
const favTile = computed(() => findTopItem(s.value.itemUsage.tiles, id => getTileDef(id)?.name))
const favTrick = computed(() => findTopItem(s.value.itemUsage.tricks, id => getTrickDef(id)?.name))
</script>

<template>
  <UModal v-model:open="open" title="Lifetime Statistics" :ui="{ content: 'max-w-4xl' }">
    <template #body>
      <div class="flex flex-col gap-4 max-h-[75vh] overflow-y-auto pr-1">
        <!-- Core Overview -->
        <div>
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Core Overview
          </div>
          <div class="grid grid-cols-5 gap-2.5 text-center">
            <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
              <div class="text-[10px] uppercase tracking-wider text-slate-400">Runs Played</div>
              <div class="mt-1 text-2xl font-black text-slate-50 tabular-nums">{{ s.runsPlayed }}</div>
            </div>
            <div class="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
              <div class="text-[10px] uppercase tracking-wider text-emerald-300/80">Runs Won</div>
              <div class="mt-1 text-2xl font-black text-emerald-400 tabular-nums">
                {{ s.runsWon }}
                <span class="text-xs font-bold text-emerald-300/80">({{ winRate }})</span>
              </div>
            </div>
            <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
              <div class="text-[10px] uppercase tracking-wider text-slate-400">Max Round</div>
              <div class="mt-1 text-2xl font-black text-amber-400 tabular-nums">R{{ s.maxRoundAchieved }}</div>
            </div>
            <div class="rounded-xl border border-sky-500/30 bg-sky-950/20 p-3">
              <div class="text-[10px] uppercase tracking-wider text-sky-300/80">Best Hit</div>
              <div class="mt-1 text-2xl font-black text-sky-400 tabular-nums">{{ formatHp(s.bestHit) }}</div>
            </div>
            <div class="rounded-xl border border-rose-500/30 bg-rose-950/20 p-3">
              <div class="text-[10px] uppercase tracking-wider text-rose-300/80">Total Damage</div>
              <div class="mt-1 text-2xl font-black text-rose-400 tabular-nums">{{ formatHp(s.totalDamageDealt) }}</div>
            </div>
          </div>
        </div>

        <!-- Records & Milestones -->
        <div>
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Records &amp; Milestones
          </div>
          <div class="grid grid-cols-5 gap-2.5 text-center">
            <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div class="text-[10px] uppercase tracking-wider text-slate-400">Highest Tier</div>
              <div class="mt-1 text-xs font-extrabold text-amber-300">{{ highestTierLabel }}</div>
            </div>
            <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div class="text-[10px] uppercase tracking-wider text-slate-400">Win Streak</div>
              <div class="mt-1 text-lg font-black text-emerald-400 tabular-nums">
                {{ s.currentWinStreak }}
                <span class="text-[11px] font-semibold text-slate-400">/ Best {{ s.bestWinStreak }}</span>
              </div>
            </div>
            <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div class="text-[10px] uppercase tracking-wider text-slate-400">Fastest Victory</div>
              <div class="mt-1 text-lg font-black text-sky-300 tabular-nums">
                {{ s.fastestVictoryTurns !== null ? `${s.fastestVictoryTurns}t` : '—' }}
              </div>
            </div>
            <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div class="text-[10px] uppercase tracking-wider text-slate-400">Biggest Fork</div>
              <div class="mt-1 text-lg font-black text-rose-400 tabular-nums">{{ formatHp(s.biggestFork) }}</div>
            </div>
            <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div class="text-[10px] uppercase tracking-wider text-slate-400">Most Coins Held</div>
              <div class="mt-1 text-lg font-black text-amber-400 tabular-nums">${{ s.mostCoinsHeld }}</div>
            </div>
          </div>
        </div>

        <!-- Lifetime Totals -->
        <div>
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Lifetime Totals
          </div>
          <div class="grid grid-cols-7 gap-2 text-center text-xs">
            <div class="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div class="text-[9px] uppercase text-slate-400">Lines Scored</div>
              <div class="mt-0.5 text-base font-black text-slate-100 tabular-nums">{{ s.linesScored }}</div>
            </div>
            <div class="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div class="text-[9px] uppercase text-slate-400">Forks</div>
              <div class="mt-0.5 text-base font-black text-rose-400 tabular-nums">{{ s.forksTriggered }}</div>
            </div>
            <div class="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div class="text-[9px] uppercase text-slate-400">Wipes Survived</div>
              <div class="mt-0.5 text-base font-black text-orange-400 tabular-nums">{{ s.wipesSurvived }}</div>
            </div>
            <div class="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div class="text-[9px] uppercase text-slate-400">Pieces Placed</div>
              <div class="mt-0.5 text-base font-black text-sky-400 tabular-nums">{{ s.piecesPlaced }}</div>
            </div>
            <div class="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div class="text-[9px] uppercase text-slate-400">Volatiles Used</div>
              <div class="mt-0.5 text-base font-black text-orange-300 tabular-nums">{{ s.volatilesConsumed }}</div>
            </div>
            <div class="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div class="text-[9px] uppercase text-slate-400">Tricks Played</div>
              <div class="mt-0.5 text-base font-black text-purple-400 tabular-nums">{{ s.tricksPlayed }}</div>
            </div>
            <div class="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div class="text-[9px] uppercase text-slate-400">Coins Spent</div>
              <div class="mt-0.5 text-base font-black text-amber-400 tabular-nums">${{ s.coinsSpent }}</div>
            </div>
          </div>
        </div>

        <!-- Most Used Favorites -->
        <div>
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Most Used
          </div>
          <div class="grid grid-cols-4 gap-2.5 text-xs">
            <div class="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 flex items-center justify-between">
              <div>
                <div class="text-[9px] uppercase text-slate-400">Charm</div>
                <div class="font-bold text-slate-100">{{ favCharm?.name ?? '—' }}</div>
              </div>
              <span v-if="favCharm" class="text-[11px] font-black text-amber-400 tabular-nums">×{{ favCharm.count }}</span>
            </div>
            <div class="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 flex items-center justify-between">
              <div>
                <div class="text-[9px] uppercase text-slate-400">Beacon</div>
                <div class="font-bold text-slate-100">{{ favBeacon?.name ?? '—' }}</div>
              </div>
              <span v-if="favBeacon" class="text-[11px] font-black text-sky-400 tabular-nums">×{{ favBeacon.count }}</span>
            </div>
            <div class="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 flex items-center justify-between">
              <div>
                <div class="text-[9px] uppercase text-slate-400">Tile</div>
                <div class="font-bold text-slate-100">{{ favTile?.name ?? '—' }}</div>
              </div>
              <span v-if="favTile" class="text-[11px] font-black text-emerald-400 tabular-nums">×{{ favTile.count }}</span>
            </div>
            <div class="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 flex items-center justify-between">
              <div>
                <div class="text-[9px] uppercase text-slate-400">Trick</div>
                <div class="font-bold text-slate-100">{{ favTrick?.name ?? '—' }}</div>
              </div>
              <span v-if="favTrick" class="text-[11px] font-black text-purple-400 tabular-nums">×{{ favTrick.count }}</span>
            </div>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
