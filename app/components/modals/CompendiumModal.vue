<script setup lang="ts">
import { computed, ref } from 'vue'
import { BEACONS } from '~/data/beacons'
import { BOSS_RULES } from '~/data/bosses'
import { CHARMS } from '~/data/charms'
import { ENGRAVINGS } from '~/data/engravings'
import { MATERIALS } from '~/data/materials'
import { TILES } from '~/data/tiles'
import { TRICKS } from '~/data/tricks'
import { VOLATILES } from '~/data/volatiles'
import { useHoverInspector } from '~/composables/useHoverInspector'
import type { VisualToken } from '~/engine/types'
import { useMetaStore, type CompendiumCategory } from '~/stores/useMetaStore'

type TabId = 'pieces' | 'tiles' | 'beacons' | 'charms' | 'tricks' | 'bosses'

const open = defineModel<boolean>('open', { default: false })
const metaStore = useMetaStore()
const { setInspected, clearInspected } = useHoverInspector()

const activeTab = ref<TabId>('pieces')

const tabs: readonly { id: TabId; label: string }[] = [
  { id: 'pieces', label: 'Pieces' },
  { id: 'tiles', label: 'Tiles' },
  { id: 'beacons', label: 'Beacons' },
  { id: 'charms', label: 'Charms' },
  { id: 'tricks', label: 'Tricks' },
  { id: 'bosses', label: 'Bosses' }
]

const lockedVisual: VisualToken = {
  icon: 'i-material-symbols-question-mark',
  bgClass: 'bg-slate-900',
  borderClass: 'border-slate-700',
  iconColorClass: 'text-slate-600'
}

function isUnlocked(cat: CompendiumCategory, id: string): boolean {
  return metaStore.meta.compendium.unlocked[cat].includes(id)
}

function inspectEntry(title: string, category: string, description: string, unlocked: boolean) {
  if (!unlocked) {
    setInspected({
      kind: 'info',
      title: 'Undiscovered',
      category,
      description: 'Obtain, use, or encounter this entry during a run to unlock it.'
    })
    return
  }
  setInspected({ kind: 'info', title, category, description })
}

const stdMaterials = computed(() => MATERIALS.filter(m => !m.volatileOnly))
const stdEngravings = computed(() => ENGRAVINGS.filter(e => !e.volatileOnly))
const volatileVariants = computed(() => [
  ...MATERIALS.filter(m => m.volatileOnly),
  ...ENGRAVINGS.filter(e => e.volatileOnly)
])
const minorBosses = computed(() => BOSS_RULES.filter(b => b.bossClass === 'minor'))
const majorBosses = computed(() => BOSS_RULES.filter(b => b.bossClass === 'major'))
</script>

