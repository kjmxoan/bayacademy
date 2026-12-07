import { createHealthHandler } from '@/lib/health'
import { checkPostgresHealth } from '@/lib/health-db'

export const dynamic = 'force-dynamic'

export const GET = createHealthHandler({
  checkDb: checkPostgresHealth,
})
