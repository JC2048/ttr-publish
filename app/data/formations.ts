import type {
  CellIndex,
  CompletedLine,
  FormationId,
  FormationProgress,
  LineId,
  RunState,
} from "../engine/types";

export const LINE_HUMAN_LABELS: Readonly<Record<LineId, string>> = {
  R0: "top horizontal",
  R1: "center horizontal",
  R2: "bottom horizontal",
  C0: "left vertical",
  C1: "center vertical",
  C2: "right vertical",
  D0: "top-left diagonal",
  D1: "top-right diagonal",
} as const;

export function formatLineIdLabel(lineId: string | null | undefined): string | null {
  if (!lineId) return null;
  return (LINE_HUMAN_LABELS as Readonly<Record<string, string>>)[lineId] ?? lineId;
}

export interface FormationDef {
  id: FormationId;
  name: string;
  description: string;
  baseAtLv1: number;
  multAtLv1: number;
  basePerLevel: number;
  multPerLevel: number;
  hidden?: boolean;
  unlockedByCharmId?: "bent_prism";
  icon: string;
  previewFrames: readonly (readonly CellIndex[])[];
  staticCells: readonly CellIndex[];
}

export const TORUS_PREVIEW_FRAMES: readonly (readonly CellIndex[])[] = [
  [1, 5, 6],
  [3, 7, 2],
  [1, 3, 8],
  [5, 7, 0],
] as const;

export const FORMATION_ORDER: readonly FormationId[] = [
  "vertical",
  "horizontal",
  "cross",
  "diagonal",
  "fork",
  "bent",
] as const;

export const FORMATIONS: Readonly<Record<FormationId, FormationDef>> = {
  vertical: {
    id: "vertical",
    name: "Vertical",
    description: "Left or right column.",
    baseAtLv1: 20,
    multAtLv1: 3,
    basePerLevel: 10,
    multPerLevel: 1.5,
    icon: "i-material-symbols-view-column-2-sharp",
    previewFrames: [
      [0, 3, 6],
      [2, 5, 8],
    ],
    staticCells: [0, 3, 6, 2, 5, 8],
  },
  horizontal: {
    id: "horizontal",
    name: "Horizontal",
    description: "Top or bottom row.",
    baseAtLv1: 20,
    multAtLv1: 3,
    basePerLevel: 10,
    multPerLevel: 1.5,
    icon: "i-material-symbols-splitscreen-sharp",
    previewFrames: [
      [0, 1, 2],
      [6, 7, 8],
    ],
    staticCells: [0, 1, 2, 6, 7, 8],
  },
  cross: {
    id: "cross",
    name: "Cross",
    description: "Middle row or middle column.",
    baseAtLv1: 15,
    multAtLv1: 2,
    basePerLevel: 8,
    multPerLevel: 1,
    icon: "i-material-symbols-add",
    previewFrames: [
      [3, 4, 5],
      [1, 4, 7],
    ],
    staticCells: [1, 3, 4, 5, 7],
  },
  diagonal: {
    id: "diagonal",
    name: "Diagonal",
    description: "Any slanted line.",
    baseAtLv1: 15,
    multAtLv1: 2,
    basePerLevel: 8,
    multPerLevel: 1,
    icon: "i-material-symbols-close",
    previewFrames: [
      [0, 4, 8],
      [2, 4, 6],
    ],
    staticCells: [0, 2, 4, 6, 8],
  },
  fork: {
    id: "fork",
    name: "Fork",
    description:
      "Stacks with each line's formation when completing 2+ physical lines in one placement.",
    baseAtLv1: 30,
    multAtLv1: 4,
    basePerLevel: 15,
    multPerLevel: 2,
    icon: "i-material-symbols-call-split",
    previewFrames: [
      [0, 1, 2, 3, 6],
      [0, 4, 8, 2, 6],
      [0, 1, 2, 4, 8],
    ],
    staticCells: [0, 3, 6, 4, 8],
  },
  bent: {
    id: "bent",
    name: "Bent",
    description: "Refracted L-shaped line through center (Bent Prism).",
    baseAtLv1: 20,
    multAtLv1: 3,
    basePerLevel: 10,
    multPerLevel: 1.5,
    hidden: true,
    unlockedByCharmId: "bent_prism",
    icon: "i-material-symbols-turn-right",
    previewFrames: [
      [1, 4, 5],
      [5, 4, 7],
      [7, 4, 3],
      [3, 4, 1],
    ],
    staticCells: [1, 4, 5],
  },
} as const;

export function createInitialFormations(): Record<FormationId, FormationProgress> {
  return {
    vertical: { level: 1, playCount: 0 },
    horizontal: { level: 1, playCount: 0 },
    cross: { level: 1, playCount: 0 },
    diagonal: { level: 1, playCount: 0 },
    fork: { level: 1, playCount: 0 },
    bent: { level: 1, playCount: 0 },
  };
}

