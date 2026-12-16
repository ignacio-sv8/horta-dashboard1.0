import { clp, fecha } from '../../../shared/formato';
import type { Comprobante } from '../../../shared/tipos';

const esc = (s: string): string =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** Imagen generada al vuelo para el modo DEMO, marcada como ficticia. */
export function documentoFicticio(c: Comprobante): Buffer {
  const lineas = [
    c.comercio,
    `RUT ${c.rutEmisor ?? 'ilegible'}`,
    `${c.tipoDocumento} N° ${c.folio ?? 'sin folio'}`,
    `Fecha ${fecha(c.fechaDocumento)}`,
    '--------------------------------',
    ...c.items.map((i) => `${i.cantidad} x ${i.descripcion}   ${clp(i.monto)}`),
    '--------------------------------',
    `TOTAL ${clp(c.monto)}`,
  ];
  const alto = 150 + lineas.length * 24;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="${alto}" viewBox="0 0 420 ${alto}" font-family="monospace">
<rect width="420" height="${alto}" fill="#fffdf7"/>
<rect x="0" y="0" width="420" height="44" fill="#b3122a"/>
<text x="210" y="28" text-anchor="middle" font-size="15" fill="#ffffff" font-weight="bold">DOCUMENTO FICTICIO · DEMO</text>
${lineas.map((l, i) => `<text x="30" y="${86 + i * 24}" font-size="14" fill="#1a1a1a">${esc(l)}</text>`).join('\n')}
<text x="210" y="${alto - 18}" text-anchor="middle" font-size="12" fill="#b3122a">Sin validez tributaria</text>
</svg>`,
    'utf8',
  );
}
