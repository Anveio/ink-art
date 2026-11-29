// The boardroom: back wall, the chart on its board, a window with blinds, the conference table
// and a mug. Room lines are drawn lighter (HB) than the figure, by part, so the room recedes.
import type { V3 } from '../../src/scene/math.ts';
import { at, box, carve, cyl, inter, torus, union } from '../../src/scene/sdf.ts';
import { type Node, atDetail, curve, group, label, solid } from '../../src/scene/scene.ts';

const WALL_Z = -130;
const room = { set: 'room', pencil: 'HB' as const, weight: 0.85 };

function chart(): Node {
  // Drawn on the board face (z just in front of it), board centre at (-78, 140).
  const z = WALL_Z + 1.6, x0 = -122, base = 116, top = 166;
  const rect = (name: string, x: number, w: number, h: number) => curve(name, [[x, base, z], [x, base + h, z], [x + w, base + h, z], [x + w, base, z]], { pen: 'inner', weight: 0.8 }, { smooth: false });
  return group('chart',
    curve('axis', [[x0, top, z], [x0, base, z], [x0 + 84, base, z]], { pen: 'inner', weight: 0.85 }, { smooth: false }),
    rect('bar-q1', x0 + 8, 14, 9),
    rect('bar-q2', x0 + 30, 14, 14),
    rect('bar-q3', x0 + 52, 14, 45),
    // The trend line rockets off the chart.
    curve('trend', [[x0 + 6, base + 14, z], [x0 + 28, base + 19, z], [x0 + 46, base + 28, z], [x0 + 62, base + 50, z], [x0 + 74, base + 64, z]], { pen: 'inner', weight: 1.0 }),
    curve('arrow', [[x0 + 69.5, base + 63.5, z], [x0 + 74.6, base + 64.4, z], [x0 + 74.2, base + 59.2, z]], { pen: 'inner', weight: 1.0 }, { smooth: false }),
    label('q1', 'Q1', [x0 + 15, base - 5, z], 4.0),
    label('q2', 'Q2', [x0 + 37, base - 5, z], 4.0),
    label('q3', 'Q3', [x0 + 59, base - 5, z], 4.0),
    label('growth', '+400%', [x0 + 30, base + 38, z], 6.0),
  );
}

function windowBlinds(): Node {
  const x0 = 86, x1 = 160, y0 = 92, y1 = 205, z = WALL_Z + 1.2;
  const slats = Array.from({ length: 18 }, (_, i) => curve(`slat-${i}`, [[x0 + 2, y1 - 5 - i * 6.0, z], [x1 - 2, y1 - 5 - i * 6.0 - 0.3, z]], { pen: 'soft', weight: 0.75 }, { smooth: false }));
  return group('window',
    solid('window-frame', at([(x0 + x1) / 2, (y0 + y1) / 2, WALL_Z], carve(box((x1 - x0) / 2, (y1 - y0) / 2, 2.2), at([0, 0, 1.6], box((x1 - x0) / 2 - 2.6, (y1 - y0) / 2 - 2.6, 2.0)))), room),
    atDetail(0.3, group('blinds', ...slats, curve('cord', [[x1 - 8, y1 - 3, z + 0.3], [x1 - 8, y0 + 18, z + 0.3]], { pen: 'soft', weight: 0.6 }))),
  );
}

function mug(p: V3): Node {
  const body = carve(cyl(5.2, 4.3, 0.25), at([0, 1.2, 0], cyl(5.0, 3.8, 0.2)));
  const handle = inter(at([4.6, 0.4, 0], torus(2.6, 0.62)), at([7, 0.4, 0], box(3, 5, 3)));
  return group('mug',
    solid('mug-body', at([p[0], p[1] + 5.2, p[2]], union(body, at([0, 0, 0], handle))), { set: 'mug', pencil: 'HB', weight: 0.9 }),
    atDetail(0.5, group('steam',
      curve('steam-0', [[p[0] - 1.2, p[1] + 13, p[2]], [p[0] - 0.4, p[1] + 15.5, p[2]], [p[0] - 1.3, p[1] + 18, p[2]], [p[0] - 0.5, p[1] + 20.5, p[2]]], { pen: 'soft' }),
      curve('steam-1', [[p[0] + 1.1, p[1] + 12.6, p[2]], [p[0] + 1.8, p[1] + 15, p[2]], [p[0] + 0.9, p[1] + 17.4, p[2]]], { pen: 'soft' }),
    )),
  );
}

export function boardroom(): Node {
  const tableTop = 76;
  return group('room',
    solid('wall', at([0, 150, WALL_Z - 2], box(420, 150, 2)), { ...room, lines: true }),
    solid('floor', at([0, -1, 0], box(420, 1, 420)), room),
    solid('board', at([-78, 140, WALL_Z], carve(box(54, 34, 1.5), at([0, 0, 1.2], box(51.5, 31.5, 1.0)))), room),
    solid('tray', at([-78, 104.6, WALL_Z + 2.6], box(40, 0.8, 2.4, 0.3)), room),
    chart(),
    windowBlinds(),
    solid('table', at([0, tableTop - 2.6, 78], box(240, 2.6, 72, 0.4)), { set: 'table', pencil: 'HB', weight: 0.95 }),
    mug([-70, tableTop, 18]),
    solid('papers', at([-30, tableTop + 0.15, 22], box(11, 0.15, 14.5)), { set: 'papers', pencil: 'HB', weight: 0.7 }),
  );
}