export function ensureRunFormations(
  run: RunState,
): Record<FormationId, FormationProgress> {
  if (!run.formations) {
    run.formations = createInitialFormations();
    return run.formations;
  }
  for (const id of FORMATION_ORDER) {
    if (!run.formations[id]) {
      run.formations[id] = { level: 1, playCount: 0 };
    } else {
      if (typeof run.formations[id].level !== "number" || run.formations[id].level < 1) {
        run.formations[id].level = 1;
      }
      if (typeof run.formations[id].playCount !== "number" || run.formations[id].playCount < 0) {
        run.formations[id].playCount = 0;
      }
    }
  }
  return run.formations;
}

export function getFormationStats(
  id: FormationId,
  level: number,
): { base: number; mult: number } {
  const def = FORMATIONS[id];
  const lv = Math.max(1, Math.floor(level));
  const extra = lv - 1;
  return {
    base: def.baseAtLv1 + def.basePerLevel * extra,
    mult: Number((def.multAtLv1 + def.multPerLevel * extra).toFixed(2)),
  };
}

function runOwnsCharmDef(run: RunState, defId: string): boolean {
  if (run.charms.some((c) => c.defId === defId)) return true;
  if (run.combat?.charms.some((c) => c.defId === defId)) return true;
  return false;
}

export function getUnlockedFormations(run: RunState): FormationId[] {
  return FORMATION_ORDER.filter((id) => {
    const def = FORMATIONS[id];
    if (!def.hidden) return true;
    return def.unlockedByCharmId ? runOwnsCharmDef(run, def.unlockedByCharmId) : false;
  });
}

export function getVisibleFormations(run: RunState): FormationId[] {
  const formations = ensureRunFormations(run);
  const unlocked = new Set(getUnlockedFormations(run));
  return FORMATION_ORDER.filter((id) => {
    if (unlocked.has(id)) return true;
    const prog = formations[id];
    return prog.level > 1 || prog.playCount > 0;
  });
}

export function classifyLineFormation(line: CompletedLine): FormationId {
  if (line.isRefracted) return "bent";
  if (line.isTorus) return "diagonal";
  const key = line.beaconLineId ?? line.id;
  if (key === "C0" || key === "C2") return "vertical";
  if (key === "R0" || key === "R2") return "horizontal";
  if (key === "R1" || key === "C1") return "cross";
  return "diagonal";
}

export function getFormationPreviewFrames(
  id: FormationId,
  run?: RunState | null,
): readonly (readonly CellIndex[])[] {
  if (id === "diagonal" && run && runOwnsCharmDef(run, "torus_lens")) {
    return [...FORMATIONS.diagonal.previewFrames, ...TORUS_PREVIEW_FRAMES];
  }
  return FORMATIONS[id].previewFrames;
}

export function getEffectiveFormationsForLine(
  line: CompletedLine,
  isPhysicalFork: boolean,
  hasRotunda: boolean,
): FormationId[] {
  const base = classifyLineFormation(line);
  const result: FormationId[] = [base];

  if (hasRotunda) {
    if (result.includes("vertical") && !result.includes("horizontal")) {
      result.push("horizontal");
    } else if (result.includes("horizontal") && !result.includes("vertical")) {
      result.push("vertical");
    }
    if (result.includes("diagonal") && !result.includes("cross")) {
      result.push("cross");
    } else if (result.includes("cross") && !result.includes("diagonal")) {
      result.push("diagonal");
    }
  }

  if (isPhysicalFork && !result.includes("fork")) {
    result.push("fork");
  }

  return result;
}

export function getMostPlayedFormations(run: RunState): FormationId[] {
  const formations = ensureRunFormations(run);
  const unlocked = getUnlockedFormations(run);
  let maxCount = 0;
  for (const id of unlocked) {
    const c = formations[id].playCount;
    if (c > maxCount) maxCount = c;
  }
  return unlocked.filter((id) => formations[id].playCount === maxCount);
}

export function triggerDraftingMastery(run: RunState): void {
  const touchedUids = new Set<string>();
  const bump = (charm: { uid: string; defId: string; runtime: Record<string, unknown> }) => {
    if (charm.defId !== "drafting_mastery") return;
    if (touchedUids.has(charm.uid)) return;
    touchedUids.add(charm.uid);
    charm.runtime.bonusMult = Number(charm.runtime.bonusMult ?? 0) + 1;
  };
  for (const charm of run.charms) bump(charm);
  if (run.combat) {
    for (const charm of run.combat.charms) bump(charm);
  }
}

export function upgradeFormation(
  run: RunState,
  id: FormationId,
  opts?: { levels?: number; triggerDraftingMastery?: boolean },
): number {
  const formations = ensureRunFormations(run);
  const delta = Math.max(1, Math.floor(opts?.levels ?? 1));
  formations[id].level += delta;
  if (opts?.triggerDraftingMastery !== false) {
    triggerDraftingMastery(run);
  }
  return formations[id].level;
}
