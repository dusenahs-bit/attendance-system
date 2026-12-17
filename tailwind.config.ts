import type { Config } from 'tailwindcss'
import defaultTheme from 'tailwindcss/defaultTheme'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'Pretendard', 'Malgun Gothic', ...defaultTheme.fontFamily.sans],
      },
      colors: {
        ink: { DEFAULT: '#062f33', 700: '#0b4a50', 600: '#0f5f66' },
        art: { DEFAULT: '#0e9aa0', 600: '#0b868c', 700: '#096d72', 50: '#e8f6f6', 100: '#cdeceb' },
      },
    },
  },
  plugins: [],
}

export default config
