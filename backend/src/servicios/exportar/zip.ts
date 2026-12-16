import { crc32, deflateRawSync } from 'node:zlib';

/** ZIP mínimo (deflate, UTF-8) suficiente para contenedores XLSX. */
export function crearZip(archivos: { nombre: string; contenido: string }[]): Buffer {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let desplazamiento = 0;
  for (const a of archivos) {
    const nombre = Buffer.from(a.nombre, 'utf8');
    const datos = Buffer.from(a.contenido, 'utf8');
    const comprimido = deflateRawSync(datos);
    const suma = crc32(datos) >>> 0;
    const comun = Buffer.alloc(26);
    comun.writeUInt16LE(20, 0); // versión necesaria
    comun.writeUInt16LE(0x0800, 2); // nombres UTF-8
    comun.writeUInt16LE(8, 4); // deflate
    comun.writeUInt16LE(0, 6); // hora
    comun.writeUInt16LE(0x21, 8); // fecha 1980-01-01
    comun.writeUInt32LE(suma, 10);
    comun.writeUInt32LE(comprimido.length, 14);
    comun.writeUInt32LE(datos.length, 18);
    comun.writeUInt16LE(nombre.length, 22);
    comun.writeUInt16LE(0, 24);
    const firmaLocal = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    locales.push(firmaLocal, comun, nombre, comprimido);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    comun.copy(central, 6, 0, 26);
    central.writeUInt32LE(desplazamiento, 42);
    centrales.push(central, nombre);
    desplazamiento += 4 + comun.length + nombre.length + comprimido.length;
  }
  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(archivos.length, 8);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, directorio, fin]);
}
