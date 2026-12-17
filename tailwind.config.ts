import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/app/(site)/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/blocks/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      screens: {
        xs: '520px',
      },
      colors: {
        bg: 'rgb(var(--bg-rgb) / <alpha-value>)',
        surface: 'rgb(var(--surface-rgb) / <alpha-value>)',
        card: 'rgb(var(--card-rgb) / <alpha-value>)',
        chrome: 'var(--chrome)',
        'dark-closing': 'var(--dark-closing)',
        border: 'var(--border)',
        'border-strong': 'var(--border-strong)',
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
        sans: [
          '"SF Pro Display"',
          '"SF Pro Icons"',
          '"Helvetica Neue"',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
        nav: [
          'var(--font-oswald-vi)',
          'var(--font-oswald-latin)',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif',
        ],
      },
      fontSize: {
        eyebrow: ['0.72rem', { lineHeight: '1.8', letterSpacing: '0.17em', fontWeight: '700' }],
        xs: ['0.75rem', { lineHeight: '1.4' }],
        sm: ['0.875rem', { lineHeight: '1.5' }],
        base: ['1rem', { lineHeight: '1.5' }],
        lg: ['1.125rem', { lineHeight: '1.5' }],
        xl: ['1.25rem', { lineHeight: '1.35' }],
        '2xl': ['1.5rem', { lineHeight: '1.3' }],
        '3xl': ['2rem', { lineHeight: '1.2' }],
        '4xl': ['2.5rem', { lineHeight: '1.15' }],
        hero: [
          'clamp(2.8rem, 6vw, 6rem)',
          { lineHeight: '1.04', letterSpacing: '-0.055em', fontWeight: '600' },
        ],
      },
      borderRadius: {
        card: '3px',
        btn: '3px',
        chip: '999px',
      },
      maxWidth: {
        container: '1200px',
        navbar: '1400px',
        article: '72ch',
      },
    },
  },
  plugins: [],
}

export default config
