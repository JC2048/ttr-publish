import { advanceToNextActor } from './actionGauge'
import type { MinimaxBehaviorFlags } from './config'
import { nextFloat, pickRandom } from './rng'
import { LINE_ORDER, STANDARD_LINES, type CellIndex, type PieceInstance, type RngState } from './types'

export type LightCell = 'X' | 'O' | null

export interface GaugeSearchOpts {
  playerGauge: number
  enemyGauge: number
  playerSpeed: number
  enemySpeed: number
  goal?: number
}

export interface ConveyorLink {
  from: CellIndex
  to: CellIndex
}

export interface MinimaxTileContext {
  /** Active lightning_rod_tile cells (not used, player charge >= 1). */
  lightningRodCells?: readonly CellIndex[]
  /** Active conveyor_tile links (in-bounds destination). */
  conveyorLinks?: readonly ConveyorLink[]
  /** Active spike_tile cells. */
  spikeCells?: readonly CellIndex[]
  /** Standard player-gain tiles: mint_tile, fabricator_tile, tempo_tile. */
  playerGainCells?: readonly CellIndex[]
  /** High-priority player-gain tiles: aegis_tile, battery_tile. */
  highPriorityPlayerGainCells?: readonly CellIndex[]
}

export interface MinimaxOptions {
  flags?: Partial<MinimaxBehaviorFlags>
  tiles?: MinimaxTileContext
}

interface ResolvedFlags {
  avoidDestroy: boolean
  avoidNegative: boolean
  preventPlayerGain: boolean
  rabbitsFoot: boolean
  deepConsider: boolean
}

interface SearchContext {
  blockedMask: number
  flags: ResolvedFlags
  spikeMask: number
  playerGainMask: number
  highPriorityPlayerGainMask: number
  conveyorToByFrom: Int8Array // length 9, -1 if no conveyor at `from`
  conveyorLinks: readonly ConveyorLink[]
}

// Precomputed flat 8x3 line table and static center -> corner -> edge move ordering
const LINE_TRIPLETS: readonly (readonly [number, number, number])[] = LINE_ORDER.map(
  id => STANDARD_LINES[id]
)
const MOVE_ORDER: readonly CellIndex[] = [4, 0, 2, 6, 8, 1, 3, 5, 7]

function toMask(cells?: readonly CellIndex[]): number {
  if (!cells || cells.length === 0) return 0
  let mask = 0
  for (let i = 0; i < cells.length; i++) {
    mask |= 1 << cells[i]!
  }
  return mask
}

function toLightBoard(grid: readonly (PieceInstance | null)[]): LightCell[] {
  const board: LightCell[] = new Array(9)
  for (let i = 0; i < 9; i++) {
    const p = grid[i]
    board[i] = !p ? null : p.owner === 'player' ? 'X' : 'O'
  }
  return board
}

function checkWinner(board: readonly LightCell[]): 'X' | 'O' | null {
  for (let i = 0; i < 8; i++) {
    const line = LINE_TRIPLETS[i]!
    const v = board[line[0]]
    if (v && v === board[line[1]] && v === board[line[2]]) return v
  }
  return null
}

/**
 * Counts completed lines for `who` and returns a bitmask of cells belonging to those lines.
 * Packed as `(lineCount << 9) | cellMask`.
 */
function findCompletedLines(board: readonly LightCell[], who: 'X' | 'O'): number {
  let count = 0
  let cellMask = 0
  for (let i = 0; i < 8; i++) {
    const line = LINE_TRIPLETS[i]!
    if (board[line[0]] === who && board[line[1]] === who && board[line[2]] === who) {
      count++
      cellMask |= (1 << line[0]) | (1 << line[1]) | (1 << line[2])
    }
  }
  return (count << 9) | cellMask
}

/**
 * Counts how many lines `who` would complete by placing on empty cell `cell`.
 */
function countLinesCompletedAt(board: readonly LightCell[], cell: number, who: 'X' | 'O'): number {
  let completed = 0
  for (let i = 0; i < 8; i++) {
    const line = LINE_TRIPLETS[i]!
    const a = line[0]
    const b = line[1]
    const c = line[2]
    if (a === cell) {
      if (board[b] === who && board[c] === who) completed++
    } else if (b === cell) {
      if (board[a] === who && board[c] === who) completed++
    } else if (c === cell) {
      if (board[a] === who && board[b] === who) completed++
    }
  }
  return completed
}

