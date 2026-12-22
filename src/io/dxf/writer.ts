import { radToDeg } from '../../geometry/angle';
import { bboxOfShape, bboxUnion, EMPTY_BBOX, isEmptyBBox } from '../../geometry/bbox';
import { dimensionGeometry, dimensionLineEnds, DIM_STYLE } from '../../geometry/dimension';
import type { DimensionShape } from '../../geometry/shapes';
import type { DocumentSnapshot } from '../../model/document';
import type { Entity, LayerId } from '../../model/entities';
import { DEFAULT_LAYER_ID, type Layer } from '../../model/layer';
import { DxfBuilder, dxfText, dxfUnicodeText } from './tokens';

/** R12 layer names: at most 31 characters of A–Z, 0–9, _, $, -. */
const LAYER_NAME_MAX = 31;
/** Style of TEXT entities: the default txt font of AutoCAD has no letters with diacritics. */
const TEXT_STYLE = 'WEBCAD';

/**
 * Maps layer names to R12-safe names: diacritics removed, upper case, other characters → "_",
 * unique (case-insensitive) with a numeric suffix when needed. Layer 0 stays "0".
 */
export function dxfLayerNames(layers: readonly Layer[]): Map<LayerId, string> {
  const out = new Map<LayerId, string>();
  const used = new Set<string>(['0']);
  for (const l of layers) {
    if (l.id === DEFAULT_LAYER_ID) {
      out.set(l.id, '0');
      continue;
    }
    const base =
      l.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9_$-]/g, '_')
        .slice(0, LAYER_NAME_MAX) || 'LAYER';
    let name = base;
    for (let i = 2; used.has(name); i++) {
      const suffix = `_${i}`;
      name = base.slice(0, LAYER_NAME_MAX - suffix.length) + suffix;
    }
    used.add(name);
    out.set(l.id, name);
  }
  return out;
}

const DIM_TYPE_CODE: Readonly<Record<DimensionShape['dimType'], number>> = {
  linear: 0,
  aligned: 1,
  diameter: 3,
  radius: 4,
};

function table(b: DxfBuilder, name: string, count: number, entries: () => void): void {
  b.pair(0, 'TABLE').pair(2, name).pair(70, count);
  entries();
  b.pair(0, 'ENDTAB');
}

/**
 * Writes a drawing as ASCII DXF R12 (AC1009). Polylines become POLYLINE/VERTEX/SEQEND; every
 * dimension becomes a DIMENSION entity referencing an anonymous block *Dn with its drawn geometry.
 */
