import type { GameConfig } from './config'
import { getEffectiveBossRuleId, getEffectiveMaterial, getMirroredMaterialForCell, hasActiveCharm, isCharmActive } from './effects'
import { getBossRuleDef, getCharmDef } from './factories'
import { resolveCopySnapshots } from './scoringPipeline'
import {
  EDGE_CELLS,
  LINE_ORDER,
  STANDARD_LINES,
  type CellIndex,
  type CombatState,
  type CompletedLine,
  type PieceInstance
} from './types'

/**
 * Wrap-around diagonals enabled strictly for the player when holding Torus Lens.
 */
const TORUS_WRAP_LINES: readonly { id: string; cells: readonly [CellIndex, CellIndex, CellIndex] }[] = [
  { id: 'TORUS_0', cells: [0, 5, 7] },
  { id: 'TORUS_1', cells: [2, 3, 7] },
  { id: 'TORUS_2', cells: [1, 3, 8] },
  { id: 'TORUS_3', cells: [1, 5, 6] }
] as const

const BENT_PRISM_LINES: readonly { id: string; cells: readonly [CellIndex, CellIndex, CellIndex] }[] = [
  { id: 'BENT_0', cells: [1, 4, 5] }, // Top -> Center -> Right
  { id: 'BENT_1', cells: [5, 4, 7] }, // Right -> Center -> Bottom
  { id: 'BENT_2', cells: [3, 4, 7] }, // Left -> Center -> Bottom
  { id: 'BENT_3', cells: [1, 4, 3] }  // Top -> Center -> Left
] as const

export function hasTorusLens(state: CombatState): boolean {
  return state.charms.some(c => {
    if (!isCharmActive(state, c.uid)) return false
    const def = getCharmDef(c.defId)
    return Boolean(def?.enablesTorus)
  })
}

export function hasBentPrism(state: CombatState): boolean {
  return state.charms.some(c => {
    if (!isCharmActive(state, c.uid)) return false
    const def = getCharmDef(c.defId)
    return Boolean(def?.enablesBentPrism)
  })
}

export function hasDoubleAgent(state: CombatState): boolean {
  return state.charms.some(c => {
    if (!isCharmActive(state, c.uid)) return false
    const def = getCharmDef(c.defId)
    return Boolean(def?.enablesDoubleAgent)
  })
}

export function detectPlayerLines(
  state: CombatState,
  opts?: { skipAmberCompletionCheck?: boolean }
): CompletedLine[] {
  const lines: CompletedLine[] = []
  const grid = state.grid

  // Amber (or mirrored Amber) cannot trigger a line score when it is the completing piece.
  if (
    !opts?.skipAmberCompletionCheck
    && state.lastPlacedBy === 'player'
    && state.lastPlacedCell !== null
  ) {
    const placed = grid[state.lastPlacedCell]
    if (
      placed
      && (
        getEffectiveMaterial(placed) === 'amber'
        || getMirroredMaterialForCell(state, state.lastPlacedCell) === 'amber'
      )
    ) {
      return []
    }
  }

  const isCellAmber = (cell: CellIndex, p: PieceInstance): boolean => (
    getEffectiveMaterial(p) === 'amber' || getMirroredMaterialForCell(state, cell) === 'amber'
  )

  const doubleAgent = hasDoubleAgent(state)

  for (const lineId of LINE_ORDER) {
    const [a, b, c] = STANDARD_LINES[lineId]
    if (
      grid[a]?.owner === 'player'
      && grid[b]?.owner === 'player'
      && grid[c]?.owner === 'player'
    ) {
      // A line made of 3 Amber pieces remains dormant and does not score.
      if (
        isCellAmber(a, grid[a]!)
        && isCellAmber(b, grid[b]!)
        && isCellAmber(c, grid[c]!)
      ) {
        continue
      }
      lines.push({
        id: lineId,
        beaconLineId: lineId,
        cells: [a, b, c],
        isDiagonal: lineId === 'D0' || lineId === 'D1'
      })
    } else if (doubleAgent) {
      const cells = [a, b, c] as const
      const playerCells = cells.filter(cell => grid[cell]?.owner === 'player')
      const enemyEdgeCells = cells.filter(
        cell => grid[cell]?.owner === 'enemy' && EDGE_CELLS.includes(cell)
      )
      if (playerCells.length === 2 && enemyEdgeCells.length === 1) {
        if (playerCells.every(cell => isCellAmber(cell, grid[cell]!))) {
          continue
        }
        lines.push({
          id: lineId,
          beaconLineId: lineId,
          cells: [a, b, c],
          isDiagonal: lineId === 'D0' || lineId === 'D1',
          isTrojan: true
        })
      }
    }
  }

  if (hasBentPrism(state)) {
    for (const bent of BENT_PRISM_LINES) {
      const [a, b, c] = bent.cells
      if (
        grid[a]?.owner === 'player'
        && grid[b]?.owner === 'player'
        && grid[c]?.owner === 'player'
      ) {
        if (
          isCellAmber(a, grid[a]!)
          && isCellAmber(b, grid[b]!)
          && isCellAmber(c, grid[c]!)
        ) {
          continue
        }
        lines.push({
          id: bent.id,
          beaconLineId: null,
          cells: [a, b, c],
          isDiagonal: false,
          isRefracted: true
        })
      }
    }
  }

  if (hasTorusLens(state)) {
    for (const torus of TORUS_WRAP_LINES) {
      const [a, b, c] = torus.cells
      if (
        grid[a]?.owner === 'player'
        && grid[b]?.owner === 'player'
        && grid[c]?.owner === 'player'
      ) {
        if (
          isCellAmber(a, grid[a]!)
          && isCellAmber(b, grid[b]!)
          && isCellAmber(c, grid[c]!)
        ) {
          continue
        }
        lines.push({
          id: torus.id,
          beaconLineId: null,
          cells: [a, b, c],
          isDiagonal: true,
          isTorus: true
        })
      }
    }
  }

  return lines
}

