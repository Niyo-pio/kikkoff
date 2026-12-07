import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Building2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Dumbbell,
  LogOut,
  MessageCircle,
  MapPin,
  Menu,
  Plus,
  Send,
  ShieldCheck,
  Star,
  UsersRound,
  X,
} from 'lucide-react'
import { App as CapacitorApp } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import type { Booking, Club, MemberFeedback, Playground, Testimonial, TrainingSlot } from './lib/types'
import './App.css'

type Screen = 'overview' | 'training' | 'bookings' | 'support' | 'admin'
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

const navigation: { id: Screen; label: string; icon: typeof CalendarDays }[] = [
  { id: 'overview', label: 'Overview', icon: CalendarDays },
  { id: 'training', label: 'Training', icon: Dumbbell },
  { id: 'bookings', label: 'My bookings', icon: Check },
  { id: 'support', label: 'Contact admin', icon: MessageCircle },
  { id: 'admin', label: 'Manage club', icon: UsersRound },
]

// Each screen has its own address so links, refresh and the back button work.
const screenPaths: Record<Screen, string> = {
  overview: '/',
  training: '/training',
  bookings: '/bookings',
  support: '/contact',
  admin: '/admin',
}

function screenFromPath(pathname: string): Screen {
  const path = pathname.replace(/\/+$/, '') || '/'
  const match = (Object.keys(screenPaths) as Screen[]).find((key) => screenPaths[key] === path)
  return match ?? 'overview'
}

function firstName(user: User) {
  const name = user.user_metadata.full_name ?? user.user_metadata.name ?? ''
  return name.trim().split(/\s+/)[0] || user.email?.split('@')[0] || 'there'
}

function initials(user: User) {
  const name = user.user_metadata.full_name ?? user.user_metadata.name ?? user.email ?? 'K'
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part: string) => part[0]?.toUpperCase())
    .join('')
}

function formatDate(date: string, options: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...options,
  }).format(new Date(`${date}T12:00:00`))
}

function formatTime(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  const suffix = hours >= 12 ? 'pm' : 'am'
  const hour = hours % 12 || 12
  return `${hour}:${String(minutes).padStart(2, '0')} ${suffix}`
}

function dateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const bookingErrors: Record<string, string> = {
  booking_exists: 'That member already has a place in that session.',
  booking_not_found: 'That booking no longer exists. Refresh and try again.',
  slot_full: 'That session has just filled up. Please choose another one.',
  slot_has_passed: 'That session has already started.',
  slot_not_found: 'That session is no longer available. Please refresh and try again.',
}

function bookingErrorText(message: string) {
  const code = Object.keys(bookingErrors).find((key) => message.includes(key))
  return code ? bookingErrors[code] : message
}

function slotLabel(slot: Pick<TrainingSlot, 'training_date' | 'starts_at' | 'club_name' | 'playground_name' | 'location'>) {
  return `${formatDate(slot.training_date)} · ${formatTime(slot.starts_at)} · ${slot.club_name ?? slot.playground_name ?? slot.location}`
}

