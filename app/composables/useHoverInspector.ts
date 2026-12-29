import { ref } from 'vue'
import type { KeywordId } from '~/data/keywords'
import type { BeaconTag, CellIndex, CharmTag, LineId, OwnedItemState, PieceInstance, VisualToken } from '~/engine/types'
import type { DetailIconKind } from './useItemDisplay'
import type { TooltipSection } from './usePieceTooltip'
import type { GrowthBadgeSegment } from './useGrowthBadges'

export type InspectedTarget =
  | {
      kind: 'cell'
      cell: CellIndex
      piece: PieceInstance | null
      tile: OwnedItemState | null
      locked?: boolean
    }
  | {
      kind: 'beacon'
      lineId: LineId
      beacon: OwnedItemState | null
    }
  | {
      kind: 'piece'
      piece: PieceInstance
    }
  | {
      kind: 'info'
      title: string
      category?: string
      rarity?: string
      description: string
      sections?: TooltipSection[]
      itemTag?: CharmTag | BeaconTag
      keywords?: readonly KeywordId[]
      growthBadges?: GrowthBadgeSegment[]
      iconVisual?: VisualToken
      iconKind?: DetailIconKind
      cardKind?: DetailIconKind
      accentBorderColor?: string
    }

const inspected = ref<InspectedTarget | null>(null)

export function useHoverInspector() {
  function inspectCell(cell: CellIndex, piece: PieceInstance | null, tile: OwnedItemState | null, locked = false) {
    inspected.value = { kind: 'cell', cell, piece, tile, locked }
  }

  function inspectBeacon(lineId: LineId, beacon: OwnedItemState | null) {
    inspected.value = { kind: 'beacon', lineId, beacon }
  }

  function inspectPiece(piece: PieceInstance) {
    inspected.value = { kind: 'piece', piece }
  }

  function inspectInfo(
    title: string,
    description: string,
    category?: string,
    extra?: {
      rarity?: string
      sections?: TooltipSection[]
      itemTag?: CharmTag | BeaconTag
      keywords?: readonly KeywordId[]
      growthBadges?: GrowthBadgeSegment[]
      iconVisual?: VisualToken
      iconKind?: DetailIconKind
      cardKind?: DetailIconKind
      accentBorderColor?: string
    }
  ) {
    inspected.value = { kind: 'info', title, description, category, ...extra }
  }

  function clearInspected() {
    inspected.value = null
  }

  return {
    inspected,
    inspectCell,
    inspectBeacon,
    inspectPiece,
    inspectInfo,
    clearInspected
  }
}
