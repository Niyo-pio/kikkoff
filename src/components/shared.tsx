import { useState } from 'react'
import { CalendarDays, Check, Clock3, MapPin } from 'lucide-react'
import type { TrainingSlot } from '../lib/types'
import { friendlyDate, formatTime, slotLabel } from '../lib/format'

export function BookingActions({
  options,
  busy,
  confirmText = 'Cancel this booking?',
  onCancel,
  onChange,
}: {
  options: Pick<TrainingSlot, 'slot_id' | 'training_date' | 'starts_at' | 'club_name' | 'playground_name' | 'location'>[]
  busy: boolean
  confirmText?: string
  onCancel: () => Promise<boolean>
  onChange: (slotId: string) => Promise<boolean>
}) {
  const [mode, setMode] = useState<'idle' | 'changing' | 'confirming'>('idle')
  const [target, setTarget] = useState('')

  if (mode === 'confirming') {
    return (
      <div className="booking-actions booking-actions-confirm" role="group" aria-label={confirmText}>
        <span className="booking-confirm-text">{confirmText}</span>
        <button
          type="button"
          className="member-action member-action-danger member-action-solid"
          disabled={busy}
          onClick={() => void onCancel().then((done) => { if (!done) setMode('idle') })}
        >
          {busy ? 'Cancelling…' : 'Yes, cancel'}
        </button>
        <button type="button" className="member-action" disabled={busy} onClick={() => setMode('idle')}>Keep it</button>
      </div>
    )
  }

  if (mode === 'changing') {
    return (
      <div className="booking-actions booking-actions-change">
        <select value={target} onChange={(event) => setTarget(event.target.value)} aria-label="New session">
          <option value="">Choose a new session</option>
          {options.map((slot) => <option key={slot.slot_id} value={slot.slot_id}>{slotLabel(slot)}</option>)}
        </select>
        <button
          type="button"
          className="button-dark"
          disabled={!target || busy}
          onClick={() => void onChange(target).then((done) => { if (done) setMode('idle') })}
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="member-action" disabled={busy} onClick={() => setMode('idle')}>Keep current</button>
      </div>
    )
  }

  return (
    <div className="booking-actions">
      <button
        type="button"
        className="member-action"
        disabled={busy || options.length === 0}
        title={options.length === 0 ? 'No other sessions have space right now.' : undefined}
        onClick={() => { setTarget(''); setMode('changing') }}
      >
        Change session
      </button>
      <button
        type="button"
        className="member-action member-action-danger"
        disabled={busy}
        onClick={() => setMode('confirming')}
      >
        Cancel booking
      </button>
    </div>
  )
}

export function SessionCard({
  slot,
  booked = false,
  busy,
  onBook,
}: {
  slot: TrainingSlot
  booked?: boolean
  busy: boolean
  onBook: (slot: TrainingSlot) => void
}) {
  const count = typeof slot.spots_left === 'number' ? slot.spots_left : null
  return (
    <article className="session-card">
      <div className="session-details">
        <span className="card-date">{friendlyDate(slot.training_date)}</span>
        <h3>{slot.club_name ?? 'Training'}</h3>
        <div className="session-meta">
          <span><Clock3 size={14} /> {formatTime(slot.starts_at)} · {slot.duration_minutes} min</span>
          <span><MapPin size={14} /> {slot.playground_name ?? slot.location}</span>
        </div>
      </div>
      <div className={`session-capacity ${count !== null && count <= 3 ? 'session-capacity-low' : ''}`}>
        {count !== null && <><strong>{count}</strong><span>{count <= 3 ? (count === 1 ? 'spot left' : 'left, book soon') : 'spots left'}</span></>}
      </div>
      <button
        type="button"
        className={`book-button ${booked ? 'book-button-done' : ''}`}
        disabled={booked || busy}
        onClick={() => onBook(slot)}
      >
        {busy ? <span className="button-spinner" /> : booked ? <><Check size={16} /> Booked</> : <>Book spot</>}
      </button>
    </article>
  )
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon"><CalendarDays size={22} /></span>
      <div><strong>{title}</strong><p>{detail}</p></div>
    </div>
  )
}

export function LoadingLine() {
  return (
    <div className="skeleton-list" role="status" aria-label="Loading your club schedule">
      {[0, 1, 2].map((item) => (
        <div className="skeleton-card" key={item} aria-hidden="true">
          <span className="skeleton-bar skeleton-bar-short" />
          <span className="skeleton-bar skeleton-bar-title" />
          <span className="skeleton-bar" />
        </div>
      ))}
    </div>
  )
}
