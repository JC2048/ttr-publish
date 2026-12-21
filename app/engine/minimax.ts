import { advanceToNextActor } from './actionGauge'
import { pickRandom } from './rng'
import { LINE_ORDER, STANDARD_LINES, type CellIndex, type PieceInstance, type RngState } from './types'

export type LightCell = 'X' | 'O' | null

export interface GaugeSearchOpts {
  playerGauge: number
  enemyGauge: number
  playerSpeed: number
  enemySpeed: number
  goal?: number
}

function toLightBoard(grid: readonly (PieceInstance | null)[]): LightCell[] {
  return grid.map(p => {
    if (!p) return null
    return p.owner === 'player' ? 'X' : 'O'
  })
}

function checkWinner(board: readonly LightCell[]): 'X' | 'O' | null {
  for (const lineId of LINE_ORDER) {
    const [a, b, c] = STANDARD_LINES[lineId]
    const v = board[a]
    if (v && v === board[b] && v === board[c]) return v
  }
  return null
}

function evaluateBoard(board: readonly LightCell[]): number {
  let score = 0
  for (const lineId of LINE_ORDER) {
    const [a, b, c] = STANDARD_LINES[lineId]
    let oCount = 0
    let xCount = 0
    if (board[a] === 'O') oCount++
    else if (board[a] === 'X') xCount++
    if (board[b] === 'O') oCount++
    else if (board[b] === 'X') xCount++
    if (board[c] === 'O') oCount++
    else if (board[c] === 'X') xCount++

    if (oCount === 2 && xCount === 0) score += 14
    else if (oCount === 1 && xCount === 0) score += 3
    if (xCount === 2 && oCount === 0) score -= 18
    else if (xCount === 1 && oCount === 0) score -= 3
  }
  if (board[4] === 'O') score += 4
  else if (board[4] === 'X') score -= 4

  // V6 Fork Threat Weighting: penalize empty cells that would let X complete 2+ lines at once.
  for (let i = 0; i < 9; i++) {
    if (board[i] !== null) continue
    let xLinesCompleted = 0
    for (const lineId of LINE_ORDER) {
      const cells = STANDARD_LINES[lineId]
      if (!cells.includes(i as CellIndex)) continue
      const others = cells.filter(c => c !== i)
      if (others.every(c => board[c] === 'X')) {
        xLinesCompleted += 1
      }
    }
    if (xLinesCompleted >= 2) {
      score -= 65 * (xLinesCompleted - 1)
    }
  }
  return score
}

function minimaxGauge(
  board: LightCell[],
  blocked: ReadonlySet<number>,
  depth: number,
  pGauge: number,
  eGauge: number,
  pSpeed: number,
  eSpeed: number,
  goal: number,
  alpha: number,
  beta: number
): number {
  const winner = checkWinner(board)
  if (winner === 'O') return 1000 + depth * 10
  if (winner === 'X') return -1000 - depth * 10

  const moves: CellIndex[] = []
  for (let i = 0; i < 9; i++) {
    if (board[i] === null && !blocked.has(i)) moves.push(i as CellIndex)
  }
  if (moves.length === 0 || depth <= 0) {
    return evaluateBoard(board)
  }

  const next = advanceToNextActor(pGauge, eGauge, pSpeed, eSpeed, goal)
  if (next.actor === 'enemy') {
    let best = -Infinity
    for (const m of moves) {
      board[m] = 'O'
      const val = minimaxGauge(
        board,
        blocked,
        depth - 1,
        next.nextPlayerGauge,
        next.nextEnemyGauge,
        pSpeed,
        eSpeed,
        goal,
        alpha,
        beta
      )
      board[m] = null
      if (val > best) best = val
      if (val > alpha) alpha = val
      if (beta <= alpha) break
    }
    return best
  } else {
    let best = Infinity
    for (const m of moves) {
      board[m] = 'X'
      const val = minimaxGauge(
        board,
        blocked,
        depth - 1,
        next.nextPlayerGauge,
        next.nextEnemyGauge,
        pSpeed,
        eSpeed,
        goal,
        alpha,
        beta
      )
      board[m] = null
      if (val < best) best = val
      if (val < beta) beta = val
      if (beta <= alpha) break
    }
    return best
  }
}

