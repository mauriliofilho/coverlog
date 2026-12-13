import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Redirect, Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { AppProvider, useApp } from '../src/state.tsx'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

function Shell() {
  const { me } = useApp()
  if (!me) return <Redirect href="/login" />
  return (
    <Stack
      screenOptions={{ headerStyle: { backgroundColor: '#1e5c8f' }, headerTintColor: '#fff' }}
    />
  )
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppProvider>
        <StatusBar style="light" />
        <Shell />
      </AppProvider>
    </QueryClientProvider>
  )
}
