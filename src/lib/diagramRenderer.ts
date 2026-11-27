import { DiagramItem, DiagramNode } from '../types';

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function getAnchorPoint(node: DiagramNode, target: DiagramNode): { x: number; y: number } {
  const cx1 = node.x + node.width / 2;
  const cy1 = node.y + node.height / 2;
  const cx2 = target.x + target.width / 2;
  const cy2 = target.y + target.height / 2;
  const dx = cx2 - cx1;
  const dy = cy2 - cy1;

  if (Math.abs(dy) >= Math.abs(dx)) {
    return { x: cx1, y: dy >= 0 ? node.y + node.height : node.y };
  }
  return { x: dx >= 0 ? node.x + node.width : node.x, y: cy1 };
}

export async function renderDiagramToDataUrl(diagram: DiagramItem): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const scale = 2;
  const padding = 40;
  let maxX = 820;
  let maxY = 580;

  for (const n of diagram.nodes) {
    maxX = Math.max(maxX, n.x + n.width + padding);
    maxY = Math.max(maxY, n.y + n.height + padding);
  }

  const canvas = document.createElement('canvas');
  canvas.width = maxX * scale;
  canvas.height = maxY * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto gráfico indisponível.');
  }

  ctx.scale(scale, scale);

  // Clean crisp background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, maxX, maxY);

  // Subtle architectural grid
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1;
  for (let x = 0; x <= maxX; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, maxY);
    ctx.stroke();
  }
  for (let y = 0; y <= maxY; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(maxX, y);
    ctx.stroke();
  }

  // Draw edges
  const nodeMap = new Map(diagram.nodes.map((n) => [n.id, n]));
  for (const edge of diagram.edges) {
    const from = nodeMap.get(edge.fromId);
    const to = nodeMap.get(edge.toId);
    if (!from || !to) continue;

    const p1 = getAnchorPoint(from, to);
    const p2 = getAnchorPoint(to, from);

    ctx.save();
    ctx.strokeStyle = edge.color || '#1D5FD6';
    ctx.lineWidth = 2;
    if (edge.style === 'dashed') {
      ctx.setLineDash([6, 4]);
    }
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (edge.arrowEnd) {
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = 10;
      ctx.fillStyle = edge.color || '#1D5FD6';
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle - Math.PI / 7),
        p2.y - headLen * Math.sin(angle - Math.PI / 7)
      );
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle + Math.PI / 7),
        p2.y - headLen * Math.sin(angle + Math.PI / 7)
      );
      ctx.closePath();
      ctx.fill();
    }

    if (edge.label) {
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      ctx.font = '500 11px "DM Sans", sans-serif';
      const w = ctx.measureText(edge.label).width + 10;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(mx - w / 2, my - 10, w, 18);
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(edge.label, mx, my);
    }
    ctx.restore();
  }

  // Draw nodes
  for (const node of diagram.nodes) {
    ctx.save();
    const r = 8;
    ctx.beginPath();
    ctx.roundRect(node.x, node.y, node.width, node.height, r);
    ctx.fillStyle = node.fillColor || '#F8FAFC';
    ctx.fill();
    ctx.lineWidth = 1.75;
    ctx.strokeStyle = node.borderColor || '#1D5FD6';
    ctx.stroke();

    ctx.fillStyle = node.textColor || '#0B1E36';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const titleFont = '700 12px "Plus Jakarta Sans", sans-serif';
    const subFont = '400 11px "DM Sans", sans-serif';
    ctx.font = titleFont;
    const titleLines = wrapLines(ctx, node.label || '', node.width - 20);
    ctx.font = subFont;
    const subLines = node.sublabel ? wrapLines(ctx, node.sublabel, node.width - 20) : [];

    const totalHeight = titleLines.length * 16 + subLines.length * 14;
    let cursorY = node.y + node.height / 2 - totalHeight / 2 + 8;

    ctx.font = titleFont;
    ctx.fillStyle = node.textColor || '#0B1E36';
    for (const line of titleLines) {
      ctx.fillText(line, node.x + node.width / 2, cursorY);
      cursorY += 16;
    }

    if (subLines.length > 0) {
      ctx.font = subFont;
      ctx.fillStyle =
        node.textColor === '#FFFFFF' ? 'rgba(255,255,255,0.82)' : '#475569';
      for (const line of subLines) {
        ctx.fillText(line, node.x + node.width / 2, cursorY);
        cursorY += 14;
      }
    }

    ctx.restore();
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: maxX,
    height: maxY,
  };
}
