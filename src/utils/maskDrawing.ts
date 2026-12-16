import type { CameraOverlayConfig, PolygonPoint } from '../types/recorder';

/**
 * Generates normalized [0..1] polygon vertices for regular, star, or custom polygons.
 */
export function getPolygonVertices(config: CameraOverlayConfig): PolygonPoint[] {
  if (config.polygonPreset === 'custom' && config.customPoints.length >= 3) {
    return config.customPoints;
  }

  const sides = Math.max(3, Math.min(12, Math.round(config.polygonSides)));
  const rotationRad = ((config.polygonRotation - 90) * Math.PI) / 180;
  const isStar = config.starDepth > 0.02;
  const totalVertices = isStar ? sides * 2 : sides;
  const innerRadius = Math.max(0.15, 0.5 * (1 - config.starDepth));
  const outerRadius = 0.5;

  const points: PolygonPoint[] = [];
  for (let i = 0; i < totalVertices; i++) {
    const angle = rotationRad + (i * Math.PI * 2) / totalVertices;
    const r = isStar && i % 2 === 1 ? innerRadius : outerRadius;
    points.push({
      x: 0.5 + Math.cos(angle) * r,
      y: 0.5 + Math.sin(angle) * r,
    });
  }
  return points;
}

/**
 * Traces the camera mask path onto a 2D CanvasRenderingContext2D.
 */
export function traceCameraMaskPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  config: CameraOverlayConfig,
): void {
  ctx.beginPath();

  if (config.maskType === 'circle') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.ellipse(cx, cy, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }

  if (config.maskType === 'rounded') {
    const minSide = Math.min(w, h);
    const radius = Math.min(minSide / 2, (config.borderRadius / 100) * minSide);
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, radius);
    } else {
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
    }
    return;
  }

  // Polygon mask
  const vertices = getPolygonVertices(config);
  if (vertices.length < 3) {
    ctx.rect(x, y, w, h);
    return;
  }
  vertices.forEach((pt, idx) => {
    const px = x + pt.x * w;
    const py = y + pt.y * h;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
}

/**
 * Generates an SVG clip-path / CSS polygon string matching the canvas mask.
 */
export function getCameraCssClipPath(config: CameraOverlayConfig): string {
  if (config.maskType === 'circle') {
    return 'ellipse(50% 50% at 50% 50%)';
  }
  if (config.maskType === 'rounded') {
    return `inset(0 round ${config.borderRadius}%)`;
  }
  const vertices = getPolygonVertices(config);
  const coords = vertices
    .map((pt) => `${(pt.x * 100).toFixed(2)}% ${(pt.y * 100).toFixed(2)}%`)
    .join(', ');
  return `polygon(${coords})`;
}

/**
 * Generates an SVG points attribute in 0..100 coordinate space for crisp SVG border overlays.
 */
export function getPolygonSvgPoints(config: CameraOverlayConfig): string {
  const vertices = getPolygonVertices(config);
  return vertices
    .map((pt) => `${(pt.x * 100).toFixed(2)},${(pt.y * 100).toFixed(2)}`)
    .join(' ');
}
