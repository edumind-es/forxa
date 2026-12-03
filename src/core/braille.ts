import type { Pt } from './types';

/**
 * Braille en castellano y gallego (braille integral, sin abreviar).
 *
 * Medidas (mm): Documento técnico B 1 de la Comisión Braille Española, «Parámetros dimensionales del braille»,
 * versión 2 (2024). No se cambian de tamaño: fuera de estas medidas el braille deja de leerse con el dedo.
 *   a, b = entre centros de puntos de la misma celda · c = entre celdas · d = entre líneas
 *   e = diámetro de la base del punto · f = altura del punto (se recomienda entre 0,2 y 0,5)
 * Signos: Documento técnico B 2, «Signografía básica de las lenguas cooficiales españolas», versión 3 (2023).
 */
export const BRAILLE = { a: 2.5, b: 2.5, c: 6, d: 10, e: 1.5, f: 0.5 } as const;

export interface BrailleCell {
  /** Puntos en relieve de la celda, del 1 al 6 (1-2-3 bajan por la izquierda, 4-5-6 por la derecha) */
  dots: number[];
  /** Lo que representa, para enseñarlo debajo de la celda */
  label: string;
  /** Signos que no son una letra: mayúscula, número, y el que separa un número de una letra */
  mark?: 'cap' | 'num' | 'low';
}

const cell = (dots: string): number[] => [...dots].map(Number);

const LETTERS: Record<string, string> = {
  a: '1', b: '12', c: '14', d: '145', e: '15', f: '124', g: '1245', h: '125', i: '24', j: '245',
  k: '13', l: '123', m: '134', n: '1345', ñ: '12456', o: '135', p: '1234', q: '12345', r: '1235', s: '234',
  t: '2345', u: '136', v: '1236', w: '2456', x: '1346', y: '13456', z: '1356',
  á: '12356', é: '2346', í: '34', ó: '346', ú: '23456', ü: '1256', ç: '12346',
};
/** Las cifras son las diez primeras letras detrás del signo de número. */
const DIGITS = '1234567890';
const DIGIT_LETTERS = 'abcdefghij';
/** Signos de puntuación y auxiliares; algunos ocupan más de una celda. */
const SIGNS: Record<string, string[]> = {
  '.': ['3'], ',': ['2'], ';': ['23'], ':': ['25'],
  '¿': ['26'], '?': ['26'], '¡': ['235'], '!': ['235'],
  '"': ['236'], '«': ['236'], '»': ['236'], '“': ['236'], '”': ['236'],
  '(': ['126'], ')': ['345'],
  '-': ['36'], '–': ['36'], '—': ['36', '36'],
  "'": ['3'], '’': ['3'], '…': ['3', '3', '3'],
  '/': ['6', '2'], '*': ['35'], '@': ['5'], '€': ['456', '15'],
};
const CAP = '46', NUM = '3456', LOW = '5';

const isLetter = (ch: string) => ch.toLowerCase() in LETTERS;
const isUpper = (ch: string) => isLetter(ch) && ch !== ch.toLowerCase();
const isDigit = (ch: string) => ch.length === 1 && DIGITS.includes(ch);

/**
 * Pasa un texto corriente a celdas braille. Los signos que no sabe escribir no se ponen y se devuelven
 * en `unknown` para avisar.
 */
export function toBraille(text: string): { cells: BrailleCell[]; unknown: string[] } {
  const chars = [...text.normalize('NFC')];
  const cells: BrailleCell[] = [];
  const unknown: string[] = [];
  // `digits`: el signo de número sigue valiendo. `numeric`: seguimos dentro de una expresión con números.
  let digits = false, numeric = false;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (/\s/.test(ch)) {
      cells.push({ dots: [], label: ' ' });
      digits = numeric = false;
    } else if (isDigit(ch)) {
      if (!digits) cells.push({ dots: cell(NUM), label: '#', mark: 'num' });
      cells.push({ dots: cell(LETTERS[DIGIT_LETTERS[DIGITS.indexOf(ch)]]), label: ch });
      digits = numeric = true;
    } else if (digits && (ch === '.' || ch === ',') && isDigit(chars[i + 1] ?? '')) {
      // Dentro de un número: punto 3 para separar millares, punto 2 para los decimales.
      cells.push({ dots: cell(ch === '.' ? '3' : '2'), label: ch });
    } else if (isLetter(ch)) {
      const lower = ch.toLowerCase();
      if (isUpper(ch)) {
        // Palabra entera en mayúsculas (una sigla): dos signos de mayúscula al empezar y ninguno más.
        let a = i, b = i;
        while (a > 0 && isLetter(chars[a - 1])) a--;
        while (b < chars.length - 1 && isLetter(chars[b + 1])) b++;
        const word = chars.slice(a, b + 1);
        const allCaps = word.length > 1 && word.every(isUpper);
        if (allCaps) {
          if (i === a) cells.push({ dots: cell(CAP), label: '', mark: 'cap' }, { dots: cell(CAP), label: '', mark: 'cap' });
        } else cells.push({ dots: cell(CAP), label: '', mark: 'cap' });
      } else if (numeric && DIGIT_LETTERS.includes(lower)) {
        // Una letra de la «a» a la «j» pegada a un número se leería como cifra: el punto 5 lo evita.
        cells.push({ dots: cell(LOW), label: '', mark: 'low' });
      }
      cells.push({ dots: cell(LETTERS[lower]), label: ch });
      digits = false;
    } else if (ch in SIGNS) {
      for (const d of SIGNS[ch]) cells.push({ dots: cell(d), label: ch });
      digits = numeric = false;
    } else {
      if (!unknown.includes(ch)) unknown.push(ch);
      digits = numeric = false;
    }
  }
  return { cells, unknown };
}

/** Los mismos signos con los caracteres braille de Unicode (para pruebas y para lectores de pantalla). */
export function brailleUnicode(text: string): string {
  return toBraille(text).cells.map((c) => String.fromCharCode(0x2800 + c.dots.reduce((n, d) => n | (1 << (d - 1)), 0))).join('');
}

/** Dónde cae el punto `dot` (1 a 6) de la celda número `index`, con el punto 1 de la primera celda en el origen. */
export function dotPosition(index: number, dot: number): Pt {
  return [index * BRAILLE.c + (dot > 3 ? BRAILLE.a : 0), ((dot - 1) % 3) * BRAILLE.b];
}

/** Caja que ocupa una línea de `n` celdas, contando el grosor de los puntos (mm). */
export function brailleSize(n: number): { w: number; h: number } {
  return { w: Math.max(0, n - 1) * BRAILLE.c + BRAILLE.a + BRAILLE.e, h: 2 * BRAILLE.b + BRAILLE.e };
}

/** Centros de los puntos de un texto, con la línea centrada en el origen (mm, eje Y hacia abajo). */
export function brailleDots(text: string): Pt[] {
  const { cells } = toBraille(text);
  const cx = (Math.max(0, cells.length - 1) * BRAILLE.c + BRAILLE.a) / 2, cy = BRAILLE.b;
  return cells.flatMap((c, i) => c.dots.map((d) => { const [x, y] = dotPosition(i, d); return [x - cx, y - cy] as Pt; }));
}
