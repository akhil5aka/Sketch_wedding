// tailwind.config.js
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['Jost', 'system-ui', 'sans-serif'],
      },
      colors: {
        ivory: '#faf7f2',
        sand: '#efe8dc',
        ink: '#1f1c18',
        gold: { DEFAULT: '#a8844f', light: '#c9a877', dark: '#866638' },
      },
      letterSpacing: { widest2: '0.3em' },
    },
  },
  plugins: [],
};
