const PHASE_PRODUCTION_BUILD = 'phase-production-build'

export interface PayloadRuntimeEnv {
  secret: string
  databaseUri: string
}

export function resolvePayloadRuntimeEnv(env: NodeJS.ProcessEnv = process.env): PayloadRuntimeEnv {
  const secret = env.PAYLOAD_SECRET?.trim() ?? ''
  const databaseUri = env.DATABASE_URI?.trim() ?? ''
  const isProdRuntime = env.NODE_ENV === 'production' && env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD

  if (isProdRuntime) {
    const missing: string[] = []
    if (!secret) {
      missing.push('PAYLOAD_SECRET')
    }
    if (!databaseUri) {
      missing.push('DATABASE_URI')
    }
    if (missing.length > 0) {
      throw new Error(
        `Missing required environment variable(s) in production: ${missing.join(', ')}.`,
      )
    }
  }

  return { secret, databaseUri }
}
