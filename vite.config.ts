import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base so the same build works on GitHub Pages and on localhost.
export default defineConfig({ base: './', plugins: [react()], define: { __BUILT__: JSON.stringify(new Date().toISOString()) } })
