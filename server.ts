import express from 'express';
import type { Request, Response } from 'express';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

type ExportFormat = 'mp4' | 'mov' | 'mkv' | 'gif' | 'mp3';

interface ConversionJob {
  id: string;
  format: ExportFormat;
  inputPath: string;
  outputPath: string;
  filename: string;
  mimeType: string;
  status: 'uploading' | 'processing' | 'done' | 'error';
  percent: number;
  elapsedSec: number;
  etaSec: number | null;
  durationSec: number;
  startedAt: number;
  outputSize: number;
  error?: string;
}

const ALLOWED_FORMATS: Record<ExportFormat, { ext: string; mime: string }> = {
  mp4: { ext: 'mp4', mime: 'video/mp4' },
  mov: { ext: 'mov', mime: 'video/quicktime' },
  mkv: { ext: 'mkv', mime: 'video/x-matroska' },
  gif: { ext: 'gif', mime: 'image/gif' },
  mp3: { ext: 'mp3', mime: 'audio/mpeg' },
};

const jobs = new Map<string, ConversionJob>();

function cleanupJobFiles(job: ConversionJob) {
  try {
    if (fs.existsSync(job.inputPath)) fs.unlinkSync(job.inputPath);
  } catch {
    // ignore cleanup errors
  }
  try {
    if (fs.existsSync(job.outputPath)) fs.unlinkSync(job.outputPath);
  } catch {
    // ignore cleanup errors
  }
}

// Periodic cleanup of jobs older than 15 minutes
setInterval(() => {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (now - job.startedAt > 15 * 60 * 1000) {
      cleanupJobFiles(job);
      jobs.delete(id);
    }
  }
}, 60 * 1000).unref();

function buildFfmpegArgs(inputPath: string, outputPath: string, format: ExportFormat): string[] {
  const common = ['-y', '-i', inputPath, '-progress', 'pipe:1', '-nostats'];

  switch (format) {
    case 'mp4':
      return [
        ...common,
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '21',
        '-pix_fmt', 'yuv420p',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-movflags', '+faststart',
        outputPath,
      ];
    case 'mov':
      return [
        ...common,
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '20',
        '-pix_fmt', 'yuv420p',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-f', 'mov',
        outputPath,
      ];
    case 'mkv':
      return [
        ...common,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '21',
        '-pix_fmt', 'yuv420p',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:a', 'aac',
        '-b:a', '192k',
        outputPath,
      ];
    case 'gif':
      return [
        ...common,
        '-vf', 'fps=12,scale=min(960\\,iw):-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer',
        '-loop', '0',
        outputPath,
      ];
    case 'mp3':
      return [
        ...common,
        '-vn',
        '-c:a', 'libmp3lame',
        '-b:a', '192k',
        outputPath,
      ];
  }
}

