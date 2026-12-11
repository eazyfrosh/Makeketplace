export interface TourRect { x: number; y: number; width: number; height: number }
export interface TourViewport { width: number; height: number; top?: number; left?: number }
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, Math.max(min, max)));

/** Uses viewport coordinates; visualViewport offsets keep the bubble above a phone keyboard. */
export function placeTourBubble(rect: TourRect | null, viewport: TourViewport, measuredHeight = 300, preferAbove = false) {
  const vx = viewport.left ?? 0; const vy = viewport.top ?? 0;
  const margin = 12; const gap = 16;
  const width = Math.max(1, Math.min(360, viewport.width - 2 * margin));
  const maxHeight = Math.max(1, viewport.height - 2 * margin);
  const height = Math.min(measuredHeight, maxHeight);
  const highlight = rect ? {
    x: clamp(rect.x - 6, vx, vx + viewport.width),
    y: clamp(rect.y - 6, vy, vy + viewport.height),
    width: 0, height: 0,
  } : null;
  if (highlight && rect) {
    highlight.width = Math.max(0, clamp(rect.x + rect.width + 6, vx, vx + viewport.width) - highlight.x);
    highlight.height = Math.max(0, clamp(rect.y + rect.height + 6, vy, vy + viewport.height) - highlight.y);
  }
  let x = vx + viewport.width - width - margin;
  let y = vy + viewport.height - height - margin;
  let placement: "top" | "bottom" | "side" | "floating" = "floating";
  if (highlight) {
    x = clamp(highlight.x + highlight.width / 2 - width / 2, vx + margin, vx + viewport.width - width - margin);
    if (preferAbove && highlight.y - gap - height >= vy + margin) {
      y = highlight.y - gap - height; placement = "top";
    } else if (highlight.y + highlight.height + gap + height <= vy + viewport.height - margin) {
      y = highlight.y + highlight.height + gap; placement = "bottom";
    } else if (highlight.y - gap - height >= vy + margin) {
      y = highlight.y - gap - height; placement = "top";
    } else if (highlight.x + highlight.width + gap + width <= vx + viewport.width - margin) {
      x = highlight.x + highlight.width + gap; y = clamp(highlight.y, vy + margin, vy + viewport.height - height - margin); placement = "side";
    }
  }
  x = clamp(x, vx + margin, vx + viewport.width - width - margin);
  y = clamp(y, vy + margin, vy + viewport.height - height - margin);
  const arrow = highlight && highlight.width > 0 && highlight.height > 0 ? {
    fromX: placement === "side" ? x : clamp(highlight.x + highlight.width / 2, x + 20, x + width - 20),
    fromY: placement === "top" ? y + height : placement === "side" ? y + height / 2 : y,
    toX: placement === "side" ? highlight.x + highlight.width : highlight.x + highlight.width / 2,
    toY: placement === "top" ? highlight.y : placement === "side" ? highlight.y + highlight.height / 2 : placement === "floating" ? highlight.y + highlight.height / 2 : highlight.y + highlight.height,
  } : null;
  return { x, y, width, maxHeight, highlight, arrow, placement };
}
