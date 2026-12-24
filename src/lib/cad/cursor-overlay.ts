export interface CursorOverlayBox {
  width: number;
  height: number;
}

export interface ClampedOverlayPosition {
  left: number;
  top: number;
  flippedX: boolean;
  flippedY: boolean;
}

export interface CursorOverlayOptions {
  offsetX?: number;
  offsetY?: number;
  margin?: number;
}

/**
 * カーソル近傍に表示するダイナミック入力オーバーレイの座標を算出する純粋関数。
 * 既定はカーソル右下 (+18, +18) に配置し、右端や下端ではみ出す場合は内側（左・上）へ折り返してクランプする。
 * オフセット・線分・矩形・移動・円など各ツールで共通利用可能。
 */
export function computeClampedCursorOverlayPosition(
  cursorX: number,
  cursorY: number,
  containerWidth: number,
  containerHeight: number,
  box: CursorOverlayBox,
  opts?: CursorOverlayOptions
): ClampedOverlayPosition {
  const offsetX = opts?.offsetX ?? 18;
  const offsetY = opts?.offsetY ?? 18;
  const margin = opts?.margin ?? 8;
  const safeW = Math.max(box.width + margin * 2, containerWidth);
  const safeH = Math.max(box.height + margin * 2, containerHeight);

  let left = cursorX + offsetX;
  let flippedX = false;
  if (left + box.width > safeW - margin) {
    left = cursorX - offsetX - box.width;
    flippedX = true;
  }
  left = Math.max(margin, Math.min(safeW - box.width - margin, left));

  let top = cursorY + offsetY;
  let flippedY = false;
  if (top + box.height > safeH - margin) {
    top = cursorY - offsetY - box.height;
    flippedY = true;
  }
  top = Math.max(margin, Math.min(safeH - box.height - margin, top));

  return {
    left: Math.round(left),
    top: Math.round(top),
    flippedX,
    flippedY,
  };
}
