import { useEffect, useState, type FormEvent } from 'react'
import { Building2, CalendarDays, Check, MapPin, Plus, UsersRound } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Club, MemberFeedback, Playground, TrainingSlot } from '../lib/types'
import { formatDate, formatTime, dateKey, bookingErrorText, slotLabel } from '../lib/format'
import { BookingActions, EmptyState } from '../components/shared'

type ClubAccount = {
  id: string
  email: string
  display_name: string
  role: string
  created_at: string
  last_sign_in_at: string | null
}
type AdminBooking = {
  booking_id: string
  member_id: string
  member_name: string
  member_email: string
  slot_id: string
  training_date: string
  starts_at: string
  duration_minutes: number
  location: string
  club_name: string | null
  playground_name: string | null
}
type UnassignedSlot = Pick<TrainingSlot, 'training_date' | 'starts_at' | 'duration_minutes' | 'capacity' | 'location'> & { id: string }


export default function Admin({
  memberId,
  clubs,
  playgrounds,
  slots,
  onRefresh,
  onError,
}: {
  memberId: string
  clubs: Club[]
  playgrounds: Playground[]
  slots: TrainingSlot[]
  onRefresh: () => Promise<void>
  onError: (text: string) => void
}) {
  const [clubName, setClubName] = useState('')
  const [adminBookings, setAdminBookings] = useState<AdminBooking[]>([])
  const [adminBookingsError, setAdminBookingsError] = useState('')
  const [busyAdminBooking, setBusyAdminBooking] = useState<string | null>(null)
  const [playgroundName, setPlaygroundName] = useState('')
  const [playgroundAddress, setPlaygroundAddress] = useState('')
  const [sessionDate, setSessionDate] = useState('')
  const [sessionTime, setSessionTime] = useState('17:30')
  const [sessionDuration, setSessionDuration] = useState('90')
  const [sessionCapacity, setSessionCapacity] = useState('20')
  const [sessionClubId, setSessionClubId] = useState('')
  const [sessionPlaygroundId, setSessionPlaygroundId] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [invitedEmail, setInvitedEmail] = useState('')
  const [memberClubId, setMemberClubId] = useState('')
  const [busy, setBusy] = useState(false)
  const [memberFeedback, setMemberFeedback] = useState<MemberFeedback[]>([])
  const [feedbackError, setFeedbackError] = useState('')
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null)
  const [accounts, setAccounts] = useState<ClubAccount[]>([])
  const [accountsError, setAccountsError] = useState('')
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null)
  const [unassignedSlots, setUnassignedSlots] = useState<UnassignedSlot[]>([])
  const [unassignedSlotId, setUnassignedSlotId] = useState('')
  const [unassignedClubId, setUnassignedClubId] = useState('')
  const [unassignedPlaygroundId, setUnassignedPlaygroundId] = useState('')
  const [today] = useState(() => dateKey(new Date()))

  useEffect(() => {
    if (!supabase) return
    void Promise.all([
      supabase
        .from('member_feedback')
        .select('id, member_id, type, message, contact_email, display_name, rating, status, created_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('training_slots')
        .select('id, training_date, starts_at, duration_minutes, capacity, location')
        .is('club_id', null)
        .gte('training_date', today)
        .order('training_date')
        .order('starts_at'),
      supabase.rpc('list_club_accounts'),
      supabase.rpc('list_upcoming_bookings'),
    ]).then(([feedbackResult, slotsResult, accountsResult, bookingsResult]) => {
      if (bookingsResult.error) setAdminBookingsError(bookingsResult.error.message)
      else setAdminBookings(bookingsResult.data ?? [])
      if (feedbackResult.error) setFeedbackError(feedbackResult.error.message)
      else setMemberFeedback(feedbackResult.data ?? [])
      if (slotsResult.error) setFeedbackError(slotsResult.error.message)
      else setUnassignedSlots(slotsResult.data ?? [])
      if (accountsResult.error) setAccountsError(accountsResult.error.message)
      else setAccounts(accountsResult.data ?? [])
    })
  }, [today])

  async function updateFeedbackStatus(item: MemberFeedback, status: MemberFeedback['status']) {
    if (!supabase) return
    setBusyFeedbackId(item.id)
    const { error } = await supabase.from('member_feedback').update({ status }).eq('id', item.id)
    if (error) {
      setFeedbackError(error.message)
      setBusyFeedbackId(null)
      return
    }
    setMemberFeedback((current) => current.map((feedbackItem) => (
      feedbackItem.id === item.id ? { ...feedbackItem, status } : feedbackItem
    )))
    setBusyFeedbackId(null)
  }

  async function reloadAdminBookings() {
    if (!supabase) return
    const { data, error } = await supabase.rpc('list_upcoming_bookings')
    if (error) setAdminBookingsError(error.message)
    else {
      setAdminBookingsError('')
      setAdminBookings(data ?? [])
    }
  }

  async function adminCancelBooking(booking: AdminBooking) {
    if (!supabase) return false
    setBusyAdminBooking(booking.booking_id)
    const { error } = await supabase.rpc('cancel_booking', { p_booking_id: booking.booking_id })
    setBusyAdminBooking(null)
    if (error) {
      onError(bookingErrorText(error.message))
      return false
    }
    setAdminBookings((current) => current.filter((item) => item.booking_id !== booking.booking_id))
    void refreshAfterAdminChange()
    return true
  }

  async function adminChangeBooking(booking: AdminBooking, newSlotId: string) {
    if (!supabase) return false
    setBusyAdminBooking(booking.booking_id)
    const { error } = await supabase.rpc('change_booking', { p_booking_id: booking.booking_id, p_new_slot_id: newSlotId })
    if (error) {
      setBusyAdminBooking(null)
      onError(bookingErrorText(error.message))
      return false
    }
    await reloadAdminBookings()
    setBusyAdminBooking(null)
    void refreshAfterAdminChange()
    return true
  }

  async function removeMember(account: ClubAccount) {
    if (!supabase) return
    if (!window.confirm(`Remove ${account.display_name}? Their account, bookings and messages will be deleted.`)) return
    setBusyAccountId(account.id)
    setAccountsError('')
    const { error } = await supabase.rpc('remove_club_member', { target_id: account.id })
    setBusyAccountId(null)
    if (error) {
      setAccountsError(
        error.message.includes('cannot_remove_admin') ? 'Remove admin access first, then remove the member.'
          : error.message.includes('cannot_remove_self') ? 'You cannot remove your own account.'
            : error.message,
      )
      return
    }
    setAccounts((current) => current.filter((item) => item.id !== account.id))
    setAdminBookings((current) => current.filter((item) => item.member_id !== account.id))
    void refreshAfterAdminChange()
  }

  async function setMemberAdmin(account: ClubAccount, makeAdmin: boolean) {
    if (!supabase) return
    setBusyAccountId(account.id)
    setAccountsError('')

    const { data, error } = await supabase.rpc('set_club_member_admin', {
      target_id: account.id,
      make_admin: makeAdmin,
    })
    if (error) {
      setAccountsError(
        error.message.includes('cannot_change_own_role')
          ? 'You cannot change your own admin access. Ask another admin to do it.'
          : error.message,
      )
      setBusyAccountId(null)
      return
    }
    if (!data) {
      setAccountsError('That account is no longer available. Refresh and try again.')
      setBusyAccountId(null)
      return
    }

    setAccounts((current) => current.map((item) => (
      item.id === account.id ? { ...item, role: makeAdmin ? 'admin' : 'member' } : item
    )))
    setBusyAccountId(null)
  }

  async function refreshAfterAdminChange() {
    try {
      await onRefresh()
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Club data could not be refreshed.')
    }
  }

  async function assignExistingSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    const playground = playgrounds.find((item) => item.id === unassignedPlaygroundId)
    if (!playground) {
      onError('Choose a playground for this session.')
      return
    }
    setBusy(true)
    const { error } = await supabase
      .from('training_slots')
      .update({ club_id: unassignedClubId, playground_id: playground.id, location: playground.name })
      .eq('id', unassignedSlotId)
      .is('club_id', null)
    if (error) {
      onError(error.message)
      setBusy(false)
      return
    }
    setUnassignedSlots((current) => current.filter((slot) => slot.id !== unassignedSlotId))
    setUnassignedSlotId('')
    setBusy(false)
    void refreshAfterAdminChange()
  }

  async function createClub(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    const { error } = await supabase.from('clubs').insert({ name: clubName.trim() })
    if (error) {
      onError(error.message)
      setBusy(false)
      return
    }
    setClubName('')
    setBusy(false)
    void refreshAfterAdminChange()
  }

  async function createPlayground(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    const { error } = await supabase.from('playgrounds').insert({
      name: playgroundName.trim(),
      address: playgroundAddress.trim(),
    })
    if (error) {
      onError(error.message)
      setBusy(false)
      return
    }
    setPlaygroundName('')
    setPlaygroundAddress('')
    setBusy(false)
    void refreshAfterAdminChange()
  }

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    const playground = playgrounds.find((item) => item.id === sessionPlaygroundId)
    if (!playground) {
      onError('Choose a playground for this session.')
      return
    }
    setBusy(true)
    const { error } = await supabase.from('training_slots').insert({
      training_date: sessionDate,
      starts_at: sessionTime,
      duration_minutes: Number(sessionDuration),
      capacity: Number(sessionCapacity),
      location: playground.name,
      club_id: sessionClubId,
      playground_id: playground.id,
    })
    if (error) {
      onError(error.message)
      setBusy(false)
      return
    }
    setSessionDate('')
    setBusy(false)
    void refreshAfterAdminChange()
  }

  async function inviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    const { error } = await supabase.functions.invoke('invite-team-member', {
      body: { email: memberEmail.trim(), clubId: memberClubId },
    })
    if (error) {
      let errorCode = ''
      if (error.context instanceof Response) {
        const body: { error?: string } = await error.context.json().catch(() => ({}))
        errorCode = body.error ?? ''
      }
      const errorText: Record<string, string> = {
        admin_required: 'Only a club admin can invite team members.',
        invalid_email: 'Enter a valid email address.',
        invalid_club: 'Choose a valid football club.',
        invitation_service_unavailable: 'Member invitations are temporarily unavailable.',
        membership_creation_failed: 'The invitation was sent, but the club membership could not be saved. Check the club member list before retrying.',
      }
      onError(errorText[errorCode] ?? error.message)
      setBusy(false)
      return
    }
    setInvitedEmail(memberEmail.trim())
    setMemberEmail('')
    setBusy(false)
  }

  return (
    <>
      <section className="welcome-row page-title-row">
        <div>
          <h1>Manage your club</h1>
          <p className="welcome-subtitle">Clubs, playgrounds, sessions and member invitations.</p>
        </div>
      </section>
      <section className="admin-grid" aria-label="Club administration">
        <form className="admin-form" onSubmit={(event) => void createClub(event)}>
          <span className="admin-form-icon"><Building2 size={18} /></span>
          <h2>Add a football club</h2>
          <label>Club name<input required value={clubName} onChange={(event) => setClubName(event.target.value)} placeholder="e.g. Riverside FC" /></label>
          <button type="submit" className="button-dark" disabled={busy}><Plus size={16} /> Add club</button>
        </form>

        <form className="admin-form" onSubmit={(event) => void createPlayground(event)}>
          <span className="admin-form-icon"><MapPin size={18} /></span>
          <h2>Add a playground</h2>
          <label>Playground name<input required value={playgroundName} onChange={(event) => setPlaygroundName(event.target.value)} placeholder="e.g. Amahoro Ground" /></label>
          <label>Address<input value={playgroundAddress} onChange={(event) => setPlaygroundAddress(event.target.value)} placeholder="Area or street (optional)" /></label>
          <button type="submit" className="button-dark" disabled={busy}><Plus size={16} /> Add playground</button>
        </form>

        <form className="admin-form" onSubmit={(event) => void createSession(event)}>
          <span className="admin-form-icon"><CalendarDays size={18} /></span>
          <h2>Schedule a session</h2>
          <div className="admin-form-row">
            <label>Date<input required type="date" min={today} value={sessionDate} onChange={(event) => setSessionDate(event.target.value)} /></label>
            <label>Start time<input required type="time" value={sessionTime} onChange={(event) => setSessionTime(event.target.value)} /></label>
          </div>
          <div className="admin-form-row">
            <label>Duration (min)<input required type="number" min="1" value={sessionDuration} onChange={(event) => setSessionDuration(event.target.value)} /></label>
            <label>Capacity<input required type="number" min="1" value={sessionCapacity} onChange={(event) => setSessionCapacity(event.target.value)} /></label>
          </div>
          <label>Football club<select required value={sessionClubId} onChange={(event) => setSessionClubId(event.target.value)}><option value="">Choose a club</option>{clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select></label>
          <label>Playground<select required value={sessionPlaygroundId} onChange={(event) => setSessionPlaygroundId(event.target.value)}><option value="">Choose a playground</option>{playgrounds.map((playground) => <option key={playground.id} value={playground.id}>{playground.name}</option>)}</select></label>
          <button type="submit" className="button-dark" disabled={busy || clubs.length === 0 || playgrounds.length === 0}><Plus size={16} /> Add session</button>
        </form>

        <form className="admin-form" onSubmit={(event) => void assignExistingSession(event)}>
          <span className="admin-form-icon"><CalendarDays size={18} /></span>
          <h2>Link an existing session</h2>
          <label>Unassigned session<select required value={unassignedSlotId} onChange={(event) => setUnassignedSlotId(event.target.value)}><option value="">Choose a session</option>{unassignedSlots.map((slot) => <option key={slot.id} value={slot.id}>{formatDate(slot.training_date)} · {formatTime(slot.starts_at)} · {slot.location}</option>)}</select></label>
          <label>Football club<select required value={unassignedClubId} onChange={(event) => setUnassignedClubId(event.target.value)}><option value="">Choose a club</option>{clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select></label>
          <label>Playground<select required value={unassignedPlaygroundId} onChange={(event) => setUnassignedPlaygroundId(event.target.value)}><option value="">Choose a playground</option>{playgrounds.map((playground) => <option key={playground.id} value={playground.id}>{playground.name}</option>)}</select></label>
          <button type="submit" className="button-dark" disabled={busy || unassignedSlots.length === 0 || clubs.length === 0 || playgrounds.length === 0}><Plus size={16} /> Link session</button>
          {unassignedSlots.length === 0 && <p className="admin-hint">There are no upcoming unassigned sessions.</p>}
        </form>

        <form className="admin-form" onSubmit={(event) => void inviteMember(event)}>
          <span className="admin-form-icon"><UsersRound size={18} /></span>
          <h2>Invite a team member</h2>
          <label>Email address<input required type="email" autoComplete="email" value={memberEmail} onChange={(event) => { setMemberEmail(event.target.value); setInvitedEmail('') }} placeholder="member@example.com" /></label>
          <label>Football club<select required value={memberClubId} onChange={(event) => setMemberClubId(event.target.value)}><option value="">Choose a club</option>{clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select></label>
          <button type="submit" className="button-dark" disabled={busy || clubs.length === 0}><Plus size={16} /> Send invitation</button>
          {clubs.length === 0 && <p className="admin-hint">Add a football club before inviting members.</p>}
          {invitedEmail && <p className="admin-hint admin-hint-ok" role="status"><Check size={14} /> Invitation sent to {invitedEmail}</p>}
        </form>
      </section>
      <section className="admin-members">
        <div className="section-heading">
          <div><h2>Upcoming bookings</h2></div>
          <span className="sessions-count">{adminBookings.length} {adminBookings.length === 1 ? 'booking' : 'bookings'}</span>
        </div>
        {adminBookingsError ? (
          <div className="notice notice-error" role="alert">{adminBookingsError}</div>
        ) : adminBookings.length > 0 ? (
          <div className="members-list">
            {adminBookings.map((booking) => (
              <article className="member-row admin-booking-row" key={booking.booking_id}>
                <div className="member-identity">
                  <strong>{booking.member_name}</strong>
                  <span>{slotLabel(booking)}</span>
                  <small>{booking.duration_minutes} min · {booking.member_email}</small>
                </div>
                <BookingActions
                  options={slots}
                  busy={busyAdminBooking === booking.booking_id}
                  confirmText={`Cancel ${booking.member_name}'s booking?`}
                  onCancel={() => adminCancelBooking(booking)}
                  onChange={(slotId) => adminChangeBooking(booking, slotId)}
                />
              </article>
            ))}
          </div>
        ) : (
          <EmptyState title="No upcoming bookings" detail="Bookings appear here as members reserve sessions." />
        )}
      </section>
      <section className="admin-members">
        <div className="section-heading">
          <div><h2>Team members</h2></div>
          <span className="sessions-count">{accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}</span>
        </div>
        {accountsError ? (
          <div className="notice notice-error" role="alert">{accountsError}</div>
        ) : accounts.length > 0 ? (
          <div className="members-list">
            {accounts.map((account) => {
              const isSelf = account.id === memberId
              const isAccountAdmin = account.role === 'admin'
              return (
                <article className="member-row" key={account.id}>
                  <div className="member-identity">
                    <strong>{account.display_name}{isSelf && <span className="member-you">You</span>}</strong>
                    <span>{account.email}</span>
                    <small>
                      Joined {formatDate(account.created_at.slice(0, 10))}
                      {account.last_sign_in_at
                        ? ` · Last seen ${formatDate(account.last_sign_in_at.slice(0, 10))}`
                        : ' · Has not signed in yet'}
                    </small>
                  </div>
                  <span className={`member-role ${isAccountAdmin ? 'member-role-admin' : ''}`}>{isAccountAdmin ? 'Admin' : 'Member'}</span>
                  <button
                    type="button"
                    className="member-action"
                    disabled={isSelf || busyAccountId === account.id}
                    title={isSelf ? 'Another admin has to change your own access.' : undefined}
                    onClick={() => void setMemberAdmin(account, !isAccountAdmin)}
                  >
                    {busyAccountId === account.id ? 'Saving…' : isAccountAdmin ? 'Remove admin' : 'Make admin'}
                  </button>
                  <button
                    type="button"
                    className="member-action member-action-danger"
                    disabled={isSelf || isAccountAdmin || busyAccountId === account.id}
                    title={isSelf ? 'You cannot remove your own account.' : isAccountAdmin ? 'Remove admin access first.' : undefined}
                    onClick={() => void removeMember(account)}
                  >
                    Remove
                  </button>
                </article>
              )
            })}
          </div>
        ) : (
          <EmptyState title="No accounts yet" detail="Members appear here after they sign in or are invited." />
        )}
      </section>
      <section className="admin-inbox">
        <div className="section-heading">
          <div><h2>Issues and testimonials</h2></div>
          <span className="sessions-count">{memberFeedback.length} {memberFeedback.length === 1 ? 'message' : 'messages'}</span>
        </div>
        {feedbackError ? (
          <div className="notice notice-error" role="alert">{feedbackError}</div>
        ) : memberFeedback.length > 0 ? (
          <div className="admin-inbox-list">
            {memberFeedback.map((item) => (
              <article className="admin-message" key={item.id}>
                <div className="admin-message-heading">
                  <span className={`feedback-type feedback-type-${item.type}`}>{item.type === 'issue' ? 'Issue report' : 'Testimonial'}</span>
                  <span className="feedback-status">{item.status}</span>
                  <time>{formatDate(item.created_at.slice(0, 10))}</time>
                </div>
                {item.type === 'testimonial' && item.rating !== null && <span className="testimonial-stars" aria-label={`${item.rating} out of 5 stars`}>{'★'.repeat(item.rating)}</span>}
                <p>{item.message}</p>
                <div className="admin-message-footer">
                  {item.type === 'testimonial' ? <strong>{item.display_name}</strong> : (
                    item.contact_email
                      ? <a href={`mailto:${encodeURIComponent(item.contact_email)}?subject=${encodeURIComponent('About your Kickoffs issue report')}`}>{item.contact_email}</a>
                      : <span>No reply email provided</span>
                  )}
                  <div className="admin-message-actions">
                    {item.type === 'issue' && item.status !== 'resolved' && (
                      <button type="button" disabled={busyFeedbackId === item.id} onClick={() => void updateFeedbackStatus(item, 'resolved')}>Resolve</button>
                    )}
                    {item.type === 'testimonial' && item.status !== 'published' && (
                      <button type="button" disabled={busyFeedbackId === item.id} onClick={() => void updateFeedbackStatus(item, 'published')}>Publish</button>
                    )}
                    {item.type === 'testimonial' && item.status === 'published' && (
                      <button type="button" disabled={busyFeedbackId === item.id} onClick={() => void updateFeedbackStatus(item, 'rejected')}>Unpublish</button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState title="No member messages yet" detail="Issue reports and submitted testimonials will appear here." />
        )}
      </section>
    </>
  )
}