async function createServer() {
  const app = express();

  app.get('/api/capabilities', (_req: Request, res: Response) => {
    const check = spawn('ffmpeg', ['-version']);
    let available = false;
    check.on('close', (code) => {
      available = code === 0;
      res.json({
        ffmpeg: available,
        formats: Object.keys(ALLOWED_FORMATS),
      });
    });
    check.on('error', () => {
      res.json({ ffmpeg: false, formats: [] });
    });
  });

  app.post('/api/convert', (req: Request, res: Response) => {
    const rawFormat = String(req.query.format || '').toLowerCase() as ExportFormat;
    if (!(rawFormat in ALLOWED_FORMATS)) {
      res.status(400).json({ error: 'Formato de salida no compatible.' });
      return;
    }

    const rawSourceExt = String(req.query.sourceExt || 'webm').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'webm';
    const rawBaseName = String(req.query.baseName || 'grabacion')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'grabacion';
    const durationSec = Math.max(0.5, Number(req.query.durationSec) || 10);

    const jobId = crypto.randomUUID();
    const tmpDir = os.tmpdir();
    const inputPath = path.join(tmpDir, `kapture_in_${jobId}.${rawSourceExt}`);
    const outSpec = ALLOWED_FORMATS[rawFormat];
    const outputPath = path.join(tmpDir, `kapture_out_${jobId}.${outSpec.ext}`);
    const filename = `${rawBaseName}.${outSpec.ext}`;

    const job: ConversionJob = {
      id: jobId,
      format: rawFormat,
      inputPath,
      outputPath,
      filename,
      mimeType: outSpec.mime,
      status: 'uploading',
      percent: 0,
      elapsedSec: 0,
      etaSec: null,
      durationSec,
      startedAt: Date.now(),
      outputSize: 0,
    };
    jobs.set(jobId, job);

    const MAX_BYTES = 1024 * 1024 * 1024; // 1 GiB safety guard
    let receivedBytes = 0;
    let aborted = false;

    const writeStream = fs.createWriteStream(inputPath);

    req.on('data', (chunk: Buffer) => {
      receivedBytes += chunk.length;
      if (receivedBytes > MAX_BYTES && !aborted) {
        aborted = true;
        writeStream.destroy();
        cleanupJobFiles(job);
        jobs.delete(jobId);
        if (!res.headersSent) {
          res.status(413).json({ error: 'El archivo excede el límite máximo permitido (1 GB).' });
        }
      }
    });

    req.pipe(writeStream);

    writeStream.on('error', (err) => {
      if (aborted) return;
      aborted = true;
      job.status = 'error';
      job.error = err.message;
      cleanupJobFiles(job);
      if (!res.headersSent) {
        res.status(500).json({ error: 'No se pudo guardar el archivo temporal para convertir.' });
      }
    });

    writeStream.on('finish', () => {
      if (aborted) return;
      if (receivedBytes === 0) {
        cleanupJobFiles(job);
        jobs.delete(jobId);
        res.status(400).json({ error: 'El archivo enviado está vacío.' });
        return;
      }

      job.status = 'processing';
      job.startedAt = Date.now();
      const args = buildFfmpegArgs(inputPath, outputPath, rawFormat);
      const ff = spawn('ffmpeg', args);

      let stderrTail = '';
      ff.stderr.on('data', (d: Buffer) => {
        stderrTail = (stderrTail + d.toString()).slice(-1500);
      });

      ff.stdout.on('data', (chunk: Buffer) => {
        const lines = chunk.toString().split('\n');
        for (const line of lines) {
          const [key, val] = line.split('=');
          if (!key || !val) continue;
          if (key.trim() === 'out_time_us') {
            const us = Number(val.trim());
            if (Number.isFinite(us) && us > 0) {
              const processedSec = us / 1_000_000;
              const pct = Math.min(99, Math.max(1, Math.round((processedSec / job.durationSec) * 100)));
              job.percent = pct;
              const elapsed = (Date.now() - job.startedAt) / 1000;
              job.elapsedSec = elapsed;
              if (pct > 3) {
                const totalEst = elapsed / (pct / 100);
                job.etaSec = Math.max(0, Math.round(totalEst - elapsed));
              }
            }
          } else if (key.trim() === 'progress' && val.trim() === 'end') {
            job.percent = 100;
            job.etaSec = 0;
          }
        }
      });

      ff.on('error', (err) => {
        job.status = 'error';
        job.error = err.message;
        cleanupJobFiles(job);
      });

      ff.on('close', (code) => {
        if (code === 0 && fs.existsSync(outputPath)) {
          const stat = fs.statSync(outputPath);
          job.status = 'done';
          job.percent = 100;
          job.etaSec = 0;
          job.elapsedSec = (Date.now() - job.startedAt) / 1000;
          job.outputSize = stat.size;
          // Remove input file immediately after transcoding succeeds
          try {
            if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
          } catch {
            // ignore
          }
        } else {
          job.status = 'error';
          job.error = stderrTail.includes('does not contain any stream')
            ? 'La grabación no contiene pistas de audio para extraer a MP3.'
            : 'Error durante la conversión de video con FFmpeg.';
          cleanupJobFiles(job);
        }
      });

      res.json({ jobId });
    });
  });

  app.get('/api/convert/:jobId', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }
    const job = jobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Trabajo de conversión no encontrado o expirado.' });
      return;
    }
    res.json({
      id: job.id,
      status: job.status,
      percent: job.percent,
      elapsedSec: Math.round((Date.now() - job.startedAt) / 100) / 10,
      etaSec: job.etaSec,
      outputSize: job.outputSize,
      filename: job.filename,
      mimeType: job.mimeType,
      error: job.error,
    });
  });

  app.get('/api/convert/:jobId/download', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }
    const job = jobs.get(jobId);
    if (!job || job.status !== 'done' || !fs.existsSync(job.outputPath)) {
      res.status(404).json({ error: 'El archivo convertido no está disponible.' });
      return;
    }

    res.setHeader('Content-Type', job.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${job.filename}"`);
    res.setHeader('Content-Length', String(job.outputSize));

    const stream = fs.createReadStream(job.outputPath);
    stream.pipe(res);
    stream.on('close', () => {
      cleanupJobFiles(job);
      jobs.delete(jobId);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kapture Studio server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
