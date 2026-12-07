import 'dotenv/config'
import { getPayload } from 'payload'

import config from '@/payload.config'
import { assertCanRunSeed, hasForceFlag } from '@/seed/guard'
import { seedSampleData } from '@/seed/seed'

async function main(): Promise<void> {
  const force = hasForceFlag(process.argv.slice(2))
  assertCanRunSeed({ nodeEnv: process.env.NODE_ENV, force })

  const payload = await getPayload({ config })
  try {
    const result = await seedSampleData(payload)
    const summary = Object.entries(result)
      .map(([key, stats]) => `${key}: +${stats.created} created, ${stats.reused} reused`)
      .join(' | ')
    console.log(`[seed] Completed sample seed — ${summary}`)
  } finally {
    await Promise.race([
      payload.destroy(),
      new Promise<void>((resolve) => setTimeout(resolve, 5_000).unref()),
    ])
  }
  process.exit(0)
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`[seed] Failed: ${message}`)
  process.exit(1)
})
