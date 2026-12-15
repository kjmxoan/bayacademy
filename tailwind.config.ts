import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/app/(site)/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/blocks/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: 'rgb(var(--bg-rgb) / <alpha-value>)',
        surface: 'rgb(var(--surface-rgb) / <alpha-value>)',
        border: 'var(--border)',
        text: 'var(--text)',
        muted: 'var(--muted)',
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        'accent-on': 'var(--accent-on)',
        'accent-text': 'var(--accent-text)',
        'accent-soft': 'var(--accent-soft)',
        success: 'var(--success)',
        'success-bg': 'var(--success-bg)',
        warning: 'var(--warning)',
        'warning-bg': 'var(--warning-bg)',
        danger: 'var(--danger)',
        'danger-bg': 'var(--danger-bg)',
        zalo: 'var(--zalo)',
        'zalo-on': 'var(--zalo-on)',
      },
      fontFamily: {
        sans: ['var(--font-be-vietnam-pro)', 'system-ui', '-apple-system', 'sans-serif'],
      },
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1.4' }],
        sm: ['0.875rem', { lineHeight: '1.5' }],
        base: ['1rem', { lineHeight: '1.5' }],
        lg: ['1.125rem', { lineHeight: '1.5' }],
        xl: ['1.25rem', { lineHeight: '1.35' }],
        '2xl': ['1.5rem', { lineHeight: '1.3' }],
        '3xl': ['2rem', { lineHeight: '1.2' }],
        '4xl': ['2.5rem', { lineHeight: '1.15' }],
        hero: ['3.5rem', { lineHeight: '1.1' }],
      },
      borderRadius: {
        card: '12px',
        btn: '10px',
        chip: '999px',
      },
      maxWidth: {
        container: '1200px',
        article: '72ch',
      },
    },
  },
  plugins: [],
}

export default config
