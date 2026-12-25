export interface DevGameplayCheats {
  unlockAllAchievementsForPlaytest: boolean
  unlockBeaconLockingInCombat: boolean
  disableBeaconShattering: boolean
  disableEverlasting: boolean
  lockBossHp: boolean
  lockPlayerHp: boolean
}

export interface UnlockStatusSnapshot {
  isCharmUnlocked(charmId: string): boolean
  isBeaconUnlocked(beaconId: string): boolean
  areMythicsUnlocked(): boolean
}

const activeCheats: DevGameplayCheats = {
  unlockAllAchievementsForPlaytest: false,
  unlockBeaconLockingInCombat: false,
  disableBeaconShattering: false,
  disableEverlasting: false,
  lockBossHp: false,
  lockPlayerHp: false
}

const defaultUnlockStatus: UnlockStatusSnapshot = {
  isCharmUnlocked: () => true,
  isBeaconUnlocked: () => true,
  areMythicsUnlocked: () => true
}

let activeUnlockStatus: UnlockStatusSnapshot = defaultUnlockStatus

export function getDevCheats(): Readonly<DevGameplayCheats> {
  return activeCheats
}

export function getUnlockStatus(): Readonly<UnlockStatusSnapshot> {
  return activeUnlockStatus
}

export function syncDevCheats(enabled: boolean, flags: Partial<DevGameplayCheats>): void {
  activeCheats.unlockAllAchievementsForPlaytest = enabled && Boolean(flags.unlockAllAchievementsForPlaytest)
  activeCheats.unlockBeaconLockingInCombat = enabled && Boolean(flags.unlockBeaconLockingInCombat)
  activeCheats.disableBeaconShattering = enabled && Boolean(flags.disableBeaconShattering)
  activeCheats.disableEverlasting = enabled && Boolean(flags.disableEverlasting)
  activeCheats.lockBossHp = enabled && Boolean(flags.lockBossHp)
  activeCheats.lockPlayerHp = enabled && Boolean(flags.lockPlayerHp)
}

export function syncUnlockStatus(snapshot: UnlockStatusSnapshot | null): void {
  activeUnlockStatus = snapshot ?? defaultUnlockStatus
}

export function resetDevCheats(): void {
  syncDevCheats(false, {})
  syncUnlockStatus(null)
}
