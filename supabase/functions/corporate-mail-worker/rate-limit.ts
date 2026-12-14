export async function acquireProviderSlot(
  reserve: () => Promise<boolean>,
  pause: (milliseconds: number) => Promise<void>,
  maxChecks = 20,
) {
  for (let check = 0; check < maxChecks; check++) {
    if (await reserve()) return true
    if (check < maxChecks - 1) await pause(250)
  }
  return false
}
