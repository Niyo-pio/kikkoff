import type { TrainingSlot } from './types'

export function formatDate(date: string, options: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...options,
  }).format(new Date(`${date}T12:00:00`))
}

// "Today", "Tomorrow", otherwise "Tue 8 Dec".
export function friendlyDate(date: string) {
  const today = new Date()
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  if (date === dateKey(today)) return 'Today'
  if (date === dateKey(tomorrow)) return 'Tomorrow'
  return formatDate(date)
}

export function formatTime(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  const suffix = hours >= 12 ? 'pm' : 'am'
  const hour = hours % 12 || 12
  return `${hour}:${String(minutes).padStart(2, '0')} ${suffix}`
}

export function dateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const bookingErrors: Record<string, string> = {
  booking_exists: 'That member already has a place in that session.',
  booking_not_found: 'That booking no longer exists. Refresh and try again.',
  slot_full: 'That session has just filled up. Please choose another one.',
  slot_has_passed: 'That session has already started.',
  slot_not_found: 'That session is no longer available. Please refresh and try again.',
}

export function bookingErrorText(message: string) {
  const code = Object.keys(bookingErrors).find((key) => message.includes(key))
  return code ? bookingErrors[code] : message
}

export function slotLabel(slot: Pick<TrainingSlot, 'training_date' | 'starts_at' | 'club_name' | 'playground_name' | 'location'>) {
  return `${friendlyDate(slot.training_date)} · ${formatTime(slot.starts_at)} · ${slot.club_name ?? slot.playground_name ?? slot.location}`
}
