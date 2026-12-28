import { ExternalLink, ShieldCheck } from 'lucide-react';

interface ManifestoViewProps {
  totalBooks: number;
  onOpenVerifier: () => void;
  onOpenBook: (slug: string) => void;
}

const YOUTUBE_CHANNELS = [
  { handle: '@panipsys', href: 'https://www.youtube.com/@panipsys' },
  { handle: '@BoKaPan', href: 'https://www.youtube.com/@BoKaPan' },
  { handle: '@EnkiShrikhan', href: 'https://www.youtube.com/@EnkiShrikhan' },
  { handle: '@HenriWSirkia', href: 'https://www.youtube.com/@HenriWSirkia' },
];

const SOCIAL_LINKS = [
  { label: 'Web principal', text: 'https://sirkia.es', href: 'https://sirkia.es' },
  { label: 'GitHub', text: 'https://github.com/1wise', href: 'https://github.com/1wise' },
  { label: 'X · Henri W. Sirkia', text: 'https://x.com/HenriWSirkia', href: 'https://x.com/HenriWSirkia' },
  { label: 'X · Enki Shrikhan', text: 'https://x.com/EnkiShrikhan', href: 'https://x.com/EnkiShrikhan' },
  { label: 'X · BoKaPan', text: 'https://x.com/BoKaPanCom', href: 'https://x.com/BoKaPanCom' },
  { label: 'X · panipsys', text: 'https://x.com/panipsys', href: 'https://x.com/panipsys' },
  { label: 'Facebook', text: 'https://www.facebook.com/1wise', href: 'https://www.facebook.com/1wise' },
  { label: 'Pinterest', text: 'https://www.pinterest.com/1WiseEs/', href: 'https://www.pinterest.com/1WiseEs/' },
  { label: 'Instagram', text: 'https://www.instagram.com/bokapan.es/', href: 'https://www.instagram.com/bokapan.es/' },
  { label: 'LinkedIn', text: 'https://www.linkedin.com/in/1wise', href: 'https://www.linkedin.com/in/1wise' },
  { label: 'Discord (1wise#2343)', text: 'https://discord.gg/XZx7P8C3', href: 'https://discord.gg/XZx7P8C3' },
  { label: 'Sente online-go', text: 'shrikhan · online-go.com', href: 'https://online-go.com' },
];

