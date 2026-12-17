import { useQuery } from '@tanstack/react-query'
import { api, ApiError, type Me } from './api'
import { STATIC_SITE } from './static-site'

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api.get<Me>('/me')
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null
        throw err
      }
    },
    enabled: !STATIC_SITE,
    initialData: STATIC_SITE ? null : undefined,
    staleTime: Infinity,
  })
}