export function detectAiLines(grid: readonly (PieceInstance | null)[]): CompletedLine[] {
  const lines: CompletedLine[] = []
  for (const lineId of LINE_ORDER) {
    const [a, b, c] = STANDARD_LINES[lineId]
    if (
      grid[a]?.owner === 'enemy'
      && grid[b]?.owner === 'enemy'
      && grid[c]?.owner === 'enemy'
    ) {
      lines.push({
        id: lineId,
        beaconLineId: lineId,
        cells: [a, b, c],
        isDiagonal: lineId === 'D0' || lineId === 'D1'
      })
    }
  }
  return lines
}

/**
 * Pure non-mutating preview of lines completed if `piece` were placed on `targetCell`.
 */
export function previewPlacementLines(
  state: CombatState,
  piece: PieceInstance,
  targetCell: CellIndex,
  config: GameConfig
): { lines: CompletedLine[]; forkMult: number } {
  if (
    state.grid[targetCell] !== null
    || state.sealedCells.includes(targetCell)
    || state.crackedCells.includes(targetCell)
  ) {
    return { lines: [], forkMult: 1 }
  }
  // Amber (or mirrored Amber) cannot trigger a line score as the completing piece.
  const clonedGrid = state.grid.slice()
  clonedGrid[targetCell] = piece
  const previewState = { ...state, grid: clonedGrid, lastPlacedCell: targetCell, lastPlacedBy: 'player' as const }
  if (
    getEffectiveMaterial(piece) === 'amber'
    || getMirroredMaterialForCell(previewState, targetCell) === 'amber'
  ) {
    return { lines: [], forkMult: 1 }
  }
  const lines = detectPlayerLines(
    previewState,
    { skipAmberCompletionCheck: true }
  )
  const hasTrifurca = hasActiveCharm(state, 'trifurca')
  const effectiveLineCount = lines.length + (hasTrifurca ? 3 : 0)
  let forkBonusAdd = 0
  if (effectiveLineCount > 1) {
    const snapshots = resolveCopySnapshots(state)
    for (let i = 0; i < state.charms.length; i++) {
      const charm = state.charms[i]!
      if (!isCharmActive(state, charm.uid)) continue
      const def = getCharmDef(charm.defId)
      if (def?.forkBonusAdd) forkBonusAdd += def.forkBonusAdd
      const copied = snapshots.charmCopies.get(i)
      if (copied) {
        const cDef = getCharmDef(copied.defId)
        if (cDef?.forkBonusAdd) forkBonusAdd += cDef.forkBonusAdd
      }
    }
  }
  const bossDef = getBossRuleDef(getEffectiveBossRuleId(state))
  const effectiveForkStep = hasTrifurca ? 0.75 : config.forkBonusStep
  const forkMult = lines.length > 0
    ? (bossDef?.suppressesForkBonus
        ? 1
        : effectiveLineCount > 1
          ? 1 + forkBonusAdd + effectiveForkStep * (effectiveLineCount - 1)
          : 1)
    : 1
  return { lines, forkMult }
}
