/**
 * Rendu tuilé fenêtré (frustum culling caméra + chevauchement anti-coutures).
 * Ne dessine que les tuiles visibles à l'écran au lieu de générer des centaines
 * de quads hors-champ à chaque frame dans Kaplay.
 */
export function addViewportTiledLayer(k, config) {
  const {
    sprite,
    xMin,
    xMax,
    yMin,
    yMax = yMin,
    stripHeight = null,
    scale = 1,
    z = -99,
    opacity = 1,
    parallaxFactor = 0,
    tileY = false,
    overlap = 2,
  } = config;

  const layer = k.add([k.z(z)]);
  layer.onDraw(() => {
    const sprData = k.getSprite?.(sprite)?.data;
    const nativeW = sprData?.width || sprData?.tex?.width || 0;
    const nativeH = sprData?.height || sprData?.tex?.height || 0;
    if (nativeW <= 0 || nativeH <= 0) return;

    const cam = k.getCamPos ? k.getCamPos() : k.camPos();
    if (!cam || !Number.isFinite(cam.x) || !Number.isFinite(cam.y)) return;

    const sc = k.getCamScale ? k.getCamScale() : k.camScale();
    const camScale = Math.max(0.1, sc?.x || 1);
    const halfViewW = k.width() / (2 * camScale) + 256;
    const halfViewH = k.height() / (2 * camScale) + 256;

    const viewLeft = cam.x - halfViewW;
    const viewRight = cam.x + halfViewW;
    const viewTop = cam.y - halfViewH;
    const viewBottom = cam.y + halfViewH;

    const tileW = nativeW * scale;
    const tileH = stripHeight != null ? stripHeight * scale : nativeH * scale;
    if (tileW <= 0 || tileH <= 0) return;

    const bandBottom = tileY ? yMax : yMin + tileH;
    if (bandBottom < viewTop || yMin > viewBottom) return;

    const originX = xMin + cam.x * parallaxFactor;
    const bandRight = originX + (xMax - xMin);
    if (bandRight < viewLeft || originX > viewRight) return;

    const firstCol = Math.max(0, Math.floor((Math.max(originX, viewLeft) - originX) / tileW));
    const lastCol = Math.floor((Math.min(bandRight, viewRight) - originX) / tileW);
    const firstRow = tileY ? Math.max(0, Math.floor((Math.max(yMin, viewTop) - yMin) / tileH)) : 0;
    const lastRow = tileY ? Math.floor((Math.min(yMax, viewBottom) - yMin) / tileH) : 0;

    const drawW = Math.ceil(tileW) + overlap;
    const drawH = Math.ceil(tileH) + (tileY ? overlap : 0);

    for (let row = firstRow; row <= lastRow; row += 1) {
      const rowY = Math.floor(yMin + row * tileH);
      if (tileY && rowY >= yMax) continue;
      const tileDrawH = tileY ? Math.min(drawH, Math.ceil(yMax - rowY)) : drawH;
      if (tileDrawH <= 0) continue;

      for (let col = firstCol; col <= lastCol; col += 1) {
        const colX = Math.floor(originX + col * tileW);
        if (colX >= bandRight) continue;
        const tileDrawW = Math.min(drawW, Math.ceil(bandRight - colX));
        if (tileDrawW <= 0) continue;

        k.drawSprite({
          sprite,
          pos: k.vec2(colX, rowY),
          width: tileDrawW,
          height: tileDrawH,
          opacity,
        });
      }
    }
  });

  return layer;
}
