import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Redirect } from 'expo-router'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from 'react-native'
import { Building2, CalendarDays, MapPin, Plus, UsersRound } from 'lucide-react-native'
import type { MemberFeedback } from '../../../../src/lib/types'
import { EmptyState } from '../../components/EmptyState'
import { NoticeBanner } from '../../components/NoticeBanner'
import { Screen } from '../../components/Screen'
import { formatDate, formatTime, todayKey } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../providers/AuthProvider'
import { colors } from '../../theme'
import type { Notice } from '../../providers/MemberProvider'

type Club = { id: string; name: string }
type Playground = { id: string; name: string; address: string }
type UnassignedSlot = { id: string; session_name: string; training_date: string; starts_at: string }
type ClubAccount = { id: string; email: string; display_name: string; role: string; created_at: string; last_sign_in_at: string | null }

const datePattern = /^\d{4}-\d{2}-\d{2}$/
const timePattern = /^\d{2}:\d{2}$/
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type AdminData = {
  clubs: Club[]
  playgrounds: Playground[]
  unassignedSlots: UnassignedSlot[]
  feedback: MemberFeedback[]
  accounts: ClubAccount[]
}

async function fetchAdminData(today: string): Promise<AdminData> {
  if (!supabase) throw new Error('Supabase is not configured.')

  const [clubsResult, playgroundsResult, slotsResult, feedbackResult, accountsResult] = await Promise.all([
    supabase.from('clubs').select('id, name').order('name'),
    supabase.from('playgrounds').select('id, name, address').order('name'),
    supabase
      .from('training_slots')
      .select('id, session_name, training_date, starts_at')
      .is('club_id', null)
      .gte('training_date', today)
      .order('training_date')
      .order('starts_at'),
    supabase
      .from('member_feedback')
      .select('id, member_id, type, message, contact_email, display_name, rating, status, created_at')
      .order('created_at', { ascending: false }),
    supabase.rpc('list_club_accounts'),
  ])

  const failure = clubsResult.error ?? playgroundsResult.error ?? slotsResult.error ?? feedbackResult.error ?? accountsResult.error
  if (failure) throw new Error(failure.message)

  return {
    clubs: clubsResult.data ?? [],
    playgrounds: playgroundsResult.data ?? [],
    unassignedSlots: slotsResult.data ?? [],
    feedback: (feedbackResult.data ?? []) as MemberFeedback[],
    accounts: accountsResult.data ?? [],
  }
}

