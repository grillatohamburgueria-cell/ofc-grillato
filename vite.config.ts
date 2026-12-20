import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// O site é servido em https://grillatohamburgueria-cell.github.io/ofc-grillato/
export default defineConfig({
  base: '/ofc-grillato/',
  plugins: [react()],
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
  test: { environment: 'node', passWithNoTests: true },
})
