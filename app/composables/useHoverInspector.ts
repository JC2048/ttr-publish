import { ref } from 'vue'
import type { BeaconTag, CellIndex, CharmTag, FocalTileInfo, LineId, OwnedItemState, PieceInstance, VisualToken } from '~/engine/types'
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
      focal?: FocalTileInfo | null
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
      growthBadges?: GrowthBadgeSegment[]
      iconVisual?: VisualToken
      iconKind?: DetailIconKind
      cardKind?: DetailIconKind
      accentBorderColor?: string
    }

const inspected = ref<InspectedTarget | null>(null)

export function useHoverInspector() {
  function inspectCell(cell: CellIndex, piece: PieceInstance | null, tile: OwnedItemState | null, locked = false, focal: FocalTileInfo | null = null) {
    inspected.value = { kind: 'cell', cell, piece, tile, locked, focal }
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
