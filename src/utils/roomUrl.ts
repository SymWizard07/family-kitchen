export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '')
}

export function getRoomFromUrl(): string | null {
  const room = new URL(window.location.href).searchParams.get('room')
  const normalized = room ? normalizeRoomCode(room) : ''
  return normalized || null
}

export function getRoleFromUrl(): 'host' | null {
  const role = new URL(window.location.href).searchParams.get('role')
  return role === 'host' ? 'host' : null
}

export function updatePrivateRoomUrl(roomName: string, role?: 'host' | 'guest'): void {
  const nextUrl = new URL(window.location.href)
  nextUrl.searchParams.set('room', normalizeRoomCode(roomName))
  if (role === 'host') {
    nextUrl.searchParams.set('role', 'host')
  } else {
    nextUrl.searchParams.delete('role')
  }
  window.history.replaceState({}, '', nextUrl)
}

/** Shareable guest link — never includes role=host so PCs don't steal host. */
export function getGuestJoinUrl(roomName: string): string {
  const url = new URL(window.location.href)
  url.searchParams.set('room', normalizeRoomCode(roomName))
  url.searchParams.delete('role')
  return url.toString()
}

export function clearRoomUrl(): void {
  const nextUrl = new URL(window.location.href)
  nextUrl.searchParams.delete('room')
  nextUrl.searchParams.delete('role')
  window.history.replaceState({}, '', nextUrl)
}