export function ManifestoView({ totalBooks, onOpenVerifier, onOpenBook }: ManifestoViewProps) {
  return (
    <article data-testid="page-1-s" className="space-y-8 max-w-[72ch]">
      <header className="space-y-2 pb-6 border-b border-[#E5DFD3] dark:border-[#272B27]">
        <p className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
          Página independiente · /1-s/ · Créditos, concepto y arquitectura
        </p>
        <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
          Alawise : Otra forma de decir cautela
        </h2>
      </header>

      {/* Editorial overview */}
      <section className="reading-prose space-y-4 text-[#292524] dark:text-[#DFDBD2] text-[17px]">
        <p>
          <strong>Alawise</strong> reúne textos clásicos de filosofía, estrategia, derecho antiguo,
          fábulas, poesía y tradición contemplativa en una biblioteca abierta pensada para ser
          explorada con calma.
        </p>
        <p>
          Esta edición estática independiente conserva actualmente{' '}
          <strong>{totalBooks} volúmenes</strong> en lectura continua con escucha integrada,
          verificador de fuentes, editor y taller OpenMinds RAG.
        </p>
      </section>

      {/* Complete restored /1-s/ presentation with clickable links */}
      <section
        aria-label="Presentación completa original de /1-s/"
        className="p-6 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] space-y-5"
      >
        <div className="space-y-1">
          <h3 className="font-display text-xl font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
            Presentación completa, contacto y enlaces (/1-s/)
          </h3>
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
            Restaurada íntegramente a partir de la página original de alawise.es/1-s/ con sus
            enlaces activos para revisión del titular antes de sustituir WordPress.
          </p>
        </div>

        <dl className="divide-y divide-[#E5DFD3] dark:divide-[#272B27] text-sm">
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Titular y autor</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF]">
              Henri W. Sirkia (Arno Henri William Sirkia Zachari)
            </dd>
          </div>

          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Correos electrónicos</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF] space-y-1">
              <div>
                <a href="mailto:panipsys@gmail.com" className="underline hover:text-[#2F4A33] dark:hover:text-[#91BC97]">
                  panipsys@gmail.com
                </a>
              </div>
              <div>
                Empresa:{' '}
                <a href="mailto:a1@1-s.es" className="underline hover:text-[#2F4A33] dark:hover:text-[#91BC97]">
                  a1@1-s.es
                </a>
              </div>
              <div>
                West Block:{' '}
                <a href="mailto:henri@sirkia.es" className="underline hover:text-[#2F4A33] dark:hover:text-[#91BC97]">
                  henri@sirkia.es
                </a>
              </div>
              <div>
                East Block:{' '}
                <a href="mailto:enki@shrikhan.com" className="underline hover:text-[#2F4A33] dark:hover:text-[#91BC97]">
                  enki@shrikhan.com
                </a>
              </div>
            </dd>
          </div>

          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Teléfono (solo texto)</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF]">
              <span className="font-mono text-xs">only txt, no calls: +376 360121 | +34 699 956 259</span>
            </dd>
          </div>

          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Canales de YouTube</dt>
            <dd className="sm:col-span-2 flex flex-wrap gap-2">
              {YOUTUBE_CHANNELS.map((ch) => (
                <a
                  key={ch.handle}
                  href={ch.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-[#1E221E] border border-[#DDD6C8] dark:border-[#313631] text-xs text-[#1C1917] dark:text-[#ECE8DF] hover:border-[#2F4A33] dark:hover:border-[#7CA982]"
                >
                  <span>{ch.handle}</span>
                  <ExternalLink className="w-3 h-3 text-[#78716C]" aria-hidden="true" />
                </a>
              ))}
            </dd>
          </div>

          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Web, redes y Go</dt>
            <dd className="sm:col-span-2 space-y-1.5">
              {SOCIAL_LINKS.map((item) => (
                <div key={item.href} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                  <span className="text-[#57534E] dark:text-[#A8A29E] font-medium">
                    {item.label}:
                  </span>
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#2F4A33] dark:text-[#91BC97] hover:underline break-all"
                  >
                    <span>{item.text}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              ))}
            </dd>
          </div>

          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Direcciones postales</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF] space-y-2 text-xs leading-relaxed">
              <address className="not-italic">
                Henri W. Sirkia<br />
                Carrer Roureda Tapada 14, Edifici El Bon Repòs 5º 1ª<br />
                Santa Coloma, AD500, Principat d&apos;Andorra.
              </address>
              <address className="not-italic">
                Plaça Eugeni Forradelles 5<br />
                Noves de Segre, 25795, Lleida, España.
              </address>
            </dd>
          </div>

          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Contribuciones</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF] space-y-2.5 text-xs">
              <div className="p-3 rounded bg-white dark:bg-[#1B1F1B] border border-[#E5DFD3] dark:border-[#2B302B] space-y-0.5">
                <div className="font-semibold">Banco Santander S. A.</div>
                <div className="font-mono">Swift/BIC: BSCHESMM</div>
                <div>Titular: Arno Henri William Sirkia Zachari</div>
                <div className="font-mono">IBAN: ES71 0049 4823 5125 1009 8379</div>
                <div className="font-mono">Bizum: +34 699 956 259</div>
              </div>
              <div className="p-3 rounded bg-white dark:bg-[#1B1F1B] border border-[#E5DFD3] dark:border-[#2B302B] space-y-0.5">
                <div className="font-semibold">Wise</div>
                <div className="font-mono">Swift/BIC: TRWIBEB1XXX</div>
                <div>Titular: Arno Henri William Sirkia Zachari</div>
                <div className="font-mono">IBAN: BE35 9671 4966 8437</div>
                <div className="text-[11px] text-[#78716C] dark:text-[#9CA39C] pt-1">
                  Enlace original de invitación Wise («Get free transfers with invitation — Click
                  the Logo»): <em>pendiente de comprobación de URL vigente por el titular</em> (no
                  se inventa ningún enlace en la beta estática).
                </div>
              </div>
            </dd>
          </div>

          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Licencia del sitio</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF] text-xs leading-relaxed">
              CopyLeft 2011 · Contenidos editoriales propios publicados bajo licencia Creative
              Commons CC BY-NC-SA 4.0. Las ediciones históricas, traducciones y facsímiles de
              terceros conservan su procedencia y condiciones individuales.
            </dd>
          </div>
        </dl>
      </section>

      {/* Privacy isolation note */}
      <section className="p-4 rounded-md bg-white dark:bg-[#141714] border border-[#DDD6C8] dark:border-[#2C322C] flex items-start gap-2.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
        <ShieldCheck className="w-4 h-4 text-[#2F4A33] dark:text-[#91BC97] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Aislamiento de datos:</strong> Esta página institucional (<code className="font-mono">/1-s/</code>)
          no pertenece a las cuatro formaciones de T42 y está excluida por diseño de cualquier
          índice, corpus, fragmento JSONL o paquete RAG exportado, incluso al seleccionar la
          biblioteca completa.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onOpenVerifier}
          className="px-4 py-2 rounded-md text-sm font-medium bg-[#2F4A33] text-[#FAF8F4] hover:bg-[#243A27] dark:bg-[#7CA982] dark:text-[#111311] transition-colors cursor-pointer"
        >
          Ir al verificador de fuentes
        </button>
        <button
          type="button"
          onClick={() => onOpenBook('el-camino-del-wise')}
          className="px-4 py-2 rounded-md text-sm font-medium border border-[#D8D0C2] dark:border-[#343A34] text-[#1C1917] dark:text-[#ECE8DF] hover:bg-[#F2EEE6] dark:hover:bg-[#1E221E] transition-colors cursor-pointer"
        >
          Leer El Camino Del Wise
        </button>
      </div>
    </article>
  );
}
