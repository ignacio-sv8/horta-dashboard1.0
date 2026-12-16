import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { clp, fecha, numero } from '../../../../shared/formato';
import type { Columna, Informe } from '../informes';
import type { Encabezado } from './tipos';

const ANCHO = 842;
const ALTO = 595;
const MARGEN = 28;
const MAXIMO_FILAS = 3000;

/** Las fuentes estándar de PDF solo cubren WinAnsi: se sustituye lo que no se puede representar. */
const limpiar = (s: string): string =>
  s
    .replaceAll('−', '-')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^ -~ -ÿ–—‘’“”•…]/g, '?');

function ajustar(texto: string, fuente: PDFFont, tamano: number, ancho: number): string {
  if (fuente.widthOfTextAtSize(texto, tamano) <= ancho) return texto;
  let t = texto;
  while (t.length > 1 && fuente.widthOfTextAtSize(`${t}…`, tamano) > ancho) t = t.slice(0, -1);
  return `${t}…`;
}

function valor(c: Columna, v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  if (c.tipo === 'clp') return clp(v as number);
  if (c.tipo === 'numero') return numero(v as number);
  if (c.tipo === 'fecha') return fecha(String(v));
  return String(v);
}

export async function generarPdf(informe: Informe, encabezado: Encabezado): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle(limpiar(encabezado.titulo));
  doc.setProducer('HORTA IA');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const columnas = informe.columnas;
  const tamano = columnas.length > 11 ? 6.2 : 7.5;
  const filas = informe.filas.slice(0, MAXIMO_FILAS);

  const pesos = columnas.map((c) => {
    const largos = filas.slice(0, 200).map((f) => valor(c, f[c.clave]).length);
    return Math.min(Math.max(c.titulo.length * 0.9, ...largos, 6), 28);
  });
  const total = pesos.reduce((a, b) => a + b, 0);
  const anchos = pesos.map((p) => (p / total) * (ANCHO - 2 * MARGEN));

  let pagina!: PDFPage;
  let y = 0;
  const escribir = (t: string, x: number, fuente = normal, s = tamano, color = rgb(0.1, 0.1, 0.1)) =>
    pagina.drawText(limpiar(t), { x, y, size: s, font: fuente, color });
  const fila = (valores: string[], fuente: PDFFont) => {
    let x = MARGEN;
    valores.forEach((v, i) => {
      const ancho = anchos[i]!;
      const t = ajustar(limpiar(v), fuente, tamano, ancho - 4);
      const derecha = columnas[i]!.tipo === 'clp' || columnas[i]!.tipo === 'numero';
      pagina.drawText(t, {
        x: derecha ? x + ancho - 2 - fuente.widthOfTextAtSize(t, tamano) : x + 2,
        y,
        size: tamano,
        font: fuente,
        color: rgb(0.1, 0.1, 0.1),
      });
      x += ancho;
    });
    y -= tamano + 5;
  };
  const cabeceraTabla = () => {
    pagina.drawRectangle({
      x: MARGEN,
      y: y - 3.5,
      width: ANCHO - 2 * MARGEN,
      height: tamano + 7,
      color: rgb(0.89, 0.91, 0.94),
    });
    fila(
      columnas.map((c) => c.titulo),
      negrita,
    );
  };
  const nuevaPagina = () => {
    pagina = doc.addPage([ANCHO, ALTO]);
    y = ALTO - MARGEN - 12;
  };

  nuevaPagina();
  escribir(`HORTA IA · ${encabezado.titulo}`, MARGEN, negrita, 14, rgb(0.04, 0.1, 0.2));
  y -= 18;
  for (const linea of [
    `Generado: ${encabezado.generado} por ${encabezado.usuario}`,
    `Período: ${encabezado.periodo}`,
    `Filtros: ${encabezado.filtros}`,
    ...informe.notas,
  ]) {
    escribir(ajustar(limpiar(linea), normal, 8, ANCHO - 2 * MARGEN), MARGEN, normal, 8);
    y -= 11;
  }
  y -= 8;
  cabeceraTabla();
  for (const f of filas) {
    if (y < MARGEN + 24) {
      nuevaPagina();
      cabeceraTabla();
    }
    fila(
      columnas.map((c) => valor(c, f[c.clave])),
      normal,
    );
  }
  if (y < MARGEN + 36) {
    nuevaPagina();
    cabeceraTabla();
  }
  pagina.drawLine({
    start: { x: MARGEN, y: y + tamano + 1 },
    end: { x: ANCHO - MARGEN, y: y + tamano + 1 },
    thickness: 0.8,
  });
  y -= 2;
  fila(
    columnas.map((c, i) =>
      c.clave in informe.totales ? valor(c, informe.totales[c.clave]) : i === 0 ? 'TOTALES' : '',
    ),
    negrita,
  );
  if (informe.filas.length > filas.length) {
    escribir(
      `Se muestran ${filas.length} de ${informe.filas.length} filas. Use Excel o CSV para el detalle completo.`,
      MARGEN,
      negrita,
      8,
    );
  }
  const paginas = doc.getPages();
  paginas.forEach((p, i) =>
    p.drawText(`Página ${i + 1} de ${paginas.length}`, {
      x: ANCHO - MARGEN - 70,
      y: 14,
      size: 7,
      font: normal,
    }),
  );
  return Buffer.from(await doc.save());
}