<template>
  <UModal v-model:open="open" title="Compendium" :ui="{ content: 'max-w-5xl' }">
    <template #body>
      <div class="flex flex-col gap-3">
        <!-- Tabs -->
        <div class="flex items-center gap-1.5 flex-wrap">
          <UButton
            v-for="tab in tabs"
            :key="tab.id"
            size="xs"
            :color="activeTab === tab.id ? 'primary' : 'neutral'"
            :variant="activeTab === tab.id ? 'solid' : 'soft'"
            @click="activeTab = tab.id; clearInspected()"
          >
            {{ tab.label }}
          </UButton>
        </div>

        <div class="flex items-start gap-4 h-[60vh] min-h-0">
          <!-- Fixed Left Hover Inspector -->
          <aside class="w-56 shrink-0 self-start">
            <CommonHoverInspectorCard />
          </aside>

          <!-- Main Grid -->
          <div class="flex-1 h-full overflow-y-auto pr-1 space-y-4">
            <!-- PIECES -->
            <template v-if="activeTab === 'pieces'">
              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Materials ({{ stdMaterials.filter(m => isUnlocked('materials', m.id)).length }} / {{ stdMaterials.length }})
                </h3>
                <div class="flex flex-wrap gap-2.5">
                  <div
                    v-for="m in stdMaterials"
                    :key="m.id"
                    class="flex flex-col items-center gap-1 w-16"
                    @pointerenter="inspectEntry(m.name, 'Material', m.description, isUnlocked('materials', m.id))"
                    @pointerleave="clearInspected"
                  >
                    <CommonAppIcon
                      kind="piece"
                      size="sm"
                      :visual="isUnlocked('materials', m.id) ? m.visual : lockedVisual"
                      :name="isUnlocked('materials', m.id) ? m.name : 'Undiscovered'"
                      :description="isUnlocked('materials', m.id) ? m.description : 'Obtain or use to unlock.'"
                      suppress-floating-tooltip
                    />
                    <span class="text-[9px] text-center truncate w-full" :class="isUnlocked('materials', m.id) ? 'text-slate-300' : 'text-slate-600'">
                      {{ isUnlocked('materials', m.id) ? m.name : 'Undiscovered' }}
                    </span>
                  </div>
                </div>
              </section>

              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Engravings ({{ stdEngravings.filter(e => isUnlocked('engravings', e.id)).length }} / {{ stdEngravings.length }})
                </h3>
                <div class="flex flex-wrap gap-2.5">
                  <div
                    v-for="e in stdEngravings"
                    :key="e.id"
                    class="flex flex-col items-center gap-1 w-16"
                    @pointerenter="inspectEntry(e.name, 'Engraving', e.description, isUnlocked('engravings', e.id))"
                    @pointerleave="clearInspected"
                  >
                    <CommonAppIcon
                      kind="piece"
                      size="sm"
                      :visual="isUnlocked('engravings', e.id) ? e.visual : lockedVisual"
                      :name="isUnlocked('engravings', e.id) ? e.name : 'Undiscovered'"
                      :description="isUnlocked('engravings', e.id) ? e.description : 'Obtain or use to unlock.'"
                      suppress-floating-tooltip
                    />
                    <span class="text-[9px] text-center truncate w-full" :class="isUnlocked('engravings', e.id) ? 'text-slate-300' : 'text-slate-600'">
                      {{ isUnlocked('engravings', e.id) ? e.name : 'Undiscovered' }}
                    </span>
                  </div>
                </div>
              </section>

              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Volatiles ({{ VOLATILES.filter(v => isUnlocked('volatiles', v.id)).length }} / {{ VOLATILES.length }})
                </h3>
                <div class="flex flex-wrap gap-2.5">
                  <div
                    v-for="v in VOLATILES"
                    :key="v.id"
                    class="flex flex-col items-center gap-1 w-16"
                    @pointerenter="inspectEntry(v.name, 'Volatile', v.description, isUnlocked('volatiles', v.id))"
                    @pointerleave="clearInspected"
                  >
                    <CommonAppIcon
                      kind="volatile"
                      size="sm"
                      :visual="isUnlocked('volatiles', v.id) ? v.visual : lockedVisual"
                      :name="isUnlocked('volatiles', v.id) ? v.name : 'Undiscovered'"
                      :description="isUnlocked('volatiles', v.id) ? v.description : 'Obtain or use to unlock.'"
                      suppress-floating-tooltip
                    />
                    <span class="text-[9px] text-center truncate w-full" :class="isUnlocked('volatiles', v.id) ? 'text-slate-300' : 'text-slate-600'">
                      {{ isUnlocked('volatiles', v.id) ? v.name : 'Undiscovered' }}
                    </span>
                  </div>
                </div>
              </section>

              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Volatile Variants ({{ volatileVariants.filter(v => isUnlocked('volatileVariants', v.id)).length }} / {{ volatileVariants.length }})
                </h3>
                <div class="flex flex-wrap gap-2.5">
                  <div
                    v-for="v in volatileVariants"
                    :key="v.id"
                    class="flex flex-col items-center gap-1 w-16"
                    @pointerenter="inspectEntry(v.name, 'Volatile Variant', v.description, isUnlocked('volatileVariants', v.id))"
                    @pointerleave="clearInspected"
                  >
                    <CommonAppIcon
                      kind="volatile"
                      size="sm"
                      :visual="isUnlocked('volatileVariants', v.id) ? v.visual : lockedVisual"
                      :name="isUnlocked('volatileVariants', v.id) ? v.name : 'Undiscovered'"
                      :description="isUnlocked('volatileVariants', v.id) ? v.description : 'Obtain or use to unlock.'"
                      suppress-floating-tooltip
                    />
                    <span class="text-[9px] text-center truncate w-full" :class="isUnlocked('volatileVariants', v.id) ? 'text-slate-300' : 'text-slate-600'">
                      {{ isUnlocked('volatileVariants', v.id) ? v.name : 'Undiscovered' }}
                    </span>
                  </div>
                </div>
              </section>
            </template>

            <!-- TILES -->
            <section v-else-if="activeTab === 'tiles'">
              <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Tiles ({{ TILES.filter(t => isUnlocked('tiles', t.id)).length }} / {{ TILES.length }})
              </h3>
              <div class="flex flex-wrap gap-3">
                <div
                  v-for="t in TILES"
                  :key="t.id"
                  class="flex flex-col items-center gap-1 w-20"
                  @pointerenter="inspectEntry(t.name, t.category, t.description, isUnlocked('tiles', t.id))"
                  @pointerleave="clearInspected"
                >
                  <CommonAppIcon
                    kind="tile"
                    size="sm"
                    :visual="isUnlocked('tiles', t.id) ? t.visual : lockedVisual"
                    :name="isUnlocked('tiles', t.id) ? t.name : 'Undiscovered'"
                    :description="isUnlocked('tiles', t.id) ? t.description : 'Obtain or use to unlock.'"
                    :mastery-tier="metaStore.meta.compendium.mastery.tiles[t.id]"
                    suppress-floating-tooltip
                  />
                  <span class="text-[10px] text-center truncate w-full" :class="isUnlocked('tiles', t.id) ? 'text-slate-300' : 'text-slate-600'">
                    {{ isUnlocked('tiles', t.id) ? t.name : 'Undiscovered' }}
                  </span>
                </div>
              </div>
            </section>

            <!-- BEACONS -->
            <section v-else-if="activeTab === 'beacons'">
              <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Beacons ({{ BEACONS.filter(b => isUnlocked('beacons', b.id)).length }} / {{ BEACONS.length }})
              </h3>
              <div class="flex flex-wrap gap-3">
                <div
                  v-for="b in BEACONS"
                  :key="b.id"
                  class="flex flex-col items-center gap-1 w-20"
                  @pointerenter="inspectEntry(b.name, b.category, b.description, isUnlocked('beacons', b.id))"
                  @pointerleave="clearInspected"
                >
                  <CommonAppIcon
                    kind="beacon"
                    size="sm"
                    :visual="isUnlocked('beacons', b.id) ? b.visual : lockedVisual"
                    :name="isUnlocked('beacons', b.id) ? b.name : 'Undiscovered'"
                    :description="isUnlocked('beacons', b.id) ? b.description : 'Obtain or use to unlock.'"
                    :mastery-tier="metaStore.meta.compendium.mastery.beacons[b.id]"
                    suppress-floating-tooltip
                  />
                  <span class="text-[10px] text-center truncate w-full" :class="isUnlocked('beacons', b.id) ? 'text-slate-300' : 'text-slate-600'">
                    {{ isUnlocked('beacons', b.id) ? b.name : 'Undiscovered' }}
                  </span>
                </div>
              </div>
            </section>

            <!-- CHARMS -->
            <section v-else-if="activeTab === 'charms'">
              <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Charms ({{ CHARMS.filter(c => isUnlocked('charms', c.id)).length }} / {{ CHARMS.length }})
              </h3>
              <div class="flex flex-wrap gap-3">
                <div
                  v-for="c in CHARMS"
                  :key="c.id"
                  class="flex flex-col items-center gap-1 w-20"
                  @pointerenter="inspectEntry(c.name, c.category, c.description, isUnlocked('charms', c.id))"
                  @pointerleave="clearInspected"
                >
                  <CommonAppIcon
                    kind="charm"
                    size="sm"
                    :visual="isUnlocked('charms', c.id) ? c.visual : lockedVisual"
                    :name="isUnlocked('charms', c.id) ? c.name : 'Undiscovered'"
                    :description="isUnlocked('charms', c.id) ? c.description : 'Obtain or use to unlock.'"
                    :mastery-tier="metaStore.meta.compendium.mastery.charms[c.id]"
                    suppress-floating-tooltip
                  />
                  <span class="text-[10px] text-center truncate w-full" :class="isUnlocked('charms', c.id) ? 'text-slate-300' : 'text-slate-600'">
                    {{ isUnlocked('charms', c.id) ? c.name : 'Undiscovered' }}
                  </span>
                </div>
              </div>
            </section>

            <!-- TRICKS -->
            <section v-else-if="activeTab === 'tricks'">
              <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Tricks ({{ TRICKS.filter(t => isUnlocked('tricks', t.id)).length }} / {{ TRICKS.length }})
              </h3>
              <div class="flex flex-wrap gap-3">
                <div
                  v-for="t in TRICKS"
                  :key="t.id"
                  class="flex flex-col items-center gap-1 w-20"
                  @pointerenter="inspectEntry(t.name, t.category, t.description, isUnlocked('tricks', t.id))"
                  @pointerleave="clearInspected"
                >
                  <CommonAppIcon
                    kind="trick"
                    size="sm"
                    :visual="isUnlocked('tricks', t.id) ? t.visual : lockedVisual"
                    :name="isUnlocked('tricks', t.id) ? t.name : 'Undiscovered'"
                    :description="isUnlocked('tricks', t.id) ? t.description : 'Obtain or use to unlock.'"
                    suppress-floating-tooltip
                  />
                  <span class="text-[10px] text-center truncate w-full" :class="isUnlocked('tricks', t.id) ? 'text-slate-300' : 'text-slate-600'">
                    {{ isUnlocked('tricks', t.id) ? t.name : 'Undiscovered' }}
                  </span>
                </div>
              </div>
            </section>

            <!-- BOSSES -->
            <template v-else-if="activeTab === 'bosses'">
              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Minor Bosses ({{ minorBosses.filter(b => isUnlocked('bosses', b.id)).length }} / {{ minorBosses.length }})
                </h3>
                <div class="flex flex-wrap gap-3">
                  <div
                    v-for="b in minorBosses"
                    :key="b.id"
                    class="flex flex-col items-center gap-1 w-20"
                    @pointerenter="inspectEntry(b.name, 'Minor Boss', b.description, isUnlocked('bosses', b.id))"
                    @pointerleave="clearInspected"
                  >
                    <CommonAppIcon
                      kind="circle"
                      size="sm"
                      :visual="isUnlocked('bosses', b.id) ? b.visual : lockedVisual"
                      :name="isUnlocked('bosses', b.id) ? b.name : 'Undiscovered'"
                      :description="isUnlocked('bosses', b.id) ? b.description : 'Encounter to unlock.'"
                      suppress-floating-tooltip
                    />
                    <span class="text-[10px] text-center truncate w-full" :class="isUnlocked('bosses', b.id) ? 'text-slate-300' : 'text-slate-600'">
                      {{ isUnlocked('bosses', b.id) ? b.name : 'Undiscovered' }}
                    </span>
                  </div>
                </div>
              </section>

              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-amber-400/90 mb-2">
                  Major Bosses ({{ majorBosses.filter(b => isUnlocked('bosses', b.id)).length }} / {{ majorBosses.length }})
                </h3>
                <div class="flex flex-wrap gap-3">
                  <div
                    v-for="b in majorBosses"
                    :key="b.id"
                    class="flex flex-col items-center gap-1 w-20"
                    @pointerenter="inspectEntry(b.name, 'Major Boss (R6/R12+)', b.description, isUnlocked('bosses', b.id))"
                    @pointerleave="clearInspected"
                  >
                    <CommonAppIcon
                      kind="circle"
                      size="sm"
                      :visual="isUnlocked('bosses', b.id) ? b.visual : lockedVisual"
                      :name="isUnlocked('bosses', b.id) ? b.name : 'Undiscovered'"
                      :description="isUnlocked('bosses', b.id) ? b.description : 'Encounter to unlock.'"
                      suppress-floating-tooltip
                    />
                    <span class="text-[10px] text-center truncate w-full" :class="isUnlocked('bosses', b.id) ? 'text-slate-300' : 'text-slate-600'">
                      {{ isUnlocked('bosses', b.id) ? b.name : 'Undiscovered' }}
                    </span>
                  </div>
                </div>
              </section>
            </template>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
