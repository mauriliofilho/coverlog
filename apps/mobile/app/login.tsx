import { Redirect } from 'expo-router'
import { useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useApp } from '../src/state.tsx'

export default function LoginScreen() {
  const { t, login, me } = useApp()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (me) return <Redirect href="/" />

  async function handleSubmit() {
    setBusy(true)
    setError(null)
    try {
      await login(email, password)
    } catch {
      setError(t('auth.invalid'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.wrap}
    >
      <View style={styles.card}>
        <Text style={styles.title}>CoverLog</Text>
        <Text style={styles.subtitle}>{t('auth.subtitle')}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Text style={styles.label}>{t('auth.email')}</Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
          placeholder="admin@primeauto.com"
        />
        <Text style={styles.label}>{t('auth.password')}</Text>
        <TextInput
          style={styles.input}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={busy}>
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>{t('auth.signIn')}</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', backgroundColor: '#f1f5f9', padding: 24 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 24, gap: 8 },
  title: { fontSize: 22, fontWeight: '700', color: '#1e5c8f' },
  subtitle: { fontSize: 13, color: '#64748b', marginBottom: 8 },
  error: { color: '#dc2626', fontSize: 13, marginBottom: 4 },
  label: { fontSize: 13, fontWeight: '600', color: '#475569' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 10, fontSize: 15 },
  button: {
    backgroundColor: '#1e5c8f',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonText: { color: '#fff', fontWeight: '600' },
})
