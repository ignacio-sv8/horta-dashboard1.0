/** Genera docs/openapi.json, docs/API.md y docs/MATRIZ_ROLES.md a partir del código (fuente única). */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Ruta } from '../backend/src/http/nucleo';
import { rutas } from '../backend/src/rutas';
import {
  LISTA_PERMISOS,
  NOMBRE_ROL,
  PERMISOS,
  PERMISOS_DE_ESCRITURA,
  PERMISOS_JEFE_AREA,
  PERMISOS_POR_ROL,
  ROLES,
} from '../shared/permisos';

const docs = join(import.meta.dirname, '..', 'docs');
type Esquema = Record<string, unknown>;

/** Conversión de los tipos de Zod que usa la API a JSON Schema. Un tipo no previsto detiene la generación. */
function convertir(s: z.ZodTypeAny): Esquema {
  const d = s._def;
  switch (d.typeName as z.ZodFirstPartyTypeKind) {
    case z.ZodFirstPartyTypeKind.ZodString: {
      const r: Esquema = { type: 'string' };
      for (const c of d.checks) {
        if (c.kind === 'min') r.minLength = c.value;
        if (c.kind === 'max') r.maxLength = c.value;
        if (c.kind === 'regex') r.pattern = c.regex.source;
      }
      return r;
    }
    case z.ZodFirstPartyTypeKind.ZodNumber: {
      const r: Esquema = { type: 'number' };
      for (const c of d.checks) {
        if (c.kind === 'int') r.type = 'integer';
        if (c.kind === 'min') r[c.inclusive ? 'minimum' : 'exclusiveMinimum'] = c.value;
        if (c.kind === 'max') r[c.inclusive ? 'maximum' : 'exclusiveMaximum'] = c.value;
      }
      return r;
    }
    case z.ZodFirstPartyTypeKind.ZodBoolean:
      return { type: 'boolean' };
    case z.ZodFirstPartyTypeKind.ZodLiteral:
      return { const: d.value };
    case z.ZodFirstPartyTypeKind.ZodEnum:
      return { type: 'string', enum: d.values };
    case z.ZodFirstPartyTypeKind.ZodArray: {
      const r: Esquema = { type: 'array', items: convertir(d.type) };
      if (d.minLength) r.minItems = d.minLength.value;
      if (d.maxLength) r.maxItems = d.maxLength.value;
      return r;
    }
    case z.ZodFirstPartyTypeKind.ZodNullable:
      return { anyOf: [convertir(d.innerType), { type: 'null' }] };
    case z.ZodFirstPartyTypeKind.ZodOptional:
      return convertir(d.innerType);
    case z.ZodFirstPartyTypeKind.ZodDefault:
      return { ...convertir(d.innerType), default: d.defaultValue() };
    case z.ZodFirstPartyTypeKind.ZodEffects:
      return convertir(d.schema);
    case z.ZodFirstPartyTypeKind.ZodObject: {
      const forma = (s as z.AnyZodObject).shape as Record<string, z.ZodTypeAny>;
      const requeridos = Object.keys(forma).filter((k) => !forma[k]!.isOptional());
      return {
        type: 'object',
        properties: Object.fromEntries(Object.entries(forma).map(([k, v]) => [k, convertir(v)])),
        ...(requeridos.length ? { required: requeridos } : {}),
        ...(d.unknownKeys === 'strict' ? { additionalProperties: false } : {}),
      };
    }
    default:
      throw new Error(`Tipo de Zod sin conversión: ${d.typeName}`);
  }
}

const acceso = (r: Ruta) => r.acceso ?? 'sesion';
const openapiRuta = (r: string) => r.replace(/:([a-zA-Z]+)/g, '{$1}');

