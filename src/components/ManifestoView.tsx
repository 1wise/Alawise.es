interface ManifestoViewProps {
  onOpenVerifier: () => void;
  onOpenBook: (slug: string) => void;
}

export function ManifestoView({ onOpenVerifier, onOpenBook }: ManifestoViewProps) {
  return (
    <article className="space-y-8 max-w-[68ch]">
      <header className="space-y-2 pb-6 border-b border-[#E5DFD3] dark:border-[#272B27]">
        <p className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
          Créditos, concepto y arquitectura · alawise.es/1-s
        </p>
        <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
          Alawise : Otra forma de decir cautela
        </h2>
      </header>

      <section className="reading-prose space-y-4 text-[#292524] dark:text-[#DFDBD2] text-[17px]">
        <p>
          <strong>Alawise</strong> reúne textos clásicos de filosofía, estrategia, derecho antiguo,
          poesía y tradición contemplativa en una biblioteca abierta pensada para ser explorada con
          calma.
        </p>
        <p>
          Esta edición conserva los 29 volúmenes íntegros de <strong>Alawise.es</strong> en formato
          estático independiente, con lectura continua, escucha integrada, verificador de fuentes y
          editor incorporado.
        </p>
      </section>

      <section className="p-6 rounded-lg bg-[#F5F1E9] dark:bg-[#161916] border border-[#E5DFD3] dark:border-[#272B27] space-y-4">
        <h3 className="font-display text-xl font-semibold text-[#1C1917] dark:text-[#ECE8DF]">
          Créditos y direcciones originales
        </h3>

        <dl className="divide-y divide-[#E5DFD3] dark:divide-[#272B27] text-sm">
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Autor y editor</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF]">
              Henri W. Sirkia (Arno Henri William Sirkia Zachari)
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Contacto</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF] space-y-0.5">
              <div>panipsys@gmail.com · a1@1-s.es · henri@sirkia.es</div>
              <div className="text-xs text-[#78716C] dark:text-[#9CA39C]">
                Solo texto (sin llamadas): +376 360121 · +34 699 956 259
              </div>
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Sedes postales</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF] space-y-1">
              <div>Carrer Roureda Tapada 14, Edifici El Bon Repòs 5º 1ª, Santa Coloma, AD500, Principat d&apos;Andorra.</div>
              <div>Plaça Eugeni Forradelles 5, Noves de Segre, 25795, Lleida, España.</div>
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Proyectos y archivo</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF] space-y-1">
              <div>sirkia.es · github.com/1wise · @HenriWSirkia · @panipsys</div>
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
            <dt className="font-medium text-[#57534E] dark:text-[#A8A29E]">Licencia</dt>
            <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#ECE8DF]">
              CopyLeft 2011 · Contenidos publicados bajo licencia Creative Commons CC BY-NC-SA 4.0
            </dd>
          </div>
        </dl>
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
