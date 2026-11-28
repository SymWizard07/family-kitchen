import { v4 as uuidv4 } from 'uuid'

const GUEST_KEY = 'family-kitchen-guest-id'
const NAME_KEY = 'family-kitchen-nickname'

export function getOrCreateGuestId(): string {
  let id = localStorage.getItem(GUEST_KEY)
  if (!id) {
    id = uuidv4()
    localStorage.setItem(GUEST_KEY, id)
  }
  return id
}

export function getStoredNickname(): string {
  return localStorage.getItem(NAME_KEY) ?? ''
}

export function setStoredNickname(name: string): void {
  localStorage.setItem(NAME_KEY, name)
}

export function resolveDisplayNickname(current?: string): string {
  const trimmed = (current ?? '').trim()
  if (trimmed && trimmed.toLowerCase() !== 'guest') return trimmed
  const stored = getStoredNickname().trim()
  if (stored && stored.toLowerCase() !== 'guest') return stored
  return 'Chef'
}