export function writeDxf(doc: DocumentSnapshot): string {
  const names = dxfLayerNames(doc.layers);
  const layerName = (id: LayerId) => names.get(id) ?? '0';
  let ext = EMPTY_BBOX;
  for (const e of doc.entities) ext = bboxUnion(ext, bboxOfShape(e));
  if (isEmptyBBox(ext)) ext = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const dims = doc.entities.filter((e): e is Extract<Entity, { kind: 'dimension' }> => e.kind === 'dimension');
  const blockName = new Map(dims.map((d, i) => [d.id, `*D${i + 1}`]));

  const b = new DxfBuilder();
  // ---- HEADER ----
  b.pair(0, 'SECTION').pair(2, 'HEADER');
  b.pair(9, '$ACADVER').pair(1, 'AC1009');
  b.pair(9, '$INSBASE').point(10, { x: 0, y: 0 });
  b.pair(9, '$EXTMIN').point(10, { x: ext.minX, y: ext.minY });
  b.pair(9, '$EXTMAX').point(10, { x: ext.maxX, y: ext.maxY });
  b.pair(9, '$LIMMIN').pair(10, 0).pair(20, 0);
  b.pair(9, '$LIMMAX').pair(10, 420).pair(20, 297);
  b.pair(9, '$LUNITS').pair(70, 2);
  b.pair(9, '$LUPREC').pair(70, 4);
  b.pair(9, '$DIMSCALE').pair(40, 1);
  b.pair(9, '$DIMASZ').pair(40, DIM_STYLE.arrowSize);
  b.pair(9, '$DIMEXO').pair(40, DIM_STYLE.extOffset);
  b.pair(9, '$DIMEXE').pair(40, DIM_STYLE.extBeyond);
  b.pair(9, '$DIMTXT').pair(40, DIM_STYLE.textHeight);
  b.pair(9, '$DIMCEN').pair(40, DIM_STYLE.arrowSize);
  b.pair(9, '$DIMGAP').pair(40, DIM_STYLE.textGap);
  b.pair(9, '$DIMTAD').pair(70, 1);
  b.pair(9, '$DIMTIH').pair(70, 0);
  b.pair(9, '$DIMTOH').pair(70, 0);
  b.pair(0, 'ENDSEC');

  // ---- TABLES ----
  b.pair(0, 'SECTION').pair(2, 'TABLES');
  const w = Math.max(ext.maxX - ext.minX, 1);
  const h = Math.max(ext.maxY - ext.minY, 1);
  table(b, 'VPORT', 1, () => {
    b.pair(0, 'VPORT').pair(2, '*ACTIVE').pair(70, 0);
    b.pair(10, 0).pair(20, 0).pair(11, 1).pair(21, 1);
    b.pair(12, (ext.minX + ext.maxX) / 2).pair(22, (ext.minY + ext.maxY) / 2);
    b.pair(13, 0).pair(23, 0).pair(14, 1).pair(24, 1).pair(15, 10).pair(25, 10);
    b.pair(16, 0).pair(26, 0).pair(36, 1).pair(17, 0).pair(27, 0).pair(37, 0);
    b.pair(40, Math.max(h, w / 1.5) * 1.1).pair(41, 1.5).pair(42, 50).pair(43, 0).pair(44, 0);
    b.pair(50, 0).pair(51, 0).pair(71, 0).pair(72, 100).pair(73, 1).pair(74, 3);
    b.pair(75, 0).pair(76, 0).pair(77, 0).pair(78, 0);
  });
  table(b, 'LTYPE', 1, () => {
    b.pair(0, 'LTYPE').pair(2, 'CONTINUOUS').pair(70, 0).pair(3, 'Solid line').pair(72, 65).pair(73, 0).pair(40, 0);
  });
  table(b, 'LAYER', doc.layers.length, () => {
    for (const l of doc.layers) {
      b.pair(0, 'LAYER').pair(2, layerName(l.id)).pair(70, l.locked ? 4 : 0);
      // A negative color number marks a layer that is turned off.
      b.pair(62, l.visible ? l.color : -l.color).pair(6, 'CONTINUOUS');
    }
  });
  table(b, 'STYLE', 2, () => {
    b.pair(0, 'STYLE').pair(2, 'STANDARD').pair(70, 0).pair(40, 0).pair(41, 1).pair(50, 0).pair(71, 0);
    b.pair(42, DIM_STYLE.textHeight).pair(3, 'txt').pair(4, '');
    b.pair(0, 'STYLE').pair(2, TEXT_STYLE).pair(70, 0).pair(40, 0).pair(41, 1).pair(50, 0).pair(71, 0);
    b.pair(42, DIM_STYLE.textHeight).pair(3, 'arial.ttf').pair(4, '');
  });
  table(b, 'VIEW', 0, () => {});
  table(b, 'UCS', 0, () => {});
  table(b, 'APPID', 1, () => {
    b.pair(0, 'APPID').pair(2, 'ACAD').pair(70, 0);
  });
  table(b, 'DIMSTYLE', 1, () => {
    b.pair(0, 'DIMSTYLE').pair(2, 'STANDARD').pair(70, 0);
    b.pair(3, '').pair(4, '').pair(5, '').pair(6, '').pair(7, '');
    b.pair(40, 1).pair(41, DIM_STYLE.arrowSize).pair(42, DIM_STYLE.extOffset).pair(43, 3.75);
    b.pair(44, DIM_STYLE.extBeyond).pair(45, 0).pair(46, 0).pair(47, 0).pair(48, 0);
    b.pair(140, DIM_STYLE.textHeight).pair(141, DIM_STYLE.arrowSize).pair(142, 0).pair(143, 25.4);
    b.pair(144, 1).pair(145, 0).pair(146, 1).pair(147, DIM_STYLE.textGap);
    b.pair(71, 0).pair(72, 0).pair(73, 0).pair(74, 0).pair(75, 0).pair(76, 0).pair(77, 1).pair(78, 0);
    b.pair(170, 0).pair(171, 2).pair(172, 0).pair(173, 0).pair(174, 0).pair(175, 0);
    b.pair(176, 0).pair(177, 0).pair(178, 0);
  });
  b.pair(0, 'ENDSEC');

  // ---- BLOCKS: drawn geometry of each dimension (entities on layer 0, color BYBLOCK) ----
  b.pair(0, 'SECTION').pair(2, 'BLOCKS');
  for (const d of dims) {
    const name = blockName.get(d.id)!;
    const g = dimensionGeometry(d);
    b.pair(0, 'BLOCK').pair(8, '0').pair(2, name).pair(70, 1).point(10, { x: 0, y: 0 }).pair(3, name);
    for (const l of g.lines) b.pair(0, 'LINE').pair(8, '0').pair(62, 0).point(10, l.p1).point(11, l.p2);
    for (const [t, p, q] of g.arrows) {
      // SOLID corners 3 and 4 coincide for a triangle.
      b.pair(0, 'SOLID').pair(8, '0').pair(62, 0).point(10, t!).point(11, p!).point(12, q!).point(13, q!);
    }
    b.pair(0, 'TEXT').pair(8, '0').pair(62, 0).point(10, g.text.pos).pair(40, g.text.height);
    b.pair(1, dxfText(g.text.value)).pair(50, radToDeg(g.text.angle)).pair(72, 4).point(11, g.text.pos);
    b.pair(0, 'ENDBLK').pair(8, '0');
  }
  b.pair(0, 'ENDSEC');

  // ---- ENTITIES ----
  b.pair(0, 'SECTION').pair(2, 'ENTITIES');
  for (const e of doc.entities) {
    const layer = layerName(e.layerId);
    switch (e.kind) {
      case 'line':
        b.pair(0, 'LINE').pair(8, layer).point(10, e.p1).point(11, e.p2);
        break;
      case 'circle':
        b.pair(0, 'CIRCLE').pair(8, layer).point(10, e.center).pair(40, e.r);
        break;
      case 'arc':
        b.pair(0, 'ARC').pair(8, layer).point(10, e.center).pair(40, e.r);
        b.pair(50, radToDeg(e.start)).pair(51, radToDeg(e.end));
        break;
      case 'polyline':
        b.pair(0, 'POLYLINE').pair(8, layer).pair(66, 1).point(10, { x: 0, y: 0 }).pair(70, e.closed ? 1 : 0);
        for (const v of e.vertices) {
          b.pair(0, 'VERTEX').pair(8, layer).point(10, v);
          if (v.bulge !== 0) b.pair(42, v.bulge);
          b.pair(70, 0);
        }
        b.pair(0, 'SEQEND').pair(8, layer);
        break;
      case 'text':
        b.pair(0, 'TEXT').pair(8, layer).point(10, e.pos).pair(40, e.height);
        b.pair(1, dxfUnicodeText(e.value)).pair(50, radToDeg(e.angle)).pair(7, TEXT_STYLE);
        break;
      case 'dimension': {
        const g = dimensionGeometry(e);
        b.pair(0, 'DIMENSION').pair(8, layer).pair(2, blockName.get(e.id)!).pair(3, 'STANDARD');
        if (e.dimType === 'linear' || e.dimType === 'aligned') {
          b.point(10, dimensionLineEnds(e).d2).point(11, g.text.pos).pair(70, DIM_TYPE_CODE[e.dimType]);
          // R12 has no decimal-separator setting: the text with a decimal comma is written explicitly.
          b.pair(1, dxfText(g.text.value)).point(13, e.p1).point(14, e.p2);
          if (e.dimType === 'linear') b.pair(50, radToDeg(e.rotation));
        } else {
          b.point(10, e.p1).point(11, g.text.pos).pair(70, DIM_TYPE_CODE[e.dimType]);
          b.pair(1, dxfText(g.text.value)).point(15, e.p2).pair(40, 0);
        }
        break;
      }
    }
  }
  b.pair(0, 'ENDSEC');
  b.pair(0, 'EOF');
  return b.toString();
}
