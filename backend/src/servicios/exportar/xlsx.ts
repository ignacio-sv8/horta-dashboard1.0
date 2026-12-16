import type { Informe } from '../informes';
import { pareceFormula } from './seguro';
import type { Encabezado } from './tipos';
import { crearZip } from './zip';

const xml = (s: string): string =>
  s
    // Caracteres no permitidos en XML 1.0
    .replace(/[^\t\n\r -퟿-�\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const letra = (i: number): string =>
  (i >= 26 ? letra(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

// Índices de estilo (cellXfs)
const ESTILO = {
  normal: 0,
  titulo: 1,
  cabecera: 2,
  clp: 3,
  numero: 4,
  fecha: 5,
  textoSeguro: 6,
  totalClp: 7,
  totalNumero: 8,
};

type Celda = { v: string | number | null; s?: number; tipo?: 'fecha' };

/** Los textos se escriben siempre como cadenas literales: nunca se generan fórmulas. */
function celda(c: Celda, ref: string): string {
  if (c.v === null || c.v === undefined || c.v === '') return '';
  if (c.tipo === 'fecha' && typeof c.v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.v)) {
    const serie = Math.round((Date.parse(`${c.v}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);
    return `<c r="${ref}" s="${ESTILO.fecha}"><v>${serie}</v></c>`;
  }
  if (typeof c.v === 'number') return `<c r="${ref}" s="${c.s ?? 0}"><v>${c.v}</v></c>`;
  const estilo = pareceFormula(c.v) ? ESTILO.textoSeguro : (c.s ?? 0);
  return `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${xml(c.v.slice(0, 32000))}</t></is></c>`;
}

export function generarXlsx(informe: Informe, encabezado: Encabezado): Buffer {
  const filas: Celda[][] = [
    [{ v: encabezado.titulo, s: ESTILO.titulo }],
    [{ v: 'Generado' }, { v: encabezado.generado }],
    [{ v: 'Generado por' }, { v: encabezado.usuario }],
    [{ v: 'Período' }, { v: encabezado.periodo }],
    [{ v: 'Filtros' }, { v: encabezado.filtros }],
    ...informe.notas.map((n): Celda[] => [{ v: 'Nota' }, { v: n }]),
    [],
  ];
  const filaCabecera = filas.length + 1;
  filas.push(informe.columnas.map((c) => ({ v: c.titulo, s: ESTILO.cabecera })));
  for (const f of informe.filas) {
    filas.push(
      informe.columnas.map((c) => ({
        v: f[c.clave] ?? null,
        s: c.tipo === 'clp' ? ESTILO.clp : c.tipo === 'numero' ? ESTILO.numero : ESTILO.normal,
        ...(c.tipo === 'fecha' ? { tipo: 'fecha' as const } : {}),
      })),
    );
  }
  filas.push(
    informe.columnas.map((c, i) => ({
      v: informe.totales[c.clave] ?? (i === 0 ? 'TOTALES' : null),
      s: c.tipo === 'clp' ? ESTILO.totalClp : c.tipo === 'numero' ? ESTILO.totalNumero : ESTILO.titulo,
    })),
  );
  const anchos = informe.columnas
    .map((c, i) => {
      const largo = Math.max(
        c.titulo.length,
        ...informe.filas.slice(0, 500).map((f) => String(f[c.clave] ?? '').length),
      );
      return `<col min="${i + 1}" max="${i + 1}" width="${Math.min(Math.max(largo + 3, i === 0 ? 16 : 12), 48)}" customWidth="1"/>`;
    })
    .join('');
  const hoja = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${filaCabecera}" topLeftCell="A${filaCabecera + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${anchos}</cols>
<sheetData>${filas
    .map((f, i) => `<row r="${i + 1}">${f.map((c, j) => celda(c, `${letra(j)}${i + 1}`)).join('')}</row>`)
    .join('')}</sheetData>
<pageSetup orientation="landscape" paperSize="9" fitToHeight="0"/>
</worksheet>`;
  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0;\\-&quot;$&quot;#,##0"/><numFmt numFmtId="165" formatCode="dd\\-mm\\-yyyy"/><numFmt numFmtId="166" formatCode="#,##0"/></numFmts>
<fonts count="3"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B1A33"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" quotePrefix="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="166" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  const cabecera = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return crearZip([
    {
      nombre: '[Content_Types].xml',
      contenido: `${cabecera}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      nombre: '_rels/.rels',
      contenido: `${cabecera}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      nombre: 'xl/workbook.xml',
      contenido: `${cabecera}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="Informe" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      nombre: 'xl/_rels/workbook.xml.rels',
      contenido: `${cabecera}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    },
    { nombre: 'xl/styles.xml', contenido: estilos },
    { nombre: 'xl/worksheets/sheet1.xml', contenido: hoja },
  ]);
}
