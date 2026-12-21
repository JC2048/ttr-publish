import type { GameConfig } from './config'
import { isCharmActive } from './effects'
import { getCharmDef } from './factories'
import {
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

export function hasTorusLens(state: CombatState): boolean {
  return state.charms.some(c => {
    if (!isCharmActive(state, c.uid)) return false
    const def = getCharmDef(c.defId)
    return Boolean(def?.enablesTorus)
  })
}

export function detectPlayerLines(state: CombatState): CompletedLine[] {
  const lines: CompletedLine[] = []
  const grid = state.grid

  for (const lineId of LINE_ORDER) {
    const [a, b, c] = STANDARD_LINES[lineId]
    if (
      grid[a]?.owner === 'player'
      && grid[b]?.owner === 'player'
      && grid[c]?.owner === 'player'
    ) {
      lines.push({
        id: lineId,
        beaconLineId: lineId,
        cells: [a, b, c],
        isDiagonal: lineId === 'D0' || lineId === 'D1'
      })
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
  const clonedGrid = state.grid.slice()
  clonedGrid[targetCell] = piece
  const lines = detectPlayerLines({ ...state, grid: clonedGrid })
  const forkMult = lines.length > 0 ? 1 + config.forkBonusStep * Math.max(0, lines.length - 1) : 1
  return { lines, forkMult }
}