export default function AdminScreen() {
  const { user, loading: authLoading } = useAuth()
  const isAdmin = user?.app_metadata?.role === 'admin'

  const [clubs, setClubs] = useState<Club[]>([])
  const [playgrounds, setPlaygrounds] = useState<Playground[]>([])
  const [unassignedSlots, setUnassignedSlots] = useState<UnassignedSlot[]>([])
  const [feedback, setFeedback] = useState<MemberFeedback[]>([])
  const [accounts, setAccounts] = useState<ClubAccount[]>([])
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice>(null)
  const [today] = useState(() => todayKey())

  const [clubName, setClubName] = useState('')
  const [playgroundName, setPlaygroundName] = useState('')
  const [playgroundAddress, setPlaygroundAddress] = useState('')
  const [sessionName, setSessionName] = useState('')
  const [sessionDate, setSessionDate] = useState(today)
  const [sessionTime, setSessionTime] = useState('17:30')
  const [sessionDuration, setSessionDuration] = useState('90')
  const [sessionCapacity, setSessionCapacity] = useState('20')
  const [sessionClubId, setSessionClubId] = useState('')
  const [sessionPlaygroundId, setSessionPlaygroundId] = useState('')
  const [unassignedSlotId, setUnassignedSlotId] = useState('')
  const [unassignedClubId, setUnassignedClubId] = useState('')
  const [unassignedPlaygroundId, setUnassignedPlaygroundId] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberClubId, setMemberClubId] = useState('')

  const applyAdminData = useCallback((data: AdminData) => {
    setClubs(data.clubs)
    setPlaygrounds(data.playgrounds)
    setUnassignedSlots(data.unassignedSlots)
    setFeedback(data.feedback)
    setAccounts(data.accounts)
  }, [])

  const refreshAdminData = useCallback(async () => {
    try {
      applyAdminData(await fetchAdminData(today))
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : 'Could not refresh the club settings.',
        kind: 'error',
      })
    }
  }, [applyAdminData, today])

  useEffect(() => {
    if (!isAdmin) return

    let active = true
    void fetchAdminData(today).then(
      (data) => {
        if (!active) return
        setClubs(data.clubs)
        setPlaygrounds(data.playgrounds)
        setUnassignedSlots(data.unassignedSlots)
        setFeedback(data.feedback)
        setAccounts(data.accounts)
        setLoaded(true)
        setLoading(false)
      },
      (error: unknown) => {
        if (!active) return
        setNotice({
          text: error instanceof Error ? error.message : 'Could not load the club settings.',
          kind: 'error',
        })
        setLoaded(true)
        setLoading(false)
      },
    )
    return () => {
      active = false
    }
  }, [isAdmin, today])

  async function runAction(action: () => Promise<string | null>) {
    setBusy(true)
    setNotice(null)
    try {
      const failure = await action()
      if (failure) {
        setNotice({ text: failure, kind: 'error' })
        return
      }
      await refreshAdminData()
    } finally {
      setBusy(false)
    }
  }

  function createClub() {
    const client = supabase
    if (!client) return
    const name = clubName.trim()
    if (!name) {
      setNotice({ text: 'Give the football club a name.', kind: 'error' })
      return
    }
    void runAction(async () => {
      const { error } = await client.from('clubs').insert({ name })
      if (error) return error.message
      setClubName('')
      setNotice({ text: 'Football club added.', kind: 'success' })
      return null
    })
  }

  function createPlayground() {
    const client = supabase
    if (!client) return
    const name = playgroundName.trim()
    if (!name) {
      setNotice({ text: 'Give the playground a name.', kind: 'error' })
      return
    }
    void runAction(async () => {
      const { error } = await client.from('playgrounds').insert({
        name,
        address: playgroundAddress.trim(),
      })
      if (error) return error.message
      setPlaygroundName('')
      setPlaygroundAddress('')
      setNotice({ text: 'Playground added.', kind: 'success' })
      return null
    })
  }

  function createSession() {
    const client = supabase
    if (!client) return
    const playground = playgrounds.find((item) => item.id === sessionPlaygroundId)
    if (!sessionName.trim()) {
      setNotice({ text: 'Give the session a name.', kind: 'error' })
      return
    }
    if (!datePattern.test(sessionDate) || sessionDate < today) {
      setNotice({ text: `Enter the date as YYYY-MM-DD, from ${today} onwards.`, kind: 'error' })
      return
    }
    if (!timePattern.test(sessionTime)) {
      setNotice({ text: 'Enter the start time as HH:MM, for example 17:30.', kind: 'error' })
      return
    }
    const duration = Number(sessionDuration)
    const capacity = Number(sessionCapacity)
    if (!Number.isInteger(duration) || duration < 1 || !Number.isInteger(capacity) || capacity < 1) {
      setNotice({ text: 'Duration and capacity need to be whole numbers above zero.', kind: 'error' })
      return
    }
    if (!sessionClubId) {
      setNotice({ text: 'Choose a football club for this session.', kind: 'error' })
      return
    }
    if (!playground) {
      setNotice({ text: 'Choose a playground for this session.', kind: 'error' })
      return
    }
    void runAction(async () => {
      const { error } = await client.from('training_slots').insert({
        session_name: sessionName.trim(),
        training_date: sessionDate,
        starts_at: sessionTime,
        duration_minutes: duration,
        capacity,
        location: playground.name,
        club_id: sessionClubId,
        playground_id: playground.id,
      })
      if (error) return error.message
      setSessionName('')
      setSessionDate(today)
      setNotice({ text: 'Training session added to the club calendar.', kind: 'success' })
      return null
    })
  }

  function linkExistingSession() {
    const client = supabase
    if (!client) return
    const playground = playgrounds.find((item) => item.id === unassignedPlaygroundId)
    if (!unassignedSlotId) {
      setNotice({ text: 'Choose an unassigned session.', kind: 'error' })
      return
    }
    if (!unassignedClubId) {
      setNotice({ text: 'Choose the football club for this session.', kind: 'error' })
      return
    }
    if (!playground) {
      setNotice({ text: 'Choose a playground for this session.', kind: 'error' })
      return
    }
    void runAction(async () => {
      const { error } = await client
        .from('training_slots')
        .update({ club_id: unassignedClubId, playground_id: playground.id, location: playground.name })
        .eq('id', unassignedSlotId)
        .is('club_id', null)
      if (error) return error.message
      setUnassignedSlotId('')
      setNotice({ text: 'Existing session linked to the club and playground.', kind: 'success' })
      return null
    })
  }

  function inviteMember() {
    const client = supabase
    if (!client) return
    const email = memberEmail.trim()
    if (!emailPattern.test(email)) {
      setNotice({ text: 'Enter a valid email address.', kind: 'error' })
      return
    }
    if (!memberClubId) {
      setNotice({ text: 'Choose the club this member is joining.', kind: 'error' })
      return
    }
    void runAction(async () => {
      const { error } = await client.functions.invoke('invite-team-member', {
        body: { email, clubId: memberClubId },
      })
      if (error) {
        let errorCode = ''
        if (error.context instanceof Response) {
          const body: { error?: string } = await error.context.json().catch(() => ({}))
          errorCode = body.error ?? ''
        }
        const messages: Record<string, string> = {
          admin_required: 'Only a club admin can invite team members.',
          invalid_email: 'Enter a valid email address.',
          invalid_club: 'Choose a valid football club.',
          invitation_service_unavailable: 'Member invitations are temporarily unavailable.',
          membership_creation_failed: 'The invitation was sent, but the club membership could not be saved. Check the club member list before retrying.',
        }
        return messages[errorCode] ?? error.message
      }
      setMemberEmail('')
      setNotice({ text: 'Invitation sent and the member was added to the club.', kind: 'success' })
      return null
    })
  }

  async function setMemberAdmin(account: ClubAccount, makeAdmin: boolean) {
    const client = supabase
    if (!client) return
    setBusyAccountId(account.id)
    setNotice(null)

    const { data, error } = await client.rpc('set_club_member_admin', {
      target_id: account.id,
      make_admin: makeAdmin,
    })
    if (error) {
      setNotice({
        text: error.message.includes('cannot_change_own_role')
          ? 'You cannot change your own admin access. Ask another admin to do it.'
          : error.message,
        kind: 'error',
      })
      setBusyAccountId(null)
      return
    }
    if (!data) {
      setNotice({ text: 'That account is no longer available. Refresh and try again.', kind: 'error' })
      setBusyAccountId(null)
      return
    }

    setAccounts((current) => current.map((item) => (
      item.id === account.id ? { ...item, role: makeAdmin ? 'admin' : 'member' } : item
    )))
    setNotice({
      text: makeAdmin
        ? `${account.display_name} is now a club admin. They will see the admin tools after signing in again.`
        : `${account.display_name} is now a club member.`,
      kind: 'success',
    })
    setBusyAccountId(null)
  }

  async function updateFeedbackStatus(item: MemberFeedback, status: MemberFeedback['status']) {
    const client = supabase
    if (!client) return
    setBusyFeedbackId(item.id)
    const { error } = await client.from('member_feedback').update({ status }).eq('id', item.id)
    if (error) {
      setNotice({ text: error.message, kind: 'error' })
    } else {
      setFeedback((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status } : entry)))
      setNotice({
        text: status === 'resolved' ? 'Issue marked as resolved.' : status === 'published' ? 'Testimonial published on the sign-in page.' : 'Testimonial removed from the sign-in page.',
        kind: 'success',
      })
    }
    setBusyFeedbackId(null)
  }

  if (authLoading) {
    return (
      <Screen>
        <View style={styles.loadingScreen}><ActivityIndicator color={colors.green} /></View>
      </Screen>
    )
  }
  if (!isAdmin) return <Redirect href="/" />

  const canSchedule = clubs.length > 0 && playgrounds.length > 0

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.title}>Manage club<Text style={styles.period}>.</Text></Text>
          <Text style={styles.subtitle}>Set up clubs, playgrounds, sessions, and member invitations.</Text>
          <View style={styles.adminPill}><UsersRound size={16} color={colors.green} /><Text style={styles.adminPillText}>You are a club admin</Text></View>
        </View>

        <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

        {loading && !loaded ? (
          <View style={styles.loading}><ActivityIndicator color={colors.green} /><Text style={styles.loadingText}>Loading club settings…</Text></View>
        ) : (
          <>
            <AdminCard icon={<Building2 size={18} color={colors.green} />} title="Add a football club">
              <Field label="Club name" value={clubName} onChangeText={setClubName} placeholder="e.g. Riverside FC" autoCapitalize="words" />
              <PrimaryButton label="Add club" busy={busy} onPress={createClub} />
              {clubs.length > 0 && (
                <Text style={styles.existingList}>In the app: {clubs.map((club) => club.name).join(', ')}</Text>
              )}
            </AdminCard>

            <AdminCard icon={<MapPin size={18} color={colors.green} />} title="Add a playground">
              <Field label="Playground name" value={playgroundName} onChangeText={setPlaygroundName} placeholder="e.g. Amahoro Ground" autoCapitalize="words" />
              <Field label="Address" value={playgroundAddress} onChangeText={setPlaygroundAddress} placeholder="Area or street (optional)" />
              <PrimaryButton label="Add playground" busy={busy} onPress={createPlayground} />
              {playgrounds.length > 0 && (
                <Text style={styles.existingList}>In the app: {playgrounds.map((playground) => playground.name).join(', ')}</Text>
              )}
            </AdminCard>

            <AdminCard icon={<CalendarDays size={18} color={colors.green} />} title="Schedule a session">
              <Field label="Session name" value={sessionName} onChangeText={setSessionName} placeholder="First team training" autoCapitalize="sentences" />
              <View style={styles.fieldRow}>
                <Field label="Date" value={sessionDate} onChangeText={setSessionDate} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" flex />
                <Field label="Start time" value={sessionTime} onChangeText={setSessionTime} placeholder="HH:MM" keyboardType="numbers-and-punctuation" flex />
              </View>
              <View style={styles.fieldRow}>
                <Field label="Duration (min)" value={sessionDuration} onChangeText={setSessionDuration} placeholder="90" keyboardType="number-pad" flex />
                <Field label="Capacity" value={sessionCapacity} onChangeText={setSessionCapacity} placeholder="20" keyboardType="number-pad" flex />
              </View>
              <ChoiceList
                label="Football club"
                emptyLabel="Add a football club first."
                items={clubs.map((club) => ({ id: club.id, label: club.name }))}
                selectedId={sessionClubId}
                onSelect={setSessionClubId}
              />
              <ChoiceList
                label="Playground"
                emptyLabel="Add a playground first."
                items={playgrounds.map((playground) => ({ id: playground.id, label: playground.name }))}
                selectedId={sessionPlaygroundId}
                onSelect={setSessionPlaygroundId}
              />
              <PrimaryButton label="Add session" busy={busy} disabled={!canSchedule} onPress={createSession} />
              {!canSchedule && <Text style={styles.hint}>Add a club and a playground before scheduling sessions.</Text>}
            </AdminCard>

            <AdminCard icon={<CalendarDays size={18} color={colors.green} />} title="Link an existing session">
              <ChoiceList
                label="Unassigned session"
                emptyLabel="There are no upcoming unassigned sessions."
                items={unassignedSlots.map((slot) => ({
                  id: slot.id,
                  label: `${formatDate(slot.training_date)} · ${formatTime(slot.starts_at.slice(0, 5))} · ${slot.session_name}`,
                }))}
                selectedId={unassignedSlotId}
                onSelect={setUnassignedSlotId}
              />
              <ChoiceList
                label="Football club"
                emptyLabel="Add a football club first."
                items={clubs.map((club) => ({ id: club.id, label: club.name }))}
                selectedId={unassignedClubId}
                onSelect={setUnassignedClubId}
              />
              <ChoiceList
                label="Playground"
                emptyLabel="Add a playground first."
                items={playgrounds.map((playground) => ({ id: playground.id, label: playground.name }))}
                selectedId={unassignedPlaygroundId}
                onSelect={setUnassignedPlaygroundId}
              />
              <PrimaryButton
                label="Link session"
                busy={busy}
                disabled={!unassignedSlots.length || !canSchedule}
                onPress={linkExistingSession}
              />
              {!unassignedSlots.length && <Text style={styles.hint}>Sessions appear here once they exist in the calendar without a club.</Text>}
            </AdminCard>

            <AdminCard icon={<UsersRound size={18} color={colors.green} />} title="Invite a team member">
              <Field
                label="Email address"
                value={memberEmail}
                onChangeText={setMemberEmail}
                placeholder="member@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
              />
              <ChoiceList
                label="Football club"
                emptyLabel="Add a football club first."
                items={clubs.map((club) => ({ id: club.id, label: club.name }))}
                selectedId={memberClubId}
                onSelect={setMemberClubId}
              />
              <PrimaryButton label="Send invitation" busy={busy} disabled={!clubs.length} onPress={inviteMember} />
              {!clubs.length && <Text style={styles.hint}>Add a football club before inviting members.</Text>}
            </AdminCard>

            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionTitle}>Team members</Text>
              </View>
              <Text style={styles.count}>{accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}</Text>
            </View>

            {accounts.length === 0 ? (
              <EmptyState title="No accounts yet" detail="Members appear here after they sign in or are invited." />
            ) : (
              accounts.map((account) => {
                const isSelf = account.id === user?.id
                const isAccountAdmin = account.role === 'admin'
                const accountBusy = busyAccountId === account.id
                return (
                  <View style={styles.member} key={account.id}>
                    <View style={styles.memberTop}>
                      <Text style={styles.memberName}>{account.display_name}{isSelf ? ' (you)' : ''}</Text>
                      <Text style={[styles.roleTag, isAccountAdmin && styles.roleTagAdmin]}>{isAccountAdmin ? 'Admin' : 'Member'}</Text>
                    </View>
                    <Text style={styles.memberEmail}>{account.email}</Text>
                    <Text style={styles.memberMeta}>
                      Joined {formatDate(account.created_at.slice(0, 10))}
                      {account.last_sign_in_at ? ` · Last seen ${formatDate(account.last_sign_in_at.slice(0, 10))}` : ' · Has not signed in yet'}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ disabled: isSelf || accountBusy }}
                      disabled={isSelf || accountBusy}
                      onPress={() => void setMemberAdmin(account, !isAccountAdmin)}
                      style={[styles.actionButton, styles.memberAction, (isSelf || accountBusy) && styles.actionDisabled]}
                    >
                      <Text style={styles.actionLabel}>
                        {accountBusy ? 'Saving…' : isAccountAdmin ? 'Remove admin' : 'Make admin'}
                      </Text>
                    </Pressable>
                  </View>
                )
              })
            )}

            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionTitle}>Issues and testimonials</Text>
              </View>
              <Text style={styles.count}>{feedback.length} {feedback.length === 1 ? 'message' : 'messages'}</Text>
            </View>

            {feedback.length === 0 ? (
              <EmptyState title="No member messages yet" detail="Issue reports and submitted testimonials will appear here." />
            ) : (
              feedback.map((item) => (
                <View style={styles.message} key={item.id}>
                  <View style={styles.messageTop}>
                    <Text style={[styles.typeTag, item.type === 'issue' ? styles.typeIssue : styles.typeTestimonial]}>
                      {item.type === 'issue' ? 'ISSUE' : 'TESTIMONIAL'}
                    </Text>
                    <Text style={styles.status}>{item.status}</Text>
                    <Text style={styles.messageDate}>{formatDate(item.created_at.slice(0, 10))}</Text>
                  </View>
                  {item.type === 'testimonial' && item.rating !== null && (
                    <Text style={styles.stars}>{'★'.repeat(item.rating)}</Text>
                  )}
                  <Text style={styles.messageBody}>{item.message}</Text>
                  <View style={styles.messageFoot}>
                    <Text style={styles.messageAuthor} numberOfLines={2}>
                      {item.type === 'testimonial' ? item.display_name : item.contact_email ?? 'No reply email provided'}
                    </Text>
                    <View style={styles.messageActions}>
                      {item.type === 'issue' && item.status !== 'resolved' && (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busyFeedbackId === item.id}
                          onPress={() => void updateFeedbackStatus(item, 'resolved')}
                          style={styles.actionButton}
                        >
                          <Text style={styles.actionLabel}>Resolve</Text>
                        </Pressable>
                      )}
                      {item.type === 'testimonial' && item.status !== 'published' && (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busyFeedbackId === item.id}
                          onPress={() => void updateFeedbackStatus(item, 'published')}
                          style={styles.actionButton}
                        >
                          <Text style={styles.actionLabel}>Publish</Text>
                        </Pressable>
                      )}
                      {item.type === 'testimonial' && item.status === 'published' && (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busyFeedbackId === item.id}
                          onPress={() => void updateFeedbackStatus(item, 'rejected')}
                          style={styles.actionButton}
                        >
                          <Text style={styles.actionLabel}>Unpublish</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                </View>
              ))
            )}

            <Pressable accessibilityRole="button" onPress={() => void refreshAdminData()} style={styles.refreshButton}>
              <Text style={styles.refreshLabel}>Refresh club settings</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </Screen>
  )
}

