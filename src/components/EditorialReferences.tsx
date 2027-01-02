import metadata from '../../public/catalogo-editorial.json';

export function EditorialReferences() {
  return (
    <section id="referencias-editoriales" aria-labelledby="editorial-heading" className="p-5 rounded-lg border border-[#E5DFD3] dark:border-[#272B27] bg-[#F5F1E9] dark:bg-[#161916] space-y-4">
      <div>
        <p className="text-xs font-medium text-[#2F4A33] dark:text-[#91BC97]">Ampliación bibliográfica · enero de 2027</p>
        <h2 id="editorial-heading" className="font-display text-2xl font-semibold">Tradición, interpretación y relaciones humanas</h2>
        <p className="text-sm text-[#57534E] dark:text-[#A8A29E] mt-1">Cuatro referencias para el núcleo formativo. Se distinguen del catálogo de libros íntegros: son fichas, no nuevas ediciones ni textos habilitados para RAG.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {metadata.entries.map(entry => <article key={entry.id} className="p-3 rounded-md border border-[#DDD6C8] dark:border-[#343A34] bg-white dark:bg-[#141714] space-y-2">
          <span className="text-[10px] font-medium uppercase tracking-wide text-[#57534E] dark:text-[#A8A29E]">{entry.id === 'bardo-thodol' ? 'Original clásico · edición por cotejar' : 'Referencia · edición / permisos'}</span>
          <h3 className="font-display text-base font-semibold leading-snug">{entry.title}</h3>
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">{entry.author}</p>
          <p className="text-sm leading-relaxed">{entry.pedagogicalMotif}</p>
          <a className="text-xs font-medium underline text-[#2F4A33] dark:text-[#91BC97]" href={'/catalogo-editorial.html#'+entry.id}>Ficha y procedencia →</a>
        </article>)}
      </div>
      <a href="/catalogo-editorial.html" className="inline-flex text-sm font-medium underline text-[#2F4A33] dark:text-[#91BC97]">Consultar expediente de edición y derechos</a>
    </section>
  );
}
