"""English translation for the CrazyGames build.
Reads the built page on stdin, writes the English page on stdout.
- tools/i18n/body-en.html replaces the whole <body> markup; body-es.sha256 is the hash of the
  Spanish markup it was translated from, so a change to the Spanish menus stops the build.
- tools/i18n/en-*.txt hold the JavaScript strings, one per line: <Spanish literal> ⇒ <English literal>,
  quotes included. Every Spanish literal must still be in the code."""
import sys,glob,hashlib,os
D=os.path.dirname(os.path.abspath(__file__))
s=sys.stdin.read()
def rep(a,b,n=1):
    global s
    c=s.count(a)
    if c!=n: sys.exit('i18n: expected %d of %r, found %d'%(n,a[:70],c))
    s=s.replace(a,b)
a=s.index('<body>\n');b=s.index('\n<script>\n{')
h=hashlib.sha256(s[a:b].encode()).hexdigest()
if h!=open(D+'/body-es.sha256').read().strip():
    sys.exit('i18n: the Spanish <body> markup changed; update tools/i18n/body-en.html and body-es.sha256')
s=s[:a]+open(D+'/body-en.html',encoding='utf-8').read()+s[b:]
rep('<html lang="es">','<html lang="en">')
rep('<title>Huesos Rotos</title>','<title>Broken Bones</title>')
i=s.index('<meta name="claude:search"');j=s.index('>\n',i)+2;s=s[:i]+s[j:]
pairs=[]
for f in sorted(glob.glob(D+'/en-*.txt')):
    for n,l in enumerate(open(f,encoding='utf-8').read().split('\n'),1):
        if not l.strip():continue
        if l.count(' ⇒ ')!=1: sys.exit('i18n: bad line %s:%d'%(f,n))
        es,en=l.split(' ⇒ ')
        if es[0]!=es[-1] or en[0]!=en[-1] or es[0] not in "'`\"": sys.exit('i18n: quotes %s:%d'%(f,n))
        pairs.append((es,en,f,n))
seen={}
for es,en,f,n in pairs:
    if es in seen and seen[es]!=en: sys.exit('i18n: two translations for %r'%es)
    seen[es]=en
sc=s.index('\n<script>\n{')
head,js=s[:sc],s[sc:]
missing=[(es,f,n) for es,en,f,n in pairs if es not in js]
if missing: sys.exit('i18n: not in the code:\n'+'\n'.join('%s:%d %s'%(os.path.basename(f),n,es[:80]) for es,f,n in missing))
for es in sorted(seen,key=len,reverse=True):
    js=js.replace(es,seen[es])
sys.stdout.write(head+js)
