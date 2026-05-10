/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        valorant: {
          bg: '#0f1923',
          panel: '#1a2332',
          border: '#2a3f52',
          accent: '#ff4655',
          muted: '#8b9bb4',
          glow: '#00f0ff',
        },
      },
      fontFamily: {
        display: ['Segoe UI', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        valorant: '0 0 24px rgba(255, 70, 85, 0.25)',
        panel: '0 8px 32px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
}
