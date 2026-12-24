export interface DevGameplayCheats {
  unlockBeaconLockingInCombat: boolean
  disableBeaconShattering: boolean
  disableEverlasting: boolean
  lockBossHp: boolean
  lockPlayerHp: boolean
}

const activeCheats: DevGameplayCheats = {
  unlockBeaconLockingInCombat: false,
  disableBeaconShattering: false,
  disableEverlasting: false,
  lockBossHp: false,
  lockPlayerHp: false
}

export function getDevCheats(): Readonly<DevGameplayCheats> {
  return activeCheats
}

export function syncDevCheats(enabled: boolean, flags: Partial<DevGameplayCheats>): void {
  activeCheats.unlockBeaconLockingInCombat = enabled && Boolean(flags.unlockBeaconLockingInCombat)
  activeCheats.disableBeaconShattering = enabled && Boolean(flags.disableBeaconShattering)
  activeCheats.disableEverlasting = enabled && Boolean(flags.disableEverlasting)
  activeCheats.lockBossHp = enabled && Boolean(flags.lockBossHp)
  activeCheats.lockPlayerHp = enabled && Boolean(flags.lockPlayerHp)
}

export function resetDevCheats(): void {
  syncDevCheats(false, {})
}
