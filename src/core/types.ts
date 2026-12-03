export type Pt = [number, number];
export type Kind = 'rect' | 'ellipse' | 'polygon' | 'star' | 'heart' | 'text' | 'braille' | 'path';
/** Figuras que se crean directamente desde la paleta */
export type BasicKind = Exclude<Kind, 'path'>;
export type Mode = 'laser' | 'print';
/** Tipos de letra de los textos. El primero es el de siempre: un texto sin `font` usa ese. */
export const FONTS = ['round', 'story', 'plain'] as const;
export type FontId = (typeof FONTS)[number];
/** Cómo termina por arriba una pieza al imprimirla en 3D: plana, en punta (cono, pirámide) o redonda (cúpula). */
export const TOPS = ['flat', 'point', 'round'] as const;
export type Top = (typeof TOPS)[number];

/** Encaje de una figura (ver core/joints.ts). */
export interface Joint {
  type: 'tab' | 'slot' | 'notch' | 'socket';
  /** Ancho de la pestaña (mm) */
  w: number;
  /** Posición a lo largo del borde, desde el centro (mm) */
  x: number;
  /** Profundidad de la ranura de un pie cruzado (mm) */
  d: number;
  /** Pieza para la que se creó esta ranura o este pie */
  of?: string;
}

/** Una figura del diseño. Todas las medidas están en milímetros reales. */
export interface Shape {
  id: string;
  kind: Kind;
  /** Centro de la figura */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Giro en grados */
  rot: number;
  /** Si es un agujero, se resta de todas las figuras sólidas */
  hole: boolean;
  /** Altura al imprimir en 3D (mm) */
  height: number;
  /** Cómo termina por arriba al imprimir en 3D; si falta, plana. En láser no cambia nada. */
  top?: Top;
  /** Qué hace el láser con esta figura */
  laser: 'cut' | 'engrave';
  text?: string;
  /** Tipo de letra del texto; si falta, la redonda (`FONTS[0]`) */
  font?: FontId;
  /** Lados (polígono) o puntas (estrella) */
  sides?: number;
  /** Radio de las esquinas redondeadas (rectángulo) */
  radius?: number;
  /** Contornos de un dibujo libre, forma de biblioteca o archivo importado, en una caja de -0,5 a 0,5 */
  pts?: Pt[][];
  joint?: Joint;
  /** Espejo: la figura se dibuja volteada de lado a lado (antes de girarla) */
  flip?: boolean;
  /**
   * Hundido (mm): en 3D la figura no se suma, sino que rebaja la pieza esa profundidad desde arriba.
   * En láser una figura hundida es, sencillamente, una figura grabada.
   */
  sunk?: number;
}

export interface Doc {
  version: 1;
  mode: Mode;
  shapes: Shape[];
  /** Volumen útil de la impresora 3D (mm) */
  printer: { w: number; d: number; h: number };
  /** Área de trabajo de la cortadora láser (mm) */
  laser: { w: number; d: number };
  /** Color de la pieza en la vista 3D */
  color: string;
  /** Grosor del material con el que se hacen los encajes (mm) */
  thickness: number;
  /** Holgura extra de las ranuras (mm): positiva = más floja, negativa = más prieta */
  fit: number;
  /**
   * Ancho del corte del láser (mm). El rayo se come material a los dos lados de la línea, así que una pieza
   * dibujada de 50 mm sale de 50 menos este ancho. Con este dato, la línea de corte se desplaza medio ancho
   * hacia fuera (y hacia dentro en los agujeros) y la pieza sale con la medida del diseño.
   */
  kerf: number;
  /**
   * Lo que engorda la impresora 3D (mm): una pieza de 10 mm que sale de 10,2 engorda 0,2. Con este dato
   * el contorno se encoge la mitad por cada lado y los agujeros se agrandan lo mismo.
   */
  grow: number;
}

export const DEFAULT_PRINTER = { w: 220, d: 220, h: 250 };
export const DEFAULT_LASER = { w: 500, d: 390 };

export function emptyDoc(mode: Mode = 'print'): Doc {
  return {
    version: 1,
    mode,
    shapes: [],
    printer: { ...DEFAULT_PRINTER },
    laser: { ...DEFAULT_LASER },
    color: '#3b82f6',
    thickness: 3,
    fit: 0,
    kerf: 0,
    grow: 0,
  };
}

export function bed(doc: Doc): { w: number; d: number } {
  return doc.mode === 'print' ? doc.printer : doc.laser;
}
