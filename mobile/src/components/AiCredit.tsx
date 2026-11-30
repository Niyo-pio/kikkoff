import { useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { Sparkles } from 'lucide-react-native'
import { colors } from '../theme'

export function AiCredit({ align = 'center' }: { align?: 'start' | 'center' }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Built with AI. Read about this app."
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.badge, align === 'start' ? styles.start : styles.center, pressed && styles.pressed]}
      >
        <Sparkles color={colors.muted} size={11} />
        <Text style={styles.text}>Built with AI</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.scrim}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close about note"
          />
          <View style={styles.note}>
            <Text style={styles.eyebrow}>ABOUT THIS APP</Text>
            <Text style={styles.title}>Built with AI</Text>
            <Text style={styles.copy}>Kickoffs was designed and built with AI assistance, then run by the club. Sessions, bookings, and member details live in the club’s own Supabase project.</Text>
            <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    backgroundColor: '#f4f3e8',
  },
  center: { alignSelf: 'center' },
  start: { alignSelf: 'flex-start', marginTop: 8 },
  pressed: { opacity: .75 },
  text: { color: colors.muted, fontSize: 11 },
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(23, 37, 28, 0.45)',
  },
  note: {
    width: '100%',
    maxWidth: 340,
    gap: 7,
    padding: 22,
    borderRadius: 14,
    backgroundColor: colors.paper,
  },
  eyebrow: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: .4 },
  title: { color: colors.ink, fontFamily: 'Georgia', fontSize: 24, lineHeight: 31 },
  copy: { marginTop: 2, color: colors.muted, fontSize: 13, lineHeight: 20 },
  close: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.green,
  },
  closeText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
})
