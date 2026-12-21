/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef4ff',
          100: '#dce8ff',
          200: '#bcd2ff',
          300: '#8fb4ff',
          400: '#5b8def',
          500: '#3567e6',
          600: '#2452c9',
          700: '#1d419f',
          800: '#1a377e',
          900: '#193066',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(15, 23, 42, 0.04), 0 12px 30px -18px rgba(15, 23, 42, 0.35)',
        panel: '0 2px 6px rgba(15, 23, 42, 0.06), 0 24px 55px -28px rgba(15, 23, 42, 0.45)',
      },
    },
  },
  plugins: [],
};
