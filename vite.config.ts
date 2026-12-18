import { defineConfig } from 'vite'
export default defineConfig({server:{watch:{ignored:['**/*.tmpdir/**','**/evidence/**','**/tests/**','**/production-archive/**']}}})
