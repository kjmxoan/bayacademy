export interface SeedGuardOptions {
  nodeEnv?: string
  force?: boolean
}

export function hasForceFlag(argv: readonly string[]): boolean {
  return argv.includes('--force')
}

export function canRunSeed(options: SeedGuardOptions): boolean {
  if (options.force === true) {
    return true
  }
  return options.nodeEnv !== 'production'
}

export function assertCanRunSeed(options: SeedGuardOptions): void {
  if (!canRunSeed(options)) {
    throw new Error(
      'Refusing to run sample seed in production (NODE_ENV=production). Pass --force to override.',
    )
  }
}
