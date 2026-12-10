/**
 * Rendu tuilé fenêtré (frustum culling caméra + chevauchement anti-coutures).
 * Ne dessine que les tuiles visibles à l'écran au lieu de générer des centaines
 * de quads hors-champ à chaque frame dans Kaplay.
 */
function getSpriteNativeSize(k, sprite) {
  const sprData = k.getSprite?.(sprite)?.data;
  const nativeW = sprData?.width || sprData?.tex?.width || 0;
  const nativeH = sprData?.height || sprData?.tex?.height || 0;
  if (nativeW <= 0 || nativeH <= 0) return null;
  return { nativeW, nativeH };
}

function computeVisibleTileGrid(k, cfg, nativeW, nativeH) {
  const cam = k.getCamPos ? k.getCamPos() : k.camPos();
  if (!cam || !Number.isFinite(cam.x) || !Number.isFinite(cam.y)) return null;

  const sc = k.getCamScale ? k.getCamScale() : k.camScale();
  const camScale = Math.max(0.1, sc?.x || 1);
  const halfViewW = k.width() / (2 * camScale) + 256;
  const halfViewH = k.height() / (2 * camScale) + 256;

  const viewLeft = cam.x - halfViewW;
  const viewRight = cam.x + halfViewW;
  const viewTop = cam.y - halfViewH;
  const viewBottom = cam.y + halfViewH;

  const tileW = nativeW * cfg.scale;
  const tileH = cfg.stripHeight != null ? cfg.stripHeight * cfg.scale : nativeH * cfg.scale;
  if (tileW <= 0 || tileH <= 0) return null;

  const bandBottom = cfg.tileY ? cfg.yMax : cfg.yMin + tileH;
  if (bandBottom < viewTop || cfg.yMin > viewBottom) return null;

  const originX = cfg.xMin + cam.x * cfg.parallaxFactor;
  const bandRight = originX + (cfg.xMax - cfg.xMin);
  if (bandRight < viewLeft || originX > viewRight) return null;

  return {
    originX,
    bandRight,
    tileW,
    tileH,
    firstCol: Math.max(0, Math.floor((Math.max(originX, viewLeft) - originX) / tileW)),
    lastCol: Math.floor((Math.min(bandRight, viewRight) - originX) / tileW),
    firstRow: cfg.tileY ? Math.max(0, Math.floor((Math.max(cfg.yMin, viewTop) - cfg.yMin) / tileH)) : 0,
    lastRow: cfg.tileY ? Math.floor((Math.min(cfg.yMax, viewBottom) - cfg.yMin) / tileH) : 0,
    drawW: Math.ceil(tileW) + cfg.overlap,
    drawH: Math.ceil(tileH) + (cfg.tileY ? cfg.overlap : 0),
  };
}

function drawTileRow(k, cfg, grid, row) {
  const rowY = Math.floor(cfg.yMin + row * grid.tileH);
  if (cfg.tileY && rowY >= cfg.yMax) return;
  const tileDrawH = cfg.tileY ? Math.min(grid.drawH, Math.ceil(cfg.yMax - rowY)) : grid.drawH;
  if (tileDrawH <= 0) return;

  for (let col = grid.firstCol; col <= grid.lastCol; col += 1) {
    const colX = Math.floor(grid.originX + col * grid.tileW);
    if (colX >= grid.bandRight) continue;
    const tileDrawW = Math.min(grid.drawW, Math.ceil(grid.bandRight - colX));
    if (tileDrawW <= 0) continue;

    k.drawSprite({
      sprite: cfg.sprite,
      pos: k.vec2(colX, rowY),
      width: tileDrawW,
      height: tileDrawH,
      opacity: cfg.opacity,
    });
  }
}

export function addViewportTiledLayer(k, config) {
  const cfg = {
    yMax: config.yMin,
    stripHeight: null,
    scale: 1,
    z: -99,
    opacity: 1,
    parallaxFactor: 0,
    tileY: false,
    overlap: 2,
    ...config,
  };

  const layer = k.add([k.z(cfg.z)]);
  layer.onDraw(() => {
    const size = getSpriteNativeSize(k, cfg.sprite);
    if (!size) return;
    const grid = computeVisibleTileGrid(k, cfg, size.nativeW, size.nativeH);
    if (!grid) return;
    for (let row = grid.firstRow; row <= grid.lastRow; row += 1) {
      drawTileRow(k, cfg, grid, row);
    }
  });

  return layer;
}
