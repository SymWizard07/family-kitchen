/** Best-effort landscape lock for installed PWAs / supporting browsers. */
export async function preferLandscape(): Promise<void> {
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>
    }
    await orientation.lock?.('landscape')
  } catch {
    // Not allowed outside fullscreen / installed app — CSS rotate hint covers this.
  }
}
