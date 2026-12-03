import type { LaserResult, SolidResult } from './engine';
import type { Doc } from './types';

export type CheckLevel = 'ok' | 'warn' | 'stop';
export interface Check { level: CheckLevel; key: string; vars?: Record<string, string | number> }

/** Avisos propios de los encajes. */
function checkJoints(doc: Doc): Check[] {
  const out: Check[] = [];
  const tabs = doc.shapes.filter((s) => s.joint?.type === 'tab');
  const orphans = tabs.filter((p) => !doc.shapes.some((s) => s.joint?.type === 'socket' && s.joint.of === p.id)).length;
  if (orphans) out.push({ level: 'warn', key: 'check.noSocket', vars: { n: orphans } });
  if (doc.mode === 'print' && doc.shapes.some((s) => s.joint && s.joint.type !== 'socket' && !s.hole && Math.abs(s.height - doc.thickness) > 0.05))
    out.push({ level: 'warn', key: 'check.jointHeight', vars: { t: String(doc.thickness).replace('.', ',') } });
  return out;
}

const THIN_LIMIT = 1.5; // mm² de zona fina a partir de los cuales avisamos

/** Revisa el diseño antes de fabricar, como lo haría un adulto mirando por encima del hombro. */
export function checkLaser(doc: Doc, r: LaserResult): Check[] {
  const out: Check[] = [];
  if (!r.box) return [{ level: 'stop', key: 'check.empty' }];
  const w = r.box.x1 - r.box.x0, h = r.box.y1 - r.box.y0;
  if (w > doc.laser.w || h > doc.laser.d)
    out.push({ level: 'stop', key: 'check.tooBigLaser', vars: { w: doc.laser.w, d: doc.laser.d } });
  if (!r.cut.length) out.push({ level: 'warn', key: 'check.noCut' });
  if (r.thin > THIN_LIMIT) out.push({ level: 'warn', key: 'check.thinLaser' });
  if (r.hidden) out.push({ level: 'warn', key: 'check.hiddenLaser' });
  if (r.islands) out.push({ level: 'warn', key: 'check.islands', vars: { n: r.islands } });
  if (r.lost) out.push({ level: 'warn', key: 'check.kerfLost', vars: { k: String(doc.kerf).replace('.', ',') } });
  // El láser solo puede dibujar los puntos: quien lee con el dedo no los nota.
  if (doc.shapes.some((s) => s.kind === 'braille')) out.push({ level: 'warn', key: 'check.brailleLaser' });
  out.push(...checkJoints(doc));
  if (!out.length) out.push({ level: 'ok', key: 'check.ok' });
  return out;
}

export function checkSolid(doc: Doc, r: SolidResult | null): Check[] {
  const out: Check[] = [];
  if (!r) return [{ level: 'stop', key: 'check.empty' }];
  const [w, d, h] = r.size;
  if (w > doc.printer.w || d > doc.printer.d)
    out.push({ level: 'stop', key: 'check.tooBigPrint', vars: { w: doc.printer.w, d: doc.printer.d } });
  if (h > doc.printer.h) out.push({ level: 'stop', key: 'check.tooTall', vars: { h: doc.printer.h } });
  // Con encajes es normal que haya varias piezas: se montan después.
  if (r.pieces > 1 && !doc.shapes.some((s) => s.joint)) out.push({ level: 'warn', key: 'check.loose', vars: { n: r.pieces } });
  if (r.minHeight < 0.6) out.push({ level: 'warn', key: 'check.tooFlat' });
  if (r.thin > THIN_LIMIT) out.push({ level: 'warn', key: 'check.thinPrint' });
  if (r.hidden) out.push({ level: 'warn', key: 'check.hiddenPrint' });
  if (r.brailleLoose) out.push({ level: 'warn', key: 'check.brailleNoBase', vars: { n: r.brailleLoose } });
  out.push(...checkJoints(doc));
  if (!out.length) out.push({ level: 'ok', key: 'check.ok' });
  return out;
}