async function fetchMemberData(memberId: string) {
  const client = supabase
  if (!client) throw new Error('Supabase is not configured.')

  const [slotsResult, bookingsResult, clubsResult, playgroundsResult, feedbackResult] = await Promise.all([
    client.rpc('get_available_training_slots'),
    client
      .from('bookings')
      .select('id, slot_id, status, created_at, training_slots!bookings_slot_id_fkey(id, training_date, starts_at, duration_minutes, capacity, location, club_id, playground_id)')
      .eq('member_id', memberId)
      .eq('status', 'confirmed'),
    client.from('clubs').select('id, name').order('name'),
    client.from('playgrounds').select('id, name, address').order('name'),
    client.from('member_feedback').select('id, member_id, type, message, contact_email, display_name, rating, status, created_at').eq('member_id', memberId).order('created_at', { ascending: false }),
  ])

  if (slotsResult.error) throw new Error(slotsResult.error.message)
  if (bookingsResult.error) throw new Error(bookingsResult.error.message)
  if (clubsResult.error) throw new Error(clubsResult.error.message)
  if (playgroundsResult.error) throw new Error(playgroundsResult.error.message)
  if (feedbackResult.error) throw new Error(feedbackResult.error.message)

  const bookings = (bookingsResult.data ?? [])
    .map((booking) => {
      const { training_slots: slot, ...bookingDetails } = booking
      return slot ? { ...bookingDetails, slot } : null
    })
    .filter((booking): booking is Booking => booking !== null)
    .sort((a, b) => `${a.slot.training_date}${a.slot.starts_at}`.localeCompare(`${b.slot.training_date}${b.slot.starts_at}`))

  return {
    slots: slotsResult.data ?? [],
    bookings,
    clubs: clubsResult.data ?? [],
    playgrounds: playgroundsResult.data ?? [],
    feedback: feedbackResult.data ?? [],
  }
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(() => Boolean(supabase))
  const [screen, setScreenState] = useState<Screen>(() => screenFromPath(window.location.pathname))
  const setScreen = useCallback((next: Screen) => {
    setScreenState(next)
    if (window.location.pathname !== screenPaths[next]) {
      window.history.pushState(null, '', screenPaths[next])
      window.scrollTo(0, 0)
    }
  }, [])
  const [slots, setSlots] = useState<TrainingSlot[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [clubs, setClubs] = useState<Club[]>([])
  const [playgrounds, setPlaygrounds] = useState<Playground[]>([])
  const [feedback, setFeedback] = useState<MemberFeedback[]>([])
  const [loadedMemberId, setLoadedMemberId] = useState<string | null>(null)
  const [busySlot, setBusySlot] = useState<string | null>(null)
  const [busyBooking, setBusyBooking] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; kind: 'success' | 'error' } | null>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [signInError, setSignInError] = useState('')
  const [adminAvailable, setAdminAvailable] = useState(false)
  const [claimingAdmin, setClaimingAdmin] = useState(false)
  const [now] = useState(() => new Date())
  const dataLoading = Boolean(user && loadedMemberId !== user.id)
  const isAdmin = user?.app_metadata?.role === 'admin'

  useEffect(() => {
    const client = supabase
    if (!client) return

    let active = true
    let appUrlListener: PluginListenerHandle | undefined
    client.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) setSignInError(error.message)
      setUser(data.session?.user ?? null)
      setAuthLoading(false)
    })

    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthLoading(false)
    })

    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('appUrlOpen', async ({ url }) => {
        let callbackUrl: URL
        try {
          callbackUrl = new URL(url)
        } catch {
          setSignInError('Google sign-in returned an invalid callback URL.')
          return
        }

        if (callbackUrl.protocol !== 'com.riversidefc.kickoffs:' || callbackUrl.host !== 'auth') return
        const code = callbackUrl.searchParams.get('code')
        if (!code) {
          setSignInError('Google sign-in did not return an authorization code. Please try again.')
          return
        }

        try {
          await Browser.close()
          const { error } = await client.auth.exchangeCodeForSession(code)
          if (error) setSignInError(error.message)
        } catch (error) {
          setSignInError(error instanceof Error ? error.message : 'Google sign-in could not be completed.')
        }
      }).then((listener) => {
        if (active) appUrlListener = listener
        else void listener.remove()
      })
    }

    return () => {
      active = false
      listener.subscription.unsubscribe()
      if (appUrlListener) void appUrlListener.remove()
    }
  }, [])

  useEffect(() => {
    if (!user) return
    let active = true
    void fetchMemberData(user.id).then(
      (data) => {
        if (!active) return
        setSlots(data.slots)
        setBookings(data.bookings)
        setClubs(data.clubs)
        setPlaygrounds(data.playgrounds)
        setFeedback(data.feedback)
        setLoadedMemberId(user.id)
      },
      (error: unknown) => {
        if (!active) return
        setMessage({
          text: error instanceof Error ? error.message : 'Could not load your club schedule.',
          kind: 'error',
        })
        setLoadedMemberId(user.id)
      },
    )
    return () => {
      active = false
    }
  }, [user])

  useEffect(() => {
    if (!supabase || !user || isAdmin) {
      setAdminAvailable(false)
      return
    }

    let active = true
    void supabase.rpc('club_admin_exists').then(({ data, error }) => {
      if (!active || error) return
      // club_admin_exists() is true once anyone holds the role; the claim is only offered before that.
      setAdminAvailable(data === false)
    })
    return () => {
      active = false
    }
  }, [user, isAdmin])

  useEffect(() => {
    function onPopState() {
      setScreenState(screenFromPath(window.location.pathname))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Unknown addresses and the admin page for non-admins fall back to the overview.
  useEffect(() => {
    if (!user || authLoading) return
    const allowed = screen !== 'admin' || isAdmin
    const target = allowed ? screenPaths[screen] : '/'
    if (!allowed) setScreenState('overview')
    if (window.location.pathname !== target) window.history.replaceState(null, '', target)
  }, [user, authLoading, screen, isAdmin])

  useEffect(() => {
    const label = navigation.find((item) => item.id === screen)?.label
    document.title = user && label && screen !== 'overview' ? `${label} · Kickoffs` : 'Kickoffs'
  }, [screen, user])

  const refreshMemberData = useCallback(async () => {
    if (!user) return
    const data = await fetchMemberData(user.id)
    setSlots(data.slots)
    setBookings(data.bookings)
    setClubs(data.clubs)
    setPlaygrounds(data.playgrounds)
    setFeedback(data.feedback)
  }, [user])

  const upcomingBookings = useMemo(() => {
    const today = now.toISOString().slice(0, 10)
    return bookings.filter((booking) => booking.slot.training_date >= today)
  }, [bookings, now])

  async function signInWithGoogle() {
    if (!supabase) return
    setSignInError('')
    const isNative = Capacitor.isNativePlatform()
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: isNative ? 'com.riversidefc.kickoffs://auth/callback' : window.location.origin,
          skipBrowserRedirect: isNative,
        },
      })
      if (error) {
        setSignInError(error.message)
        return
      }
      if (isNative && data.url) await Browser.open({ url: data.url })
    } catch (error) {
      setSignInError(error instanceof Error ? error.message : 'Google sign-in could not be opened.')
    }
  }

  async function signOut() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) setMessage({ text: error.message, kind: 'error' })
  }

  async function claimAdmin() {
    if (!supabase) return
    setClaimingAdmin(true)
    setMessage(null)

    const { data: claimed, error } = await supabase.rpc('claim_club_admin')
    if (error) {
      setMessage({ text: error.message, kind: 'error' })
      setClaimingAdmin(false)
      return
    }
    if (!claimed) {
      setAdminAvailable(false)
      setMessage({ text: 'A club admin is already set up. Ask them to give your account admin access.', kind: 'error' })
      setClaimingAdmin(false)
      return
    }

    setAdminAvailable(false)
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession()
    if (refreshError) {
      setMessage({ text: 'Admin access was granted. Sign out and back in to open the admin tools.', kind: 'success' })
    } else {
      setUser(refreshed.session?.user ?? null)
      setScreen('admin')
      setMessage({ text: 'You are now the club admin. Manage clubs, sessions, members and feedback from Manage club.', kind: 'success' })
    }
    setClaimingAdmin(false)
  }

  async function cancelBooking(bookingId: string) {
    if (!supabase) return false
    setBusyBooking(bookingId)
    setMessage(null)
    const { error } = await supabase.rpc('cancel_booking', { p_booking_id: bookingId })
    setBusyBooking(null)
    if (error) {
      setMessage({ text: bookingErrorText(error.message), kind: 'error' })
      return false
    }
    setBookings((current) => current.filter((booking) => booking.id !== bookingId))
    setMessage({ text: 'Your booking was cancelled.', kind: 'success' })
    void refreshMemberData().catch(() => undefined)
    return true
  }

  async function changeBooking(bookingId: string, newSlotId: string) {
    if (!supabase) return false
    setBusyBooking(bookingId)
    setMessage(null)
    const { error } = await supabase.rpc('change_booking', { p_booking_id: bookingId, p_new_slot_id: newSlotId })
    if (error) {
      setBusyBooking(null)
      setMessage({ text: bookingErrorText(error.message), kind: 'error' })
      return false
    }
    const newSlot = slots.find((slot) => slot.slot_id === newSlotId)
    setMessage({ text: newSlot ? `Your booking moved to ${slotLabel(newSlot)}.` : 'Your booking was changed.', kind: 'success' })
    await refreshMemberData().catch(() => undefined)
    setBusyBooking(null)
    return true
  }

  async function bookSlot(slot: TrainingSlot) {
    if (!supabase) return
    setBusySlot(slot.slot_id)
    setMessage(null)

    const { data, error } = await supabase.functions.invoke('book-training', {
      body: { slotId: slot.slot_id },
    })

    if (error) {
      let errorCode = ''
      if (error.context instanceof Response) {
        const body: { error?: string } = await error.context.json().catch(() => ({}))
        errorCode = body.error ?? ''
      }
      const errorText: Record<string, string> = {
        booking_exists: 'You already have a place in this session.',
        slot_full: 'That session has just filled up. Please choose another one.',
        slot_has_passed: 'That session has already started. Please choose another one.',
        slot_not_found: 'That session is no longer available. Please refresh and try again.',
      }
      setMessage({
        text: errorText[errorCode] ?? error.message ?? 'We could not complete that booking. Please try again.',
        kind: 'error',
      })
      setBusySlot(null)
      return
    }

    if (!data || typeof data.bookingId !== 'string') {
      setMessage({ text: 'Your booking could not be confirmed. Please refresh and try again.', kind: 'error' })
      setBusySlot(null)
      return
    }

    const confirmedBooking: Booking = {
      id: data.bookingId,
      slot_id: slot.slot_id,
      status: 'confirmed',
      created_at: new Date().toISOString(),
      slot: {
        id: slot.slot_id,
        training_date: slot.training_date,
        starts_at: slot.starts_at,
        duration_minutes: slot.duration_minutes,
        capacity: slot.capacity ?? 0,
        location: slot.location,
        club_id: slot.club_id,
        playground_id: slot.playground_id,
      },
    }
    setBookings((current) => [...current, confirmedBooking].sort(
      (a, b) => `${a.slot.training_date}${a.slot.starts_at}`.localeCompare(`${b.slot.training_date}${b.slot.starts_at}`),
    ))
    setSlots((current) => current
      .map((available) => available.slot_id === slot.slot_id && typeof available.spots_left === 'number'
        ? { ...available, spots_left: available.spots_left - 1 }
        : available)
      .filter((available) => available.slot_id !== slot.slot_id || available.spots_left !== 0))
    setMessage({
      text: `You're booked for ${formatDate(slot.training_date)} at ${formatTime(slot.starts_at)}. Check My bookings for your session details.`,
      kind: 'success',
    })
    setBusySlot(null)
  }

  if (authLoading) {
    return (
      <main className="loading-screen" aria-label="Loading Kickoffs">
        <BrandMark />
        <span className="loader" />
      </main>
    )
  }

  if (!user || !supabase) {
    return (
      <SignInScreen
        configured={Boolean(supabase)}
        error={signInError}
        onSignIn={() => void signInWithGoogle()}
      />
    )
  }

  const greetingName = firstName(user)
  const displayName = user.user_metadata.full_name ?? user.user_metadata.name ?? user.email ?? 'Club member'
  const visibleNavigation = isAdmin ? navigation : navigation.filter((item) => item.id !== 'admin')

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-top">
          <a className="brand" href="/" onClick={(event) => { event.preventDefault(); setScreen('overview') }}>
            <span className="brand-word">kickoffs</span>
          </a>
          <button
            type="button"
            className="icon-button mobile-close"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="side-nav" aria-label="Main navigation">
          {visibleNavigation.map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              className={`nav-link ${screen === id ? 'nav-link-active' : ''}`}
              onClick={() => {
                setScreen(id)
                setMobileMenuOpen(false)
              }}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {id === 'bookings' && upcomingBookings.length > 0 && (
                <span className="nav-count">{upcomingBookings.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="member-profile">
          <span className="avatar">{initials(user)}</span>
          <span className="member-copy"><strong>{displayName}</strong><small>{isAdmin ? 'Club admin' : 'Club member'}</small></span>
          <button type="button" className="icon-button signout-button" onClick={() => void signOut()} aria-label="Sign out">
            <LogOut size={17} />
          </button>
        </div>
        <nav className="legal-links sidebar-legal-links" aria-label="Legal">
          <a href="/privacy-policy.html">Privacy</a>
          <a href="/terms-of-service.html">Terms</a>
        </nav>
      </aside>

      {mobileMenuOpen && <button className="scrim" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu" />}

      <main className="main-content">
        <header className="topbar">
          <button type="button" className="icon-button mobile-menu-button" onClick={() => setMobileMenuOpen(true)} aria-label="Open navigation">
            <Menu size={21} />
          </button>
          <p className="breadcrumb">{navigation.find((item) => item.id === screen)?.label}</p>
          <div className="topbar-right">
            <span className="today-label">{new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(now)}</span>
            <span className="avatar avatar-small">{initials(user)}</span>
          </div>
        </header>

        <div className="page-wrap">
          {message && (
            <div className={`notice notice-${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>
              {message.kind === 'success' ? <Check size={18} /> : <ShieldCheck size={18} />}
              <span>{message.text}</span>
              <button type="button" className="notice-dismiss" onClick={() => setMessage(null)} aria-label="Dismiss message">
                <X size={16} />
              </button>
            </div>
          )}

          {adminAvailable && (
            <div className="notice notice-admin" role="status">
              <UsersRound size={18} />
              <span>
                <strong>No club admin yet.</strong> Make this account the admin to add clubs, training sessions, members and invite links.
              </span>
              <button type="button" className="admin-claim-button" onClick={() => void claimAdmin()} disabled={claimingAdmin}>
                {claimingAdmin ? 'Setting up…' : 'Make me club admin'}
              </button>
            </div>
          )}

          {screen === 'overview' && (
            <Overview
              name={greetingName}
              slots={slots}
              bookings={upcomingBookings}
              loading={dataLoading}
              busySlot={busySlot}
              onBook={(slot) => void bookSlot(slot)}
              onViewTraining={() => setScreen('training')}
              onViewBookings={() => setScreen('bookings')}
              now={now}
            />
          )}
          {screen === 'training' && (
            <Training
              slots={slots}
              bookings={bookings}
              clubs={clubs}
              playgrounds={playgrounds}
              loading={dataLoading}
              busySlot={busySlot}
              onBook={(slot) => void bookSlot(slot)}
            />
          )}
          {screen === 'bookings' && (
            <Bookings
              bookings={upcomingBookings}
              clubs={clubs}
              slots={slots}
              loading={dataLoading}
              busyBooking={busyBooking}
              onCancel={cancelBooking}
              onChange={changeBooking}
              onFindTraining={() => setScreen('training')}
            />
          )}
          {screen === 'support' && (
            <Support
              memberId={user.id}
              email={user.email ?? ''}
              displayName={displayName}
              feedback={feedback}
              onAdded={(item) => setFeedback((current) => [item, ...current])}
              onError={(text) => setMessage({ text, kind: 'error' })}
              onSuccess={(text) => setMessage({ text, kind: 'success' })}
            />
          )}
          {screen === 'admin' && isAdmin && (
            <Admin
              memberId={user.id}
              clubs={clubs}
              playgrounds={playgrounds}
              slots={slots}
              onRefresh={refreshMemberData}
              onError={(text) => setMessage({ text, kind: 'error' })}
              onSuccess={(text) => setMessage({ text, kind: 'success' })}
            />
          )}
        </div>

        <footer className="page-footer">
          <span>© {now.getFullYear()} Kickoffs</span>
          <button type="button" className="footer-support" onClick={() => setScreen('support')}>Report a problem or leave a testimonial</button>
          <nav className="legal-links" aria-label="Legal">
            <a href="/privacy-policy.html">Privacy policy</a>
            <a href="/terms-of-service.html">Terms of service</a>
          </nav>
        </footer>
      </main>

      <nav className="mobile-tabs" aria-label="Mobile navigation">
        {visibleNavigation.filter((item) => item.id !== 'admin').map(({ id, label, icon: Icon }) => (
          <button type="button" key={id} className={screen === id ? 'mobile-tab-active' : ''} onClick={() => setScreen(id)}>
            <Icon size={19} />
            <span>{label === 'Overview' ? 'Home' : label === 'My bookings' ? 'Bookings' : label === 'Contact admin' ? 'Contact' : label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <span className="brand-mark-line" />
    </span>
  )
}

function SignInScreen({ configured, error, onSignIn }: { configured: boolean; error: string; onSignIn: () => void }) {
  const [testimonial, setTestimonial] = useState<Testimonial | null>(null)
  const [testimonialError, setTestimonialError] = useState(false)

  useEffect(() => {
    if (!supabase) return
    void supabase.rpc('get_public_testimonials').then(({ data, error: loadError }) => {
      if (loadError) {
        setTestimonialError(true)
        return
      }
      setTestimonial(data?.[0] ?? null)
    })
  }, [])

  return (
    <main className="signin-layout">
      <section className="signin-panel">
        <div className="signin-brand"><BrandMark /><span className="brand-word">kickoffs</span></div>
        <div className="signin-copy">
          <h1>Training soon?<br /><em>Come along.</em></h1>
          <p>Pick a date that works and we’ll see you there.</p>
          {configured ? (
            <>
              <button type="button" className="google-button" onClick={onSignIn}>
                <GoogleMark />
                <span>Continue with Google</span>
               
              </button>
              {error && <p className="signin-error" role="alert">{error}</p>}
              <p className="privacy-note"><ShieldCheck size={15} /> Only club members can book sessions.</p>
              {testimonial && (
                <blockquote className="signin-testimonial">
                  <span aria-label={`${testimonial.rating} out of 5 stars`} className="testimonial-stars">{'★'.repeat(testimonial.rating ?? 0)}</span>
                  <p>“{testimonial.message}”</p>
                  <cite>{testimonial.display_name}</cite>
                </blockquote>
              )}
              {testimonialError && <p className="testimonial-error" role="status">Member testimonials are temporarily unavailable.</p>}
            </>
          ) : (
            <div className="setup-notice">
              <strong>Almost ready to kick off</strong>
              <p>Add your Supabase project URL and publishable key to <code>.env.local</code>, then follow the setup steps in the README.</p>
            </div>
          )}
        </div>
        <nav className="legal-links signin-legal-links" aria-label="Legal">
          <a href="/privacy-policy.html">Privacy policy</a>
          <a href="/terms-of-service.html">Terms of service</a>
        </nav>
      </section>
      <section className="signin-art" aria-label="Football pitch illustration">
        <div className="pitch-frame">
          <div className="pitch-line pitch-midline" />
          <div className="pitch-circle" />
          <div className="pitch-box pitch-box-top" />
          <div className="pitch-box pitch-box-bottom" />
          <div className="pitch-goal pitch-goal-top" />
          <div className="pitch-goal pitch-goal-bottom" />
        </div>
      </section>
    </main>
  )
}

function Overview({
  name,
  slots,
  bookings,
  loading,
  busySlot,
  onBook,
  onViewTraining,
  onViewBookings,
  now,
}: {
  name: string
  slots: TrainingSlot[]
  bookings: Booking[]
  loading: boolean
  busySlot: string | null
  onBook: (slot: TrainingSlot) => void
  onViewTraining: () => void
  onViewBookings: () => void
  now: Date
}) {
  const [weekOffset, setWeekOffset] = useState(0)
  const datePicker = useRef<HTMLInputElement>(null)
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7) + weekOffset * 7)
  const weekEnd = new Date(weekStart)
  weekEnd.setDate(weekEnd.getDate() + 7)
  const weekSlots = slots.filter((slot) => slot.training_date >= dateKey(weekStart) && slot.training_date < dateKey(weekEnd))
  const featuredSlot = weekSlots[0]
  const nextBooking = bookings[0]
  const lastDay = new Date(weekEnd)
  lastDay.setDate(lastDay.getDate() - 1)
  const weekLabel = weekOffset === 0
    ? 'This week'
    : `${formatDate(dateKey(weekStart), { day: 'numeric', month: 'short' })} – ${formatDate(dateKey(lastDay), { day: 'numeric', month: 'short' })}`

  function jumpToWeek(value: string) {
    if (!value) return
    const picked = new Date(`${value}T12:00:00`)
    const thisMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7), 12)
    const pickedMonday = new Date(picked.getFullYear(), picked.getMonth(), picked.getDate() - ((picked.getDay() + 6) % 7), 12)
    setWeekOffset(Math.round((pickedMonday.getTime() - thisMonday.getTime()) / (7 * 24 * 60 * 60 * 1000)))
  }

  function openDatePicker() {
    const input = datePicker.current
    if (!input) return
    try {
      input.showPicker()
    } catch {
      input.focus()
    }
  }

  return (
    <>
      <section className="welcome-row">
        <div>
          <h1>Good to see you, {name}.</h1>
        </div>
        <div className="week-controls" aria-label="Choose schedule week">
          <button type="button" className="week-step" onClick={() => setWeekOffset((offset) => offset - 1)} aria-label="Previous week">
            <ChevronLeft size={16} />
          </button>
          <div className="week-picker">
            <button type="button" className="week-chip" onClick={openDatePicker} aria-label={`${weekLabel}. Choose a date to jump to its week`}>
              <CalendarDays size={16} /><span>{weekLabel}</span>
            </button>
            <input
              ref={datePicker}
              type="date"
              className="week-date-input"
              tabIndex={-1}
              aria-hidden="true"
              value={dateKey(weekStart)}
              onChange={(event) => jumpToWeek(event.target.value)}
            />
          </div>
          <button type="button" className="week-step" onClick={() => setWeekOffset((offset) => offset + 1)} aria-label="Next week">
            <ChevronRight size={16} />
          </button>
          {weekOffset !== 0 && (
            <button type="button" className="week-today" onClick={() => setWeekOffset(0)}>Today</button>
          )}
        </div>
      </section>

      <section className="hero-grid">
        <div className="pitch-card">
          <div className="pitch-card-lines">
            <span className="card-center-line" /><span className="card-center-circle" />
            <span className="card-box card-box-left" /><span className="card-box card-box-right" />
          </div>
          <div className="pitch-card-content">
            <h2>{nextBooking ? 'Your next session' : featuredSlot ? 'Next open session' : 'No sessions this week'}</h2>
            <p>{nextBooking ? `${nextBooking.slot.location} · ${nextBooking.slot.duration_minutes} min` : featuredSlot ? 'Book a place before it fills up.' : 'Use the arrows to check other weeks.'}</p>
            {nextBooking ? (
              <div className="featured-session">
                <span className="featured-date">{formatDate(nextBooking.slot.training_date, { weekday: 'short', day: 'numeric' })}</span>
                <span className="featured-divider" />
                <span><strong>{formatTime(nextBooking.slot.starts_at)}</strong><small>{nextBooking.slot.location}</small></span>
              </div>
            ) : featuredSlot ? (
              <div className="featured-session">
                <span className="featured-date">{formatDate(featuredSlot.training_date, { weekday: 'short', day: 'numeric' })}</span>
                <span className="featured-divider" />
                <span><strong>{formatTime(featuredSlot.starts_at)}</strong><small>{featuredSlot.club_name ?? featuredSlot.playground_name ?? featuredSlot.location}</small></span>
              </div>
            ) : null}
            <button type="button" className="button-lime" onClick={onViewTraining}>
              {nextBooking ? 'See all sessions' : 'Find a session'}
            </button>
          </div>
        </div>

        <div className="member-card">
          <div className="season-number">{bookings.length}<span> upcoming<br />{bookings.length === 1 ? 'booking' : 'bookings'}</span></div>
          <button type="button" className="text-link" onClick={onViewBookings}>View bookings</button>
        </div>
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div><h2>Coming up at the club</h2></div>
          <button type="button" className="text-link" onClick={onViewTraining}>All training</button>
        </div>
        {loading ? <LoadingLine /> : weekSlots.length > 0 ? (
          <div className="session-list">
            {weekSlots.slice(0, 3).map((slot) => (
              <SessionCard key={slot.slot_id} slot={slot} busy={busySlot === slot.slot_id} onBook={onBook} />
            ))}
          </div>
        ) : slots.length > 0 ? (
          <EmptyState title={`No sessions ${weekOffset === 0 ? 'this week' : 'in this week'}`} detail="Use the week arrows to browse the club schedule." />
        ) : <EmptyState title="No sessions on the calendar just yet" detail="Check back soon — your team manager will add the next training dates." />}
      </section>

      <section className="next-bookings-row">
        <div className="section-heading compact-heading">
          <div><h2>Your next booking</h2></div>
          <button type="button" className="text-link" onClick={onViewBookings}>My bookings</button>
        </div>
        {loading ? <LoadingLine /> : bookings[0] ? (
          <div className="booking-strip">
            <span className="booking-strip-copy"><strong>{bookings[0].slot.location}</strong><small>{formatDate(bookings[0].slot.training_date)} · {formatTime(bookings[0].slot.starts_at)} · {bookings[0].slot.duration_minutes} min</small></span>
            <span className="confirmed-pill"><Check size={14} /> Confirmed</span>
            <button type="button" className="arrow-circle" onClick={onViewBookings} aria-label="View all bookings"></button>
          </div>
        ) : (
          <div className="empty-booking"><span className="empty-booking-icon"><CalendarDays size={20} /></span><span><strong>No bookings yet</strong><small>Pick a session above to get started.</small></span><button type="button" className="text-link" onClick={onViewTraining}>Browse training</button></div>
        )}
      </section>
    </>
  )
}

function Training({
  slots,
  bookings,
  clubs,
  playgrounds,
  loading,
  busySlot,
  onBook,
}: {
  slots: TrainingSlot[]
  bookings: Booking[]
  clubs: Club[]
  playgrounds: Playground[]
  loading: boolean
  busySlot: string | null
  onBook: (slot: TrainingSlot) => void
}) {
  const [clubFilter, setClubFilter] = useState('')
  const [playgroundFilter, setPlaygroundFilter] = useState('')
  const bookedIds = new Set(bookings.map((booking) => booking.slot_id))
  const filteredSlots = slots.filter((slot) => (
    (!clubFilter || slot.club_id === clubFilter)
    && (!playgroundFilter || slot.playground_id === playgroundFilter)
  ))

  return (
    <>
      <section className="welcome-row page-title-row">
        <div>
          <h1>Training</h1>
          <p className="welcome-subtitle">Pick a session and book your place.</p>
        </div>
      </section>
      <section className="section-block training-page-list">
        <div className="section-heading">
          <div><h2>Find your next session</h2></div>
          <span className="sessions-count">{filteredSlots.length} {filteredSlots.length === 1 ? 'session' : 'sessions'} available</span>
        </div>
        <div className="schedule-filters">
          <label>
            <span>Football club</span>
            <select value={clubFilter} onChange={(event) => setClubFilter(event.target.value)}>
              <option value="">All clubs</option>
              {clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}
            </select>
          </label>
          <label>
            <span>Playground</span>
            <select value={playgroundFilter} onChange={(event) => setPlaygroundFilter(event.target.value)}>
              <option value="">All playgrounds</option>
              {playgrounds.map((playground) => <option key={playground.id} value={playground.id}>{playground.name}</option>)}
            </select>
          </label>
        </div>
        {loading ? <LoadingLine /> : filteredSlots.length > 0 ? (
          <div className="session-list">
            {filteredSlots.map((slot) => (
              <SessionCard
                key={slot.slot_id}
                slot={slot}
                booked={bookedIds.has(slot.slot_id)}
                busy={busySlot === slot.slot_id}
                onBook={onBook}
              />
            ))}
          </div>
        ) : <EmptyState title="No matching sessions" detail="Try changing the club or playground filter." />}
      </section>
    </>
  )
}

function Admin({
  memberId,
  clubs,
  playgrounds,
  slots,
  onRefresh,
  onError,
  onSuccess,
}: {
  memberId: string
  clubs: Club[]
  playgrounds: Playground[]
  slots: TrainingSlot[]
  onRefresh: () => Promise<void>
  onError: (text: string) => void
  onSuccess: (text: string) => void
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
    onSuccess(`Cancelled ${booking.member_name}'s booking.`)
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
    const newSlot = slots.find((slot) => slot.slot_id === newSlotId)
    onSuccess(`Moved ${booking.member_name} to ${newSlot ? slotLabel(newSlot) : 'the new session'}.`)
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
    onSuccess(`${account.display_name} was removed from the club.`)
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
    onSuccess(makeAdmin
      ? `${account.display_name} is now a club admin. They will see the admin tools after signing in again.`
      : `${account.display_name} is now a club member.`)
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
    onSuccess('Existing session linked to the selected club and playground.')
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
    onSuccess('Football club added.')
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
    onSuccess('Playground added.')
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
    onSuccess('Training session added to the club calendar.')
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
    setMemberEmail('')
    onSuccess('Invitation sent and the member was added to the club.')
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
          <label>Email address<input required type="email" autoComplete="email" value={memberEmail} onChange={(event) => setMemberEmail(event.target.value)} placeholder="member@example.com" /></label>
          <label>Football club<select required value={memberClubId} onChange={(event) => setMemberClubId(event.target.value)}><option value="">Choose a club</option>{clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select></label>
          <button type="submit" className="button-dark" disabled={busy || clubs.length === 0}><Plus size={16} /> Send invitation</button>
          {clubs.length === 0 && <p className="admin-hint">Add a football club before inviting members.</p>}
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

function Support({
  memberId,
  email,
  displayName,
  feedback,
  onAdded,
  onError,
  onSuccess,
}: {
  memberId: string
  email: string
  displayName: string
  feedback: MemberFeedback[]
  onAdded: (item: MemberFeedback) => void
  onError: (text: string) => void
  onSuccess: (text: string) => void
}) {
  const [issue, setIssue] = useState('')
  const [testimonial, setTestimonial] = useState('')
  const [testimonialName, setTestimonialName] = useState(displayName)
  const [rating, setRating] = useState('5')
  const [busy, setBusy] = useState(false)

  async function submitFeedback(event: FormEvent<HTMLFormElement>, type: MemberFeedback['type']) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    const message = type === 'issue' ? issue.trim() : testimonial.trim()
    const { data, error } = await supabase
      .from('member_feedback')
      .insert({
        member_id: memberId,
        type,
        message,
        contact_email: type === 'issue' ? email : null,
        display_name: type === 'testimonial' ? testimonialName.trim() : null,
        rating: type === 'testimonial' ? Number(rating) : null,
      })
      .select('id, member_id, type, message, contact_email, display_name, rating, status, created_at')
      .single()
    if (error) {
      onError(error.message)
      setBusy(false)
      return
    }
    onAdded(data)
    if (type === 'issue') setIssue('')
    else setTestimonial('')
    onSuccess(type === 'issue' ? 'Your issue report has been sent to the club admin.' : 'Thanks for your testimonial. It will be shown after admin approval.')
    setBusy(false)
  }

  return (
    <>
      <section className="welcome-row page-title-row">
        <div>
          <h1>Contact admin</h1>
          <p className="welcome-subtitle">Tell the club about a problem or share your experience.</p>
        </div>
      </section>
      <section className="support-grid">
        <form className="admin-form" onSubmit={(event) => void submitFeedback(event, 'issue')}>
          <span className="admin-form-icon"><MessageCircle size={18} /></span>
          <h2>Report a problem</h2>
          <p className="support-description">Describe what went wrong. The admin can follow up at {email || 'your account email'}.</p>
          <label>What happened?<textarea required minLength={5} maxLength={2000} rows={5} value={issue} onChange={(event) => setIssue(event.target.value)} placeholder="Tell us what you were trying to do and what happened." /></label>
          <button type="submit" className="button-dark" disabled={busy}><Send size={16} /> Send to admin</button>
        </form>
        <form className="admin-form" onSubmit={(event) => void submitFeedback(event, 'testimonial')}>
          <span className="admin-form-icon"><Star size={18} /></span>
          <h2>Share a testimonial</h2>
          <p className="support-description">Your testimonial is reviewed before it appears on the sign-in page.</p>
          <label>Your name<input required maxLength={80} value={testimonialName} onChange={(event) => setTestimonialName(event.target.value)} /></label>
          <label>Rating<select value={rating} onChange={(event) => setRating(event.target.value)}>{[5, 4, 3, 2, 1].map((stars) => <option key={stars} value={stars}>{stars} {stars === 1 ? 'star' : 'stars'}</option>)}</select></label>
          <label>Your testimonial<textarea required minLength={5} maxLength={2000} rows={4} value={testimonial} onChange={(event) => setTestimonial(event.target.value)} placeholder="What has your experience with the club been like?" /></label>
          <button type="submit" className="button-dark" disabled={busy}><Send size={16} /> Submit testimonial</button>
        </form>
      </section>
      <section className="section-block support-history">
        <div className="section-heading">
          <div><h2>Recent submissions</h2></div>
        </div>
        {feedback.length > 0 ? (
          <div className="admin-inbox-list">
            {feedback.map((item) => (
              <article className="admin-message" key={item.id}>
                <div className="admin-message-heading">
                  <span className={`feedback-type feedback-type-${item.type}`}>{item.type === 'issue' ? 'Issue report' : 'Testimonial'}</span>
                  <span className="feedback-status">{item.status}</span>
                  <time>{formatDate(item.created_at.slice(0, 10))}</time>
                </div>
                <p>{item.message}</p>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState title="No messages submitted" detail="Your issue reports and testimonials will appear here." />
        )}
      </section>
    </>
  )
}

function Bookings({
  bookings,
  clubs,
  slots,
  loading,
  busyBooking,
  onCancel,
  onChange,
  onFindTraining,
}: {
  bookings: Booking[]
  clubs: Club[]
  slots: TrainingSlot[]
  loading: boolean
  busyBooking: string | null
  onCancel: (bookingId: string) => Promise<boolean>
  onChange: (bookingId: string, newSlotId: string) => Promise<boolean>
  onFindTraining: () => void
}) {
  const bookedIds = new Set(bookings.map((booking) => booking.slot_id))
  const openSlots = slots.filter((slot) => !bookedIds.has(slot.slot_id))
  return (
    <>
      <section className="welcome-row page-title-row">
        <div>
          <h1>My bookings</h1>
          <p className="welcome-subtitle">All your upcoming sessions, in one place.</p>
        </div>
        <span className="confirmed-pill"><Check size={14} /> {bookings.length} upcoming</span>
      </section>
      <section className="section-block bookings-page-list">
        <div className="section-heading">
          <div><h2>Confirmed sessions</h2></div>
          <button type="button" className="text-link" onClick={onFindTraining}>Find training</button>
        </div>
        {loading ? <LoadingLine /> : bookings.length > 0 ? (
          <div className="booking-cards">
            {bookings.map((booking) => (
              <article className="booking-card" key={booking.id}>
                <div className="booking-card-details">
                  <div className="card-date-row">
                    <span className="card-date">{formatDate(booking.slot.training_date)}</span>
                    <span className="confirmed-pill"><Check size={13} /> Confirmed</span>
                  </div>
                  <h3>{clubs.find((club) => club.id === booking.slot.club_id)?.name ?? 'Training'}</h3>
                  <p><Clock3 size={15} /> {formatTime(booking.slot.starts_at)} · {booking.slot.duration_minutes} min</p>
                  <p><MapPin size={15} /> {booking.slot.location}</p>
                </div>
                <BookingActions
                  options={openSlots}
                  busy={busyBooking === booking.id}
                  onCancel={() => onCancel(booking.id)}
                  onChange={(slotId) => onChange(booking.id, slotId)}
                />
              </article>
            ))}
          </div>
        ) : (
          <div className="no-bookings">
            <span className="no-bookings-icon"><CalendarDays size={25} /></span>
            <h3>Nothing booked yet</h3>
            <p>Take a look at the upcoming sessions and save your place.</p>
            <button type="button" className="button-dark" onClick={onFindTraining}>Browse training</button>
          </div>
        )}
      </section>
    </>
  )
}

function BookingActions({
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
  const [changing, setChanging] = useState(false)
  const [target, setTarget] = useState('')

  if (changing) {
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
          onClick={() => void onChange(target).then((done) => { if (done) setChanging(false) })}
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="member-action" disabled={busy} onClick={() => setChanging(false)}>Keep current</button>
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
        onClick={() => { setTarget(''); setChanging(true) }}
      >
        Change session
      </button>
      <button
        type="button"
        className="member-action member-action-danger"
        disabled={busy}
        onClick={() => { if (window.confirm(confirmText)) void onCancel() }}
      >
        {busy ? 'Working…' : 'Cancel booking'}
      </button>
    </div>
  )
}

function SessionCard({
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
        <span className="card-date">{formatDate(slot.training_date)}</span>
        <h3>{slot.club_name ?? 'Training'}</h3>
        <div className="session-meta">
          <span><Clock3 size={14} /> {formatTime(slot.starts_at)} · {slot.duration_minutes} min</span>
          <span><MapPin size={14} /> {slot.playground_name ?? slot.location}</span>
        </div>
      </div>
      <div className="session-capacity">
        {count !== null && <><strong>{count}</strong><span>spots left</span></>}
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

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon"><CalendarDays size={22} /></span>
      <div><strong>{title}</strong><p>{detail}</p></div>
    </div>
  )
}

function LoadingLine() {
  return <div className="loading-line"><span className="loader loader-small" /> Loading your club schedule…</div>
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="google-mark">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94a11.05 11.05 0 0 1-4.8 7.24l7.73 6C44.38 38.12 46.98 31.91 46.98 24.55Z" />
      <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19Z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.14 1.44-4.89 2.3-8.17 2.3-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
    </svg>
  )
}

export default App