/**
 * Zero-allocation leaf heuristic evaluation.
 */
function evaluateBoard(board: LightCell[], ctx: SearchContext): number {
  let score = 0

  // 1. Standard line evaluation
  for (let i = 0; i < 8; i++) {
    const line = LINE_TRIPLETS[i]!
    let oCount = 0
    let xCount = 0
    const va = board[line[0]]
    if (va === 'O') oCount++
    else if (va === 'X') xCount++
    const vb = board[line[1]]
    if (vb === 'O') oCount++
    else if (vb === 'X') xCount++
    const vc = board[line[2]]
    if (vc === 'O') oCount++
    else if (vc === 'X') xCount++

    if (oCount === 2 && xCount === 0) score += 14
    else if (oCount === 1 && xCount === 0) score += 3
    if (xCount === 2 && oCount === 0) score -= 18
    else if (xCount === 1 && oCount === 0) score -= 3
  }

  // 2. Center control
  if (board[4] === 'O') score += 4
  else if (board[4] === 'X') score -= 4

  // 3. Default Fork Avoidance & Minimization (only unblocked empty cells)
  let xWinCellCount = 0
  let totalXThreatLines = 0
  for (let i = 0; i < 9; i++) {
    if (board[i] !== null || (ctx.blockedMask & (1 << i)) !== 0) continue
    const xLines = countLinesCompletedAt(board, i, 'X')
    if (xLines > 0) {
      xWinCellCount++
      totalXThreatLines += xLines
      if (xLines >= 2) {
        score -= 120 * (xLines - 1)
      }
    }
  }
  if (xWinCellCount >= 2) {
    score -= 90 * (xWinCellCount - 1) + 25 * totalXThreatLines
  }

  // 1-ply fork setup threat: penalize empty unblocked cells where X can create >=2 immediate winning cells
  for (let j = 0; j < 9; j++) {
    if (board[j] !== null || (ctx.blockedMask & (1 << j)) !== 0) continue
    board[j] = 'X'
    let nextWinCells = 0
    for (let k = 0; k < 9; k++) {
      if (board[k] !== null || (ctx.blockedMask & (1 << k)) !== 0) continue
      if (countLinesCompletedAt(board, k, 'X') > 0) {
        nextWinCells++
      }
    }
    board[j] = null
    if (nextWinCells >= 2) {
      score -= 40 * (nextWinCells - 1)
    }
  }

  // 4. Optional Tile-Aware Behaviors
  if (ctx.flags.avoidDestroy && ctx.conveyorLinks.length > 0) {
    for (let i = 0; i < ctx.conveyorLinks.length; i++) {
      const link = ctx.conveyorLinks[i]!
      if (
        board[link.to] === 'O' &&
        board[link.from] === null &&
        (ctx.blockedMask & (1 << link.from)) === 0
      ) {
        score -= 35
      }
    }
  }

  if (ctx.flags.avoidNegative && ctx.spikeMask !== 0) {
    for (let i = 0; i < 9; i++) {
      if ((ctx.spikeMask & (1 << i)) !== 0 && board[i] === 'O') {
        score -= 12
      }
    }
  }

  if (ctx.flags.preventPlayerGain && (ctx.playerGainMask !== 0 || ctx.highPriorityPlayerGainMask !== 0)) {
    for (let i = 0; i < 9; i++) {
      const bit = 1 << i
      if ((ctx.highPriorityPlayerGainMask & bit) !== 0) {
        if (board[i] === 'X') score -= 34
        else if (board[i] === 'O') score += 20
      } else if ((ctx.playerGainMask & bit) !== 0) {
        if (board[i] === 'X') score -= 20
        else if (board[i] === 'O') score += 12
      }
    }
  }

  return score
}