function AdminCard({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeading}>
        <View style={styles.cardIcon}>{icon}</View>
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      {children}
    </View>
  )
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize,
  autoComplete,
  flex,
}: {
  label: string
  value: string
  onChangeText: (text: string) => void
  placeholder?: string
  keyboardType?: KeyboardTypeOptions
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'
  autoComplete?: 'email' | 'off'
  flex?: boolean
}) {
  return (
    <View style={[styles.field, flex && styles.fieldFlex]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#9aa198"
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize ?? 'sentences'}
        autoComplete={autoComplete}
        autoCorrect={false}
        style={styles.input}
      />
    </View>
  )
}

function ChoiceList({
  label,
  items,
  selectedId,
  onSelect,
  emptyLabel,
}: {
  label: string
  items: { id: string; label: string }[]
  selectedId: string
  onSelect: (id: string) => void
  emptyLabel: string
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {items.length === 0 ? (
        <Text style={styles.hint}>{emptyLabel}</Text>
      ) : (
        <View style={styles.choices}>
          {items.map((item) => {
            const active = item.id === selectedId
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => onSelect(item.id)}
                style={[styles.choice, active && styles.choiceActive]}
              >
                <Text style={[styles.choiceLabel, active && styles.choiceLabelActive]}>{item.label}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
    </View>
  )
}

function PrimaryButton({
  label,
  onPress,
  busy,
  disabled,
}: {
  label: string
  onPress: () => void
  busy: boolean
  disabled?: boolean
}) {
  const isDisabled = busy || disabled
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(isDisabled) }}
      disabled={isDisabled}
      onPress={onPress}
      style={[styles.primaryButton, isDisabled && styles.primaryButtonDisabled]}
    >
      {busy ? <ActivityIndicator color={colors.greenDark} size="small" /> : <Plus size={16} color={colors.greenDark} />}
      <Text style={styles.primaryLabel}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 19, paddingTop: 22, paddingBottom: 28, gap: 14 },
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { gap: 6, marginBottom: 3 },
  title: { color: colors.ink, fontFamily: 'Georgia', fontSize: 34, lineHeight: 41 },
  period: { color: colors.rust },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  adminPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 5, paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.paper },
  adminPillText: { color: colors.green, fontSize: 12, fontWeight: '600' },
  loading: { minHeight: 140, alignItems: 'center', justifyContent: 'center', gap: 8 },
  loadingText: { color: colors.muted, fontSize: 13 },
  card: { gap: 12, padding: 16, borderWidth: 1, borderColor: colors.line, borderRadius: 13, backgroundColor: colors.paper },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: colors.greenWash },
  cardTitle: { flex: 1, color: colors.ink, fontFamily: 'Georgia', fontSize: 18, fontWeight: '700' },
  field: { gap: 6 },
  fieldFlex: { flex: 1 },
  fieldRow: { flexDirection: 'row', gap: 10 },
  fieldLabel: { color: colors.muted, fontSize: 12, fontWeight: '600', letterSpacing: .2 },
  input: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: '#fffefa', color: colors.ink, fontSize: 15 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { paddingVertical: 9, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: '#fffefa' },
  choiceActive: { borderColor: colors.green, backgroundColor: colors.green },
  choiceLabel: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  choiceLabelActive: { color: colors.paper },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  existingList: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  primaryButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 14, borderRadius: 8, backgroundColor: colors.lime },
  primaryButtonDisabled: { opacity: .55 },
  primaryLabel: { color: colors.greenDark, fontSize: 13, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8, marginTop: 10 },
  sectionTitle: { marginTop: 4, color: colors.ink, fontFamily: 'Georgia', fontSize: 19, fontWeight: '700' },
  count: { color: colors.green, fontSize: 12, fontWeight: '700' },
  message: { gap: 9, padding: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.paper },
  messageTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  typeTag: { overflow: 'hidden', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 5, fontSize: 10, fontWeight: '700', letterSpacing: .4 },
  typeIssue: { backgroundColor: colors.errorWash, color: colors.error },
  typeTestimonial: { backgroundColor: colors.successWash, color: colors.success },
  status: { color: colors.muted, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
  messageDate: { flex: 1, color: colors.muted, fontSize: 11, textAlign: 'right' },
  stars: { color: '#c9a227', fontSize: 15, letterSpacing: 1 },
  messageBody: { color: colors.ink, fontSize: 14, lineHeight: 21 },
  messageFoot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  messageAuthor: { flex: 1, color: colors.muted, fontSize: 12, lineHeight: 17 },
  messageActions: { flexDirection: 'row', gap: 8 },
  actionButton: { paddingVertical: 7, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 7, backgroundColor: '#f6f4ec' },
  actionLabel: { color: colors.green, fontSize: 12, fontWeight: '700' },
  member: { gap: 5, padding: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.paper },
  memberTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memberName: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '700' },
  roleTag: { overflow: 'hidden', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.line, color: colors.muted, fontSize: 10, fontWeight: '700' },
  roleTagAdmin: { borderColor: '#cfdcbd', backgroundColor: '#f1f6e8', color: colors.success },
  memberEmail: { color: colors.muted, fontSize: 12 },
  memberMeta: { color: '#818a7e', fontSize: 11, lineHeight: 16 },
  memberAction: { alignSelf: 'flex-start', marginTop: 3 },
  actionDisabled: { opacity: .45 },
  refreshButton: { alignSelf: 'center', marginTop: 6, paddingVertical: 10, paddingHorizontal: 14 },
  refreshLabel: { color: colors.green, fontSize: 12, fontWeight: '700' },
})
