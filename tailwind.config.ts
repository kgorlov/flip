import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        radar: {
          bg: '#071014',
          panel: '#0c171d',
          panel2: '#101f27',
          line: '#1e3a42',
          green: '#20f59a',
          blue: '#2ea8ff',
          yellow: '#f6d650',
          red: '#ff4d6d'
        }
      },
      boxShadow: {
        neon: '0 0 28px rgba(32, 245, 154, 0.18)',
        panel: '0 18px 50px rgba(0, 0, 0, 0.32)'
      }
    }
  },
  plugins: []
} satisfies Config;
