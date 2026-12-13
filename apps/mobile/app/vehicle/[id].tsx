import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { api, useApp } from '../../src/state.tsx'

interface VehicleDetail {
  vehicle: {
    make: string
    model: string
    year: number
    plate: string | null
    currentMileage: number
  }
  plans: {
    id: string
    name: string
    health: string
    schedule: {
      id: string
      title: string
      status: string
      dueDate: string | null
      dueMileage: number | null
    }[]
  }[]
}

const STATUS_COLORS: Record<string, string> = {
  completed: '#059669',
  on_track: '#059669',
  due_soon: '#d97706',
  overdue: '#dc2626',
  at_risk: '#dc2626',
  upcoming: '#64748b',
  expired: '#71717a',
}

export default function VehicleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { t } = useApp()
  const { data, isLoading } = useQuery({
    queryKey: ['vehicle', id],
    queryFn: () => api.request<VehicleDetail>(`/api/vehicles/${id}`),
  })

  if (isLoading || !data) return <ActivityIndicator style={{ marginTop: 32 }} />
  const { vehicle, plans } = data
  const activePlans = plans.filter((p) => p.health)

  return (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.title}>
          {vehicle.make} {vehicle.model} ({vehicle.year})
        </Text>
        <Text style={styles.sub}>
          {vehicle.plate ?? '—'} · {vehicle.currentMileage} km
        </Text>
      </View>
      {activePlans.length === 0 ? (
        <Text style={styles.empty}>{t('vehicleDetail.noPlan')}</Text>
      ) : (
        activePlans.map((plan) => (
          <View key={plan.id} style={styles.card}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Text style={styles.planName}>{plan.name}</Text>
              <View
                style={{
                  backgroundColor: `${STATUS_COLORS[plan.health] ?? '#64748b'}22`,
                  borderRadius: 6,
                  padding: 4,
                }}
              >
                <Text
                  style={{
                    color: STATUS_COLORS[plan.health] ?? '#64748b',
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {plan.health.replace('_', ' ')}
                </Text>
              </View>
            </View>
            {plan.schedule.map((slot) => (
              <View key={slot.id} style={styles.slotRow}>
                <Text style={{ flex: 1, fontSize: 14 }}>{slot.title}</Text>
                <Text
                  style={{
                    color: STATUS_COLORS[slot.status] ?? '#64748b',
                    fontWeight: '600',
                    fontSize: 12,
                  }}
                >
                  {slot.status.replace('_', ' ')}
                </Text>
              </View>
            ))}
          </View>
        ))
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 10, padding: 12, gap: 4 },
  title: { fontSize: 17, fontWeight: '700' },
  sub: { fontSize: 13, color: '#64748b' },
  planName: { fontSize: 15, fontWeight: '600' },
  slotRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 0.5,
    borderColor: '#e2e8f0',
  },
  empty: { textAlign: 'center', color: '#64748b', marginTop: 24 },
})
