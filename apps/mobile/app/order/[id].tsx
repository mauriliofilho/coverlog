import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import { useLocalSearchParams } from 'expo-router'
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { api, useApp } from '../../src/state.tsx'

interface OrderDetail {
  order: {
    id: string
    number: string
    status: string
    odometer: number | null
    items: { id: string; name: string; category: string; done: boolean }[]
    documents: { id: string; fileName: string }[]
    proofMissing: boolean
    vehicleId?: string
  }
}

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { t } = useApp()
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['order', id],
    queryFn: () => api.request<OrderDetail>(`/api/orders/${id}`),
  })

  const toggleItem = useMutation({
    mutationFn: (input: { itemId: string; done: boolean }) =>
      api.request(`/api/orders/${id}/items/${input.itemId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ done: input.done }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['order', id] }),
  })

  const complete = useMutation({
    mutationFn: () =>
      api.request(`/api/orders/${id}/complete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          completedAt: new Date().toISOString().slice(0, 10),
          odometer: null,
        }),
      }),
    onSuccess: () => {
      Alert.alert(t('common.success'))
      queryClient.invalidateQueries({ queryKey: ['order', id] })
    },
  })

  const upload = useMutation({
    mutationFn: async (input: {
      file: { uri: string; name: string; type: string }
      withAi: boolean
    }) => {
      const { file, withAi } = input
      // vehicleId comes from the order detail
      const detail = await api.request<OrderDetail>(`/api/orders/${id}`)
      const vehicleId = (detail.order as unknown as { vehicleId?: string }).vehicleId
      if (!vehicleId) throw new Error('no vehicle')
      return api.upload({
        vehicleId,
        type: 'invoice',
        orderId: String(id),
        file,
        readWithAi: withAi,
      })
    },
    onSuccess: () => {
      Alert.alert(t('documents.uploaded'))
      queryClient.invalidateQueries({ queryKey: ['order', id] })
    },
    onError: (e) => Alert.alert(t('common.error'), String(e)),
  })

  if (isLoading || !data) return <ActivityIndicator style={{ marginTop: 32 }} />
  const { order } = data

  async function pickAndUpload(useCamera: boolean, withAi: boolean) {
    let file: { uri: string; name: string; type: string } | null = null
    if (useCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync()
      if (!perm.granted) return
      const result = await ImagePicker.launchCameraAsync({ quality: 0.8 })
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0]
        file = {
          uri: asset.uri,
          name: asset.fileName ?? 'photo.jpg',
          type: asset.mimeType ?? 'image/jpeg',
        }
      }
    } else {
      const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'] })
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0]
        file = {
          uri: asset.uri,
          name: asset.name ?? 'document',
          type: asset.mimeType ?? 'application/octet-stream',
        }
      }
    }
    if (file) upload.mutate({ file, withAi })
  }

  return (
    <View style={{ flex: 1, padding: 12, gap: 10 }}>
      <View style={styles.card}>
        <Text style={styles.title}>
          {order.number} — {order.status.replace('_', ' ')}
        </Text>
        {order.proofMissing ? (
          <Text style={styles.warn}>{t('orders.proofMissingHint')}</Text>
        ) : null}
      </View>
      <Text style={styles.section}>{t('orders.items')}</Text>
      {order.items.map((item) => (
        <View key={item.id} style={styles.itemRow}>
          <Switch
            value={item.done}
            onValueChange={(done) => toggleItem.mutate({ itemId: item.id, done })}
            disabled={order.status === 'completed'}
          />
          <Text style={styles.itemName}>{item.name}</Text>
        </View>
      ))}
      <Text style={styles.section}>{t('orders.attachDocument')}</Text>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <TouchableOpacity style={styles.button} onPress={() => pickAndUpload(true, true)}>
          <Text style={styles.buttonText}>📷 + IA</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => pickAndUpload(false, true)}>
          <Text style={styles.buttonText}>📄 + IA</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => pickAndUpload(false, false)}>
          <Text style={styles.buttonText}>{t('documents.upload')}</Text>
        </TouchableOpacity>
      </View>
      {order.status !== 'completed' && (
        <TouchableOpacity
          style={[styles.button, { backgroundColor: '#059669' }]}
          onPress={() => complete.mutate()}
        >
          <Text style={styles.buttonText}>{t('orders.complete')}</Text>
        </TouchableOpacity>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 10, padding: 12 },
  title: { fontSize: 16, fontWeight: '700' },
  warn: { color: '#b91c1c', fontSize: 12, marginTop: 4 },
  section: { fontWeight: '700', fontSize: 14, color: '#334155', marginTop: 4 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 8,
    marginBottom: 6,
  },
  itemName: { fontSize: 14 },
  button: {
    backgroundColor: '#1e5c8f',
    borderRadius: 8,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 13 },
})
