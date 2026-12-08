import 'dotenv/config'
import { getPayload } from 'payload'

import config from '@/payload.config'

async function main(): Promise<void> {
  const action = process.argv[2]
  const payload = await getPayload({ config })

  try {
    if (action === 'create') {
      const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const email = `e2e-editor-${unique}@bayacademy.test`
      const password = `E2eEditor!${unique}99`
      const created = await payload.create({
        collection: 'users',
        data: {
          email,
          password,
          name: 'E2E Editor',
          roles: ['editor'],
          active: true,
        },
        overrideAccess: true,
      })
      process.stdout.write(
        `\nE2E_EDITOR_JSON:${JSON.stringify({ id: created.id, email, password })}\n`,
      )
    } else if (action === 'delete') {
      const rawId = process.argv[3]
      if (rawId) {
        const id = Number.isNaN(Number(rawId)) ? rawId : Number(rawId)
        await payload
          .delete({
            collection: 'users',
            id,
            overrideAccess: true,
          })
          .catch(() => {})
      }
    } else if (action === 'delete-course') {
      const rawId = process.argv[3]
      if (rawId) {
        const id = Number.isNaN(Number(rawId)) ? rawId : Number(rawId)
        await payload
          .delete({
            collection: 'courses',
            id,
            overrideAccess: true,
          })
          .catch(() => {})
      }
    } else {
      throw new Error(`Unknown action: ${String(action)}`)
    }
  } finally {
    await Promise.race([
      payload.destroy(),
      new Promise<void>((resolve) => setTimeout(resolve, 3_000).unref()),
    ])
  }

  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
