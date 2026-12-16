import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({command}) => {
  const base = process.env.VITE_BASE_PATH || (command === 'build' ? '/GRABADORA/' : '/');

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      // Serves @ffmpeg/core in dev and copies it into dist/ffmpeg/ on build
      // so GitHub Pages serves WASM from the same origin without external CDNs.
      {
        name: 'ffmpeg-static-assets',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (urlPath === '/ffmpeg/ffmpeg-core.js' || urlPath === '/ffmpeg/ffmpeg-core.wasm') {
              const fileName = path.basename(urlPath);
              const filePath = path.resolve(__dirname, 'node_modules/@ffmpeg/core/dist/esm', fileName);
              if (fs.existsSync(filePath)) {
                res.setHeader(
                  'Content-Type',
                  fileName.endsWith('.wasm') ? 'application/wasm' : 'application/javascript',
                );
                fs.createReadStream(filePath).pipe(res);
                return;
              }
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;

          // Copy @ffmpeg/core ESM JS & WASM
          const ffmpegSrcDir = path.resolve(__dirname, 'node_modules/@ffmpeg/core/dist/esm');
          const ffmpegDestDir = path.resolve(distDir, 'ffmpeg');
          if (fs.existsSync(ffmpegSrcDir)) {
            fs.mkdirSync(ffmpegDestDir, {recursive: true});
            for (const file of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
              const srcFile = path.join(ffmpegSrcDir, file);
              if (fs.existsSync(srcFile)) {
                fs.copyFileSync(srcFile, path.join(ffmpegDestDir, file));
              }
            }
          }

          // GitHub Pages SPA fallback & bypass Jekyll processing
          const indexHtml = path.join(distDir, 'index.html');
          const notFoundHtml = path.join(distDir, '404.html');
          if (fs.existsSync(indexHtml)) {
            fs.copyFileSync(indexHtml, notFoundHtml);
          }
          fs.writeFileSync(path.join(distDir, '.nojekyll'), '');
        },
      },
      // Copies src/assets into dist/ if present
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Exclude @ffmpeg/* from pre-bundling so its internal Web Worker URL resolves cleanly
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
      exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/core'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