function minimaxGauge(
  board: LightCell[],
  ctx: SearchContext,
  armedRodMask: number,
  depth: number,
  pGauge: number,
  eGauge: number,
  pSpeed: number,
  eSpeed: number,
  goal: number,
  alpha: number,
  beta: number
): number {
  if (!ctx.flags.deepConsider) {
    const winner = checkWinner(board)
    if (winner === 'O') return 1000 + depth * 10
    if (winner === 'X') return -1000 - depth * 10
  }

  let hasMoves = false
  for (let i = 0; i < 9; i++) {
    if (board[i] === null && (ctx.blockedMask & (1 << i)) === 0) {
      hasMoves = true
      break
    }
  }
  if (!hasMoves || depth <= 0) {
    return evaluateBoard(board, ctx)
  }

  const next = advanceToNextActor(pGauge, eGauge, pSpeed, eSpeed, goal)
  if (next.actor === 'enemy') {
    let best = -Infinity
    for (let idx = 0; idx < 9; idx++) {
      const m = MOVE_ORDER[idx]!
      if (board[m] !== null || (ctx.blockedMask & (1 << m)) !== 0) continue

      let stepBonus = 0
      let nextRodMask = armedRodMask
      const destroyedByRod = ctx.flags.avoidDestroy && (armedRodMask & (1 << m)) !== 0

      if (ctx.flags.avoidNegative && (ctx.spikeMask & (1 << m)) !== 0) {
        stepBonus -= 22
      }

      let val: number
      if (destroyedByRod) {
        // O is destroyed immediately; board[m] stays null and rod is disarmed
        nextRodMask = armedRodMask & ~(1 << m)
        stepBonus -= 45
        val =
          stepBonus +
          minimaxGauge(
            board,
            ctx,
            nextRodMask,
            depth - 1,
            next.nextPlayerGauge,
            next.nextEnemyGauge,
            pSpeed,
            eSpeed,
            goal,
            alpha - stepBonus,
            beta - stepBonus
          )
      } else {
        board[m] = 'O'
        if (ctx.flags.deepConsider) {
          const packed = findCompletedLines(board, 'O')
          const lines = packed >> 9
          if (lines > 0) {
            const clearMask = packed & 0x1ff
            stepBonus += 1000 * lines + 150 * (lines - 1) + depth * 10
            for (let c = 0; c < 9; c++) {
              if ((clearMask & (1 << c)) !== 0) board[c] = null
            }
            val =
              stepBonus +
              minimaxGauge(
                board,
                ctx,
                nextRodMask,
                depth - 1,
                next.nextPlayerGauge,
                next.nextEnemyGauge,
                pSpeed,
                eSpeed,
                goal,
                alpha - stepBonus,
                beta - stepBonus
              )
            for (let c = 0; c < 9; c++) {
              if ((clearMask & (1 << c)) !== 0) board[c] = 'O'
            }
          } else {
            val =
              stepBonus +
              minimaxGauge(
                board,
                ctx,
                nextRodMask,
                depth - 1,
                next.nextPlayerGauge,
                next.nextEnemyGauge,
                pSpeed,
                eSpeed,
                goal,
                alpha - stepBonus,
                beta - stepBonus
              )
          }
        } else {
          val =
            stepBonus +
            minimaxGauge(
              board,
              ctx,
              nextRodMask,
              depth - 1,
              next.nextPlayerGauge,
              next.nextEnemyGauge,
              pSpeed,
              eSpeed,
              goal,
              alpha - stepBonus,
              beta - stepBonus
            )
        }
        board[m] = null
      }

      if (val > best) best = val
      if (val > alpha) alpha = val
      if (beta <= alpha) break
    }
    return best
  } else {
    let best = Infinity
    for (let idx = 0; idx < 9; idx++) {
      const m = MOVE_ORDER[idx]!
      if (board[m] !== null || (ctx.blockedMask & (1 << m)) !== 0) continue

      // Check conveyor push when avoidDestroy is enabled
      let placedCell: number = m
      let prevDestOccupant: LightCell = null
      const convDest = ctx.flags.avoidDestroy ? ctx.conveyorToByFrom[m]! : -1
      if (convDest >= 0 && board[convDest] !== 'X') {
        prevDestOccupant = board[convDest]!
        placedCell = convDest
      }
      board[placedCell] = 'X'

      let val: number
      if (ctx.flags.deepConsider) {
        const packed = findCompletedLines(board, 'X')
        const lines = packed >> 9
        if (lines > 0) {
          const clearMask = packed & 0x1ff
          const stepPenalty = -(1000 * lines + 150 * (lines - 1) + depth * 10)
          for (let c = 0; c < 9; c++) {
            if ((clearMask & (1 << c)) !== 0) board[c] = null
          }
          val =
            stepPenalty +
            minimaxGauge(
              board,
              ctx,
              armedRodMask,
              depth - 1,
              next.nextPlayerGauge,
              next.nextEnemyGauge,
              pSpeed,
              eSpeed,
              goal,
              alpha - stepPenalty,
              beta - stepPenalty
            )
          for (let c = 0; c < 9; c++) {
            if ((clearMask & (1 << c)) !== 0) board[c] = 'X'
          }
        } else {
          val = minimaxGauge(
            board,
            ctx,
            armedRodMask,
            depth - 1,
            next.nextPlayerGauge,
            next.nextEnemyGauge,
            pSpeed,
            eSpeed,
            goal,
            alpha,
            beta
          )
        }
      } else {
        val = minimaxGauge(
          board,
          ctx,
          armedRodMask,
          depth - 1,
          next.nextPlayerGauge,
          next.nextEnemyGauge,
          pSpeed,
          eSpeed,
          goal,
          alpha,
          beta
        )
      }

      board[placedCell] = placedCell === m ? null : prevDestOccupant

      if (val < best) best = val
      if (val < beta) beta = val
      if (beta <= alpha) break
    }
    return best
  }
}

/**
 * Speed/Action-Gauge-aware depth-limited Minimax strictly over standard 8 lines,
 * with optional tile-aware behaviors, deep line-clear search, and Rabbit's Foot blunder roll.
 * Tie-break: uniform random via seeded PRNG when `rngState` is provided, else cells 0 -> 8.
 */
export function chooseAiMove(
  grid: readonly (PieceInstance | null)[],
  blockedCells: readonly CellIndex[],
  depth: number,
  gaugeOpts?: GaugeSearchOpts,
  rngState?: RngState,
  options?: MinimaxOptions
): CellIndex | null {
  const board = toLightBoard(grid)
  const blockedMask = toMask(blockedCells)
  const moves: CellIndex[] = []
  for (let i = 0; i < 9; i++) {
    if (board[i] === null && (blockedMask & (1 << i)) === 0) moves.push(i as CellIndex)
  }
  if (moves.length === 0) return null

  const flags: ResolvedFlags = {
    avoidDestroy: Boolean(options?.flags?.avoidDestroy),
    avoidNegative: Boolean(options?.flags?.avoidNegative),
    preventPlayerGain: Boolean(options?.flags?.preventPlayerGain),
    rabbitsFoot: Boolean(options?.flags?.rabbitsFoot),
    deepConsider: Boolean(options?.flags?.deepConsider)
  }

  const conveyorLinks = options?.tiles?.conveyorLinks ?? []
  const conveyorToByFrom = new Int8Array(9).fill(-1)
  for (let i = 0; i < conveyorLinks.length; i++) {
    const link = conveyorLinks[i]!
    conveyorToByFrom[link.from] = link.to
  }

  const armedRodMask = flags.avoidDestroy ? toMask(options?.tiles?.lightningRodCells) : 0
  const ctx: SearchContext = {
    blockedMask,
    flags,
    spikeMask: flags.avoidNegative ? toMask(options?.tiles?.spikeCells) : 0,
    playerGainMask: flags.preventPlayerGain ? toMask(options?.tiles?.playerGainCells) : 0,
    highPriorityPlayerGainMask: flags.preventPlayerGain
      ? toMask(options?.tiles?.highPriorityPlayerGainCells)
      : 0,
    conveyorToByFrom,
    conveyorLinks
  }

  const pickTie = (candidates: CellIndex[]): CellIndex => {
    if (candidates.length === 1 || !rngState) return candidates[0]!
    return pickRandom(candidates, rngState) ?? candidates[0]!
  }

  const pGauge = gaugeOpts?.playerGauge ?? 0
  const pSpeed = gaugeOpts?.playerSpeed ?? 100
  const eSpeed = gaugeOpts?.enemySpeed ?? 50
  const goal = gaugeOpts?.goal ?? 100
  const clampedDepth = Math.max(1, Math.min(6, depth))

  // Score every legal move so priority tiers (Win > Block > Minimax) and RABBITS_FOOT work uniformly
  const scoredMoves: { cell: CellIndex; score: number }[] = []

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]!
    const destroyedByRod = flags.avoidDestroy && (armedRodMask & (1 << m)) !== 0

    // 1. Immediate O win check (skipped if O would be destroyed by active Lightning Rod)
    if (!destroyedByRod) {
      const oLines = countLinesCompletedAt(board, m, 'O')
      if (oLines > 0) {
        let winScore = 100_000
        if (flags.deepConsider) {
          board[m] = 'O'
          const packed = findCompletedLines(board, 'O')
          const clearMask = packed & 0x1ff
          for (let c = 0; c < 9; c++) {
            if ((clearMask & (1 << c)) !== 0) board[c] = null
          }
          const cont = minimaxGauge(
            board,
            ctx,
            armedRodMask,
            clampedDepth - 1,
            pGauge,
            0,
            pSpeed,
            eSpeed,
            goal,
            -Infinity,
            Infinity
          )
          for (let c = 0; c < 9; c++) {
            if ((clearMask & (1 << c)) !== 0) board[c] = 'O'
          }
          board[m] = null
          winScore += oLines * 1000 + (oLines - 1) * 150 + cont
        }
        scoredMoves.push({ cell: m, score: winScore })
        continue
      }
    }

    // 2. Immediate X block check (skipped if O would be destroyed by active Lightning Rod)
    if (!destroyedByRod) {
      const xLinesBlocked = countLinesCompletedAt(board, m, 'X')
      if (xLinesBlocked > 0) {
        scoredMoves.push({ cell: m, score: 50_000 + xLinesBlocked * 1000 })
        continue
      }
    }

    // 3. Standard Minimax evaluation
    let stepBonus = 0
    if (flags.avoidNegative && (ctx.spikeMask & (1 << m)) !== 0) {
      stepBonus -= 22
    }

    let score: number
    if (destroyedByRod) {
      stepBonus -= 45
      score =
        stepBonus +
        minimaxGauge(
          board,
          ctx,
          armedRodMask & ~(1 << m),
          clampedDepth - 1,
          pGauge,
          0,
          pSpeed,
          eSpeed,
          goal,
          -Infinity,
          Infinity
        )
    } else {
      board[m] = 'O'
      score =
        stepBonus +
        minimaxGauge(
          board,
          ctx,
          armedRodMask,
          clampedDepth - 1,
          pGauge,
          0,
          pSpeed,
          eSpeed,
          goal,
          -Infinity,
          Infinity
        )
      board[m] = null
    }
    scoredMoves.push({ cell: m, score })
  }

  // Group into distinct score tiers sorted descending (preserving 0 -> 8 order within each tier)
  scoredMoves.sort((a, b) => b.score - a.score || a.cell - b.cell)
  const tiers: CellIndex[][] = []
  for (let i = 0; i < scoredMoves.length; i++) {
    const entry = scoredMoves[i]!
    if (i === 0 || entry.score !== scoredMoves[i - 1]!.score) {
      tiers.push([entry.cell])
    } else {
      tiers[tiers.length - 1]!.push(entry.cell)
    }
  }

  // RABBITS_FOOT: 1% worst tier, 4% bad (sub-optimal) move, 95% best tier
  if (flags.rabbitsFoot && rngState && tiers.length >= 2) {
    const roll = nextFloat(rngState)
    if (roll < 0.01) {
      return pickTie(tiers[tiers.length - 1]!)
    }
    if (roll < 0.05) {
      if (tiers.length >= 3) {
        const middleMoves: CellIndex[] = []
        for (let t = 1; t < tiers.length - 1; t++) {
          middleMoves.push(...tiers[t]!)
        }
        return pickTie(middleMoves)
      }
      return pickTie(tiers[1]!)
    }
  }

  return pickTie(tiers[0]!)
}

export function predictAiResponse(
  grid: readonly (PieceInstance | null)[],
  blockedCells: readonly CellIndex[],
  hypotheticalPlayerCell: CellIndex,
  depth: number,
  gaugeOpts?: GaugeSearchOpts,
  rngState?: RngState,
  options?: MinimaxOptions
): CellIndex | null {
  if (grid[hypotheticalPlayerCell] !== null) return null
  const cloned = grid.slice()
  cloned[hypotheticalPlayerCell] = {
    uid: '_sim_x',
    owner: 'player',
    baseValue: 15,
    bonusBase: 0,
    bonusMult: 0
  }
  return chooseAiMove(cloned, blockedCells, depth, gaugeOpts, rngState, options)
}