/**
 * Speed/Action-Gauge-aware depth-limited Minimax strictly over standard 8 lines.
 * Blind to player upgrades, mechanic Charms, and mechanic Beacons.
 * Tie-break: uniform random via seeded PRNG when `rngState` is provided, else cells 0 -> 8.
 */
export function chooseAiMove(
  grid: readonly (PieceInstance | null)[],
  blockedCells: readonly CellIndex[],
  depth: number,
  gaugeOpts?: GaugeSearchOpts,
  rngState?: RngState
): CellIndex | null {
  const board = toLightBoard(grid)
  const blocked = new Set<number>(blockedCells)
  const moves: CellIndex[] = []
  for (let i = 0; i < 9; i++) {
    if (board[i] === null && !blocked.has(i)) moves.push(i as CellIndex)
  }
  if (moves.length === 0) return null

  const pickTie = (candidates: CellIndex[]): CellIndex => {
    if (candidates.length === 1 || !rngState) return candidates[0]!
    return pickRandom(candidates, rngState) ?? candidates[0]!
  }

  // Immediate win check
  const winMoves: CellIndex[] = []
  for (const m of moves) {
    board[m] = 'O'
    if (checkWinner(board) === 'O') {
      winMoves.push(m)
    }
    board[m] = null
  }
  if (winMoves.length > 0) return pickTie(winMoves)

  // Immediate block check (prioritize blocking Player Fork threats when multiple blocks exist)
  const blockMoves: CellIndex[] = []
  for (const m of moves) {
    board[m] = 'X'
    let completed = 0
    for (const lineId of LINE_ORDER) {
      const [a, b, c] = STANDARD_LINES[lineId]
      if (board[a] === 'X' && board[b] === 'X' && board[c] === 'X') {
        completed += 1
      }
    }
    board[m] = null
    if (completed > 0) {
      blockMoves.push(m)
    }
  }
  if (blockMoves.length > 0) {
    let bestForkCount = -1
    let topBlocks: CellIndex[] = []
    for (const m of blockMoves) {
      board[m] = 'X'
      let completed = 0
      for (const lineId of LINE_ORDER) {
        const [a, b, c] = STANDARD_LINES[lineId]
        if (board[a] === 'X' && board[b] === 'X' && board[c] === 'X') {
          completed += 1
        }
      }
      board[m] = null
      if (completed > bestForkCount) {
        bestForkCount = completed
        topBlocks = [m]
      } else if (completed === bestForkCount) {
        topBlocks.push(m)
      }
    }
    return pickTie(topBlocks)
  }

  const pGauge = gaugeOpts?.playerGauge ?? 0
  const pSpeed = gaugeOpts?.playerSpeed ?? 100
  const eSpeed = gaugeOpts?.enemySpeed ?? 50
  const goal = gaugeOpts?.goal ?? 100

  const clampedDepth = Math.max(1, Math.min(4, depth))
  let bestScore = -Infinity
  let bestMoves: CellIndex[] = []
  for (const m of moves) {
    board[m] = 'O'
    // Enemy just acted so its gauge resets to 0
    const score = minimaxGauge(
      board,
      blocked,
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
    if (score > bestScore) {
      bestScore = score
      bestMoves = [m]
    } else if (score === bestScore) {
      bestMoves.push(m)
    }
  }
  return pickTie(bestMoves.length > 0 ? bestMoves : moves)
}

export function predictAiResponse(
  grid: readonly (PieceInstance | null)[],
  blockedCells: readonly CellIndex[],
  hypotheticalPlayerCell: CellIndex,
  depth: number,
  gaugeOpts?: GaugeSearchOpts,
  rngState?: RngState
): CellIndex | null {
  if (grid[hypotheticalPlayerCell] !== null) return null
  const cloned = grid.slice()
  cloned[hypotheticalPlayerCell] = {
    uid: '_sim_x',
    owner: 'player',
    baseValue: 25,
    bonusBase: 0,
    bonusMult: 0
  }
  return chooseAiMove(cloned, blockedCells, depth, gaugeOpts, rngState)
}
