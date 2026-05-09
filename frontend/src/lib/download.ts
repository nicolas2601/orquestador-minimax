/**
 * Helper para descargar archivos generados en cliente.
 *
 * Uso principal: descargar el `derecho_peticion_md` que devuelve el backend
 * como un archivo .md listo para que el ciudadano lo imprima o lo envíe.
 */

/** Saca caracteres no seguros de un nombre de archivo (ASCII básico, sin espacios raros). */
function slugifyForFilename(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // saca diacríticos
    .replace(/[^a-zA-Z0-9-_ ]/g, '') // solo seguros
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60);
}

export interface DownloadDerechoPeticionInput {
  markdown: string;
  entidadNombre: string;
  nit: string;
}

/** Dispara descarga de un archivo .md con el derecho de petición personalizado. */
export function downloadDerechoPeticion({
  markdown,
  entidadNombre,
  nit,
}: DownloadDerechoPeticionInput): void {
  if (typeof window === 'undefined') return;

  const slug = slugifyForFilename(entidadNombre) || `entidad-${nit}`;
  const filename = `derecho-peticion-${slug}.md`;

  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  // Liberar el blob después de un tick para que Safari no aborte.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