const paths: Record<string, Record<string, unknown>> = {};
for (const r of rutas) {
  const parametros: Esquema[] = [...r.ruta.matchAll(/:([a-zA-Z]+)/g)].map((m) => ({
    name: m[1],
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));
  if (r.consulta) {
    const q = convertir(r.consulta) as { properties: Record<string, Esquema>; required?: string[] };
    for (const [name, schema] of Object.entries(q.properties))
      parametros.push({ name, in: 'query', required: false, schema });
  }
  if (r.metodo !== 'GET' && acceso(r) === 'sesion')
    parametros.push({ name: 'X-CSRF-Token', in: 'header', required: true, schema: { type: 'string' } });
  if (r.idempotente)
    parametros.push({
      name: 'Idempotency-Key',
      in: 'header',
      required: true,
      schema: { type: 'string', pattern: '^[A-Za-z0-9_-]{8,100}$' },
    });
  (paths[openapiRuta(r.ruta)] ??= {})[r.metodo.toLowerCase()] = {
    tags: [r.etiqueta],
    summary: r.resumen,
    ...(r.permiso ? { description: `Permiso requerido: ${r.permiso}` } : {}),
    security:
      acceso(r) === 'publico' ? [] : acceso(r) === 'integracion' ? [{ tokenN8n: [] }] : [{ sesion: [] }],
    ...(parametros.length ? { parameters: parametros } : {}),
    ...(r.cuerpo
      ? { requestBody: { required: true, content: { 'application/json': { schema: convertir(r.cuerpo) } } } }
      : {}),
    responses: {
      '200': { description: 'Correcto' },
      ...(acceso(r) !== 'publico'
        ? { '401': { $ref: '#/components/responses/Error' }, '403': { $ref: '#/components/responses/Error' } }
        : {}),
      ...(r.metodo !== 'GET'
        ? {
            '400': { $ref: '#/components/responses/Error' },
            '409': { $ref: '#/components/responses/Error' },
            '422': { $ref: '#/components/responses/Error' },
          }
        : {}),
    },
  };
}
const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'HORTA IA · Gestión de Rendiciones',
    version: '1.0.0',
    description:
      'Generado desde el código con npm run docs:generar. Las respuestas se describen en docs/API.md.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      sesion: { type: 'apiKey', in: 'cookie', name: 'horta_sid' },
      tokenN8n: { type: 'http', scheme: 'bearer' },
    },
    responses: {
      Error: {
        description: 'Error controlado',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                error: {
                  type: 'object',
                  properties: {
                    codigo: { type: 'string' },
                    mensaje: { type: 'string' },
                    detalles: {},
                    correlacionId: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  paths,
};
writeFileSync(join(docs, 'openapi.json'), `${JSON.stringify(openapi, null, 2)}\n`);

const grupos = [...new Set(rutas.map((r) => r.etiqueta))];
const api = [
  '# Inventario de endpoints',
  '',
  '> Archivo generado con `npm run docs:generar`. Esquemas de entrada completos en `openapi.json`.',
  '',
  `Base: \`/api/v1\` · ${rutas.length} endpoints.`,
  '',
  'Convenciones: sesión por cookie `horta_sid`; toda petición que no sea GET exige `X-CSRF-Token`; las operaciones marcadas **I** exigen `Idempotency-Key`; **E** = modifica datos (bloqueada en solo lectura); **F** = requiere módulo financiero.',
  '',
  'Listados: `pagina`, `porPagina` (máx. 200), `orden`, `dir`, `q`; respuesta `{ datos, total, pagina, porPagina, suma? }`. Errores: `{ error: { codigo, mensaje, detalles, correlacionId } }`.',
  '',
  ...grupos.flatMap((g) => [
    `## ${g}`,
    '',
    '| Método | Ruta | Descripción | Permiso | Marcas |',
    '|---|---|---|---|---|',
    ...rutas
      .filter((r) => r.etiqueta === g)
      .map((r) => {
        const permiso =
          acceso(r) === 'publico'
            ? 'público'
            : acceso(r) === 'integracion'
              ? 'token de servicio'
              : (r.permiso ?? 'sesión iniciada');
        const marcas = [r.idempotente ? 'I' : '', r.escritura ? 'E' : '', r.finanzas ? 'F' : '']
          .filter(Boolean)
          .join(' ');
        return `| ${r.metodo} | \`${r.ruta}\` | ${r.resumen} | ${permiso} | ${marcas} |`;
      }),
    '',
  ]),
];
writeFileSync(join(docs, 'API.md'), api.join('\n'));

const matriz = [
  '# Matriz de roles y permisos',
  '',
  '> Archivo generado con `npm run docs:generar` desde `shared/permisos.ts`.',
  '',
  '● incluido por rol · ○ asignable de forma individual · — no asignable',
  '',
  `| Permiso | ${ROLES.map((r) => NOMBRE_ROL[r]).join(' | ')} |`,
  `|---|${ROLES.map(() => ':-:').join('|')}|`,
  ...LISTA_PERMISOS.map(
    (p) =>
      `| ${PERMISOS[p]} (\`${p}\`) | ${ROLES.map((r) => {
        if (PERMISOS_POR_ROL[r].includes(p)) return '●';
        if (r === 'AUDITOR' && PERMISOS_DE_ESCRITURA.includes(p)) return '—';
        if (r === 'JEFE_AREA' && !PERMISOS_JEFE_AREA.includes(p)) return '—';
        return '○';
      }).join(' | ')} |`,
  ),
  '',
  '## Reglas',
  '',
  '- El backend verifica cada permiso; ocultar un botón es solo comodidad de la interfaz.',
  '- Jefe de área: únicamente datos de su área, sin módulos financieros consolidados y sin aprobar gastos salvo asignación expresa.',
  '- Auditor: nunca recibe permisos que modifiquen información.',
  '- Superadministrador: por separación de funciones no aprueba gastos ni registra pagos salvo asignación individual.',
  '',
];
writeFileSync(join(docs, 'MATRIZ_ROLES.md'), matriz.join('\n'));
console.log(`Documentación generada: ${rutas.length} endpoints.`);
