/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#ecfdf7',
          100: '#d1fae9',
          200: '#a7f3d3',
          300: '#6ee7bd',
          400: '#34d3a3',
          500: '#14b885',
          600: '#0d946c',
          700: '#0a7658',
          800: '#095e48',
          900: '#084d3c',
        },
        ink: {
          950: '#0b1412',
          900: '#111c19',
          800: '#162522',
        },
      },
      fontFamily: {
        sans: [
          'Plus Jakarta Sans',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(2, 20, 14, 0.06), 0 14px 34px -18px rgba(2, 20, 14, 0.35)',
        panel: '0 8px 30px rgba(2, 20, 14, 0.28), 0 2px 8px rgba(2, 20, 14, 0.12)',
        glow: '0 0 0 1px rgba(52, 211, 163, 0.18), 0 12px 40px -12px rgba(20, 184, 133, 0.45)',
      },
    },
  },
  plugins: [],
};
