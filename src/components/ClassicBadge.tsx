import { originalApproval } from '../data/classics';
export function ClassicBadge({slug}: {slug:string}) {
  const approval=originalApproval(slug);
  if(!approval) return null;
  return (
    <span title={approval.era+' · Se aprueba la obra original; la edición o traducción conserva su propio estado.'}
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#E6F0E8] text-[#1E3B23] dark:bg-[#1F3523] dark:text-[#91BC97]">
      ✓ Clásico aprobado · consulta local
    </span>
  );
}
