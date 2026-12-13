import { useQuery } from '@tanstack/react-query'
import { Link } from 'expo-router'
import { useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { api, useApp } from '../src/state.tsx'

interface OrderRow {
  id: string
  number: string
  status: string
  openedAt: string
  plate: string | null
  make: string
  model: string
  proofMissing: boolean
}

export default function HomeScreen() {
  const { t } = useApp()
  const [search, setSearch] = useState('')

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['orders'],
    queryFn: () => api.request<{ orders: OrderRow[] }>('/api/orders?status=in_progress'),
  })

  const { data: all } = useQuery({
    queryKey: ['orders-all', search],
    queryFn: () =>
      api.request<{
        vehicles: { id: string; plate: string | null; make: string; model: string }[]
      }>(`/api/vehicles${search ? `?q=${encodeURIComponent(search)}` : ''}`),
    enabled: search.length > 1,
  })

  return (
    <View style={styles.screen}>
      <TextInput
        style={styles.search}
        placeholder={t('vehicles.searchPlaceholder')}
        value={search}
        onChangeText={setSearch}
      />
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={
            search.length > 1
              ? (all?.vehicles ?? []).map((v) => ({
                  id: v.id,
                  number: v.plate ?? `${v.make} ${v.model}`,
                  status: '',
                  openedAt: '',
                  plate: v.plate,
                  make: v.make,
                  model: v.model,
                  proofMissing: false,
                }))
              : (data?.orders ?? [])
          }
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
          }
          renderItem={({ item }) => (
            <Link
              href={(search.length > 1 ? `/vehicle/${item.id}` : `/order/${item.id}`) as never}
              asChild
            >
              <TouchableOpacity style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{item.plate ?? `${item.make} ${item.model}`}</Text>
                  <Text style={styles.rowSub}>
                    {item.number} · {item.status.replace('_', ' ')}
                  </Text>
                </View>
                {item.proofMissing ? (
                  <View style={styles.flag}>
                    <Text style={styles.flagText}>{t('orders.proofMissing')}</Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            </Link>
          )}
          ListEmptyComponent={<Text style={styles.empty}>{t('orders.empty')}</Text>}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 12, gap: 8 },
  search: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    padding: 10,
    backgroundColor: '#fff',
  },
  row: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowSub: { fontSize: 12, color: '#64748b', marginTop: 2 },
  flag: { backgroundColor: '#fee2e2', borderRadius: 6, padding: 4 },
  flagText: { color: '#b91c1c', fontSize: 11, fontWeight: '600' },
  empty: { textAlign: 'center', color: '#64748b', marginTop: 32 },
})
