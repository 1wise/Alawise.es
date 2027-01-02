#!/usr/bin/python3
"""AlaWise C3: adds four bibliographic-only references; never writes books or RAG indexes."""
import os, sys, socket, stat, hashlib, tempfile, subprocess, shutil
from pathlib import Path
PKG=Path(__file__).resolve().parent
ROOT=Path('/var/www/alawise-static/releases/1.2.0-beta.3-3577307')
OLD='assets/index-alawise-archivo-c3.js'; NEW='assets/index-DiwjvG6j.js'; CSS='assets/index-BqdPZ1HD.css'
EXPECTED={OLD:'98c0668721017bb80b9640e5db130bc0363472159a43f54ec067bd9d47bb161a',CSS:'738177aacfbaeb10d4e3f1148dde0242d28480118c57390cca03c64f86930be4'}
NEW_FILES={NEW:'index-DiwjvG6j.js','catalogo-editorial.html':'catalogo-editorial.html','catalogo-editorial.json':'catalogo-editorial.json'}
def sha(b): return hashlib.sha256(b).hexdigest()
def require(ok,msg):
 if not ok: raise RuntimeError(msg)
def prepare(root):
 require(root.is_dir() and not root.is_symlink(),'Raíz inesperada')
 for rel,digest in EXPECTED.items():
  p=root/rel;require(p.is_file() and not p.is_symlink() and sha(p.read_bytes())==digest,'Base c3 no reconocida: '+rel)
 for rel in NEW_FILES:
  p=root/rel;require(not p.exists() and not p.is_symlink(),'Ya existe: '+rel)
 oldpath=('/'+OLD).encode(); newpath=('/'+NEW).encode()
 changes={}
 for p in sorted(root.rglob('*.html')):
  if p.is_symlink() or not p.is_file() or root.resolve() not in p.resolve().parents: continue
  b=p.read_bytes()
  if oldpath in b:
   require(b.count(oldpath)==1 and ('/'+CSS).encode() in b,'Shell inesperado: '+str(p))
   changes[p]=b.replace(oldpath,newpath)
 require(root/'index.html' in changes and len(changes)>=40,'Colección de shells no reconocida')
 require(b'chatwise-alawise' in (root/'index.html').read_bytes() and (root/'chatwise/index.html').is_file(),'No se reconoce el acceso ChatWise previo')
 return changes

def fetch(uri,host='alawise.es'):
 return subprocess.check_output(['curl','-4fsSL','--noproxy','*','--max-time','15','--resolve',host+':443:127.0.0.1','https://'+host+uri])
def write(path,data,old=None):
 fd,tmp=tempfile.mkstemp(prefix='.editorial-',dir=path.parent)
 try:
  if old: os.fchown(fd,old.st_uid,old.st_gid);os.fchmod(fd,stat.S_IMODE(old.st_mode))
  else: os.fchmod(fd,0o644)
  with os.fdopen(fd,'wb') as f: f.write(data);f.flush();os.fsync(f.fileno())
  os.replace(tmp,path)
  subprocess.run(['restorecon',str(path)],check=True)
 finally:
  if os.path.exists(tmp): os.unlink(tmp)
def main():
 require(os.geteuid()==0 and socket.gethostname().split('.')[0]=='excalibur' and sys.argv[1:]==['--apply'],'Solo sudo python3 apply.py --apply en Excalibur')
 subprocess.run(['sha256sum','-c','SHA256SUMS'],cwd=PKG,check=True)
 changes=prepare(ROOT)
 for rel,digest in EXPECTED.items(): require(sha(fetch('/'+rel))==digest,'HTTPS difiere de c3: '+rel)
 require(fetch('/')==(ROOT/'index.html').read_bytes(),'Vhost no coincide con raíz')
 chat_before=fetch('/chatwise/')
 backup=Path(tempfile.mkdtemp(prefix='alawise-editorial-',dir='/var/backups'));os.chmod(backup,0o700)
 for p in changes:
  dest=backup/p.relative_to(ROOT);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest)
 created=[];written=[]
 try:
  for rel,filename in NEW_FILES.items():
   p=ROOT/rel;created.append(p);write(p,(PKG/filename).read_bytes())
  for p,new in changes.items():
   require(p.read_bytes()==(backup/p.relative_to(ROOT)).read_bytes(),'Cambio concurrente: '+str(p));written.append(p);write(p,new,p.stat())
  for uri,rel in (('/','index.html'),('/rag/','rag/index.html'),('/the-psychedelic-experience/','the-psychedelic-experience/index.html'),('/'+NEW,NEW),('/catalogo-editorial.html','catalogo-editorial.html'),('/catalogo-editorial.json','catalogo-editorial.json')):
   require(fetch(uri)==(ROOT/rel).read_bytes(),'Verificación HTTPS falló: '+uri)
  require(fetch('/','www.alawise.es')==(ROOT/'index.html').read_bytes(),'www difiere')
  require(fetch('/chatwise/')==chat_before,'ChatWise cambió')
 except BaseException:
  for p in reversed(written):
   old=backup/p.relative_to(ROOT);write(p,old.read_bytes(),old.stat())
  for p in created:p.unlink(missing_ok=True)
  print('Rollback; copia:',backup);raise
 print(f'ALAWISE · 4 REFERENCIAS EDITORIALES · {len(changes)} vistas · 38 volúmenes y RAG intactos · copia: {backup}')
if __name__=='__main__':
 try:main()
 except Exception as e:raise SystemExit(str(e)) from None
