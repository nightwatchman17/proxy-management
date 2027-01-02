/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Warm coffee-taupe neutral scale (replaces cool slate across the UI)
        slate: {
          50: '#f7f2ea',
          100: '#efe7da',
          200: '#e2d6c3',
          300: '#c3b096',
          400: '#90785c',
          500: '#6f5d49',
          600: '#5d4c3b',
          700: '#493a2c',
          800: '#372a1f',
          900: '#281d14',
          950: '#1b130d',
        },
        // Warm bronze/espresso accent scale (replaces bright blue accents & primary buttons)
        blue: {
          50: '#f4ebdb',
          100: '#eadbc3',
          200: '#dcc6a6',
          300: '#c4a47b',
          400: '#a67e50',
          500: '#82592f',
          600: '#744c28',
          700: '#5e3c1f',
          800: '#4b2f18',
          900: '#3a2312',
        },
        brand: {
          50: '#f4ebdb',
          100: '#eadbc3',
          200: '#dcc6a6',
          300: '#c4a47b',
          400: '#a67e50',
          500: '#82592f',
          600: '#744c28',
          700: '#5e3c1f',
          800: '#4b2f18',
          900: '#3a2312',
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
        soft: '0 1px 2px rgba(59, 38, 20, 0.06), 0 10px 26px -18px rgba(59, 38, 20, 0.20)',
        card: '0 1px 2px rgba(59, 38, 20, 0.08), 0 16px 36px -18px rgba(59, 38, 20, 0.26)',
        glow: '0 6px 16px -6px rgba(116, 76, 40, 0.45)',
      },
    },
  },
  plugins: [],
};
