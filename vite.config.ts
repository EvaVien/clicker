import { defineConfig } from 'vite';

// Разделение бандла: три куска вместо одного.
// three.js меняется редко — при обновлениях игры браузер докачает только app.js,
// а тяжёлый рендер возьмёт из кэша. На мобильном это заметно ускоряет вторую загрузку.
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('three')) return 'three';
          if (id.includes('break_infinity')) return 'decimal';
          return 'vendor';
        },
      },
    },
  },
});