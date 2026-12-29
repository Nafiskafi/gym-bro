import subprocess,re,time,sys
P='com.gymbro.app'
def sh(c,t=60):
    try: return subprocess.run(['adb','shell',c],capture_output=True,text=True,timeout=t).stdout.replace('\r','')
    except Exception as e: return 'ERR '+str(e)
out=[]
def say(x): out.append(x); print(x,flush=True)
def dump():
    sh('uiautomator dump /sdcard/u.xml'); x=sh('cat /sdcard/u.xml')
    r=[]
    for n in re.findall(r'<node [^>]*>',x):
        a=dict(re.findall(r'([\w-]+)="([^"]*)"',n)); b=list(map(int,re.findall(r'\d+',a.get('bounds','')) or [0]*4))
        r.append((a.get('text',''),a.get('content-desc',''),a.get('resource-id',''),b))
    return r
def texts(): return ' / '.join(dict.fromkeys((t or d) for t,d,_,_ in dump() if t or d))[:500]
def tap(pat,tries=5,last=False):
    for _ in range(tries):
        m=[n for n in dump() if any(re.search(pat,v,re.I) for v in n[:3])]
        if m:
            b=m[-1 if last else 0][3]; sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); time.sleep(1.5); return True
        time.sleep(1.5)
    say(f'  tap MISS {pat}: '+texts()); return False
def pid(): return sh('pidof '+P).strip()
def mode(m): open('/tmp/mode','w').write(m)
def launch(): sh(f'monkey -p {P} -c android.intent.category.LAUNCHER 1'); time.sleep(6)
def watch(sec):
    a=pid(); e=time.time()+sec
    while time.time()<e:
        time.sleep(4); b=pid()
        if b!=a: say(f'  !!! pid {a} -> {b}'); return False
    return True
def scenario(name,fn):
    sh('logcat -c'); out.clear(); say('SCENARIO '+name)
    try: fn()
    except Exception as e: say('  EXC '+repr(e))
    say('  end pid='+pid()+' ui='+texts())
    log=subprocess.run(['adb','logcat','-d'],capture_output=True,text=True,errors='replace').stdout.splitlines()
    k=[l[:300] for l in log if re.search(r'FATAL|AndroidRuntime: (?!>|Using|Leaving|Calling|VM|Shutting)|F DEBUG|Fatal signal|gymbro.* has died|ReactNativeJS|Force finishing|ANR in',l)]
    body='\n'.join(out+k[:60])
    print(f'::warning title={name}::'+body[:14000].replace('%','%25').replace('\n','%0A'),flush=True)
def start(m): mode(m); sh('am force-stop '+P); launch()
W,H=[int(v) for v in re.findall(r'(\d+)x(\d+)',sh('wm size'))[-1]]
def scroll():
    sh(f'input swipe {W//2} {int(H*.75)} {W//2} {int(H*.2)} 400'); time.sleep(1.5)
def openrow():
    scroll(); say('  today: '+texts()[-200:]); r=tap('^Food photo$',3,True); time.sleep(2); say('  review: '+texts()); return r
def state(m,sec):
    def f():
        start(m); openrow(); say('  ok' if watch(sec) else '  CRASH'); say('  later: '+texts())
    return f
def save():
    start('ok'); time.sleep(3); openrow(); tap('grams$'); sh('input keyevent 67'); sh('input text 5.5'); time.sleep(2); say('  typed: '+texts()); sh('input keyevent 111'); time.sleep(1); scroll(); tap('Confirm and add'); time.sleep(2); say('  saved: '+texts()); watch(75)
def back():
    start('503'); 
    for _ in range(4): openrow(); sh('input keyevent 4'); time.sleep(2)
    sh('input keyevent 3'); time.sleep(70); launch(); watch(70)
def dark(): sh('cmd uimode night yes'); state('503',20)()
def typed(): start('503'); scroll(); tap('Enter food manually',3,True); tap('Casual food'); sh('input text 2%sshingara%sand%sfoo'); time.sleep(3); say('  '+texts()); watch(10)
def rejected():
    start('400'); openrow(); mode('ok'); tap('Try again'); time.sleep(4); say('  after retry: '+texts()); watch(20)
def pick(src):
    tap('Take food photo'); tap('I understand',1); tap('^'+src+'$'); time.sleep(4)
    if src=='Gallery': tap('Photo taken|thumbnail|jpg',3)
    else:
        tap('while using|only this time',2); tap('shutter',4); time.sleep(4); tap('done|confirm|^OK$|ok_button',4)
    time.sleep(6)
def real(src):
    def f():
        start('503'); sh(f'input swipe {W//2} {int(H*.2)} {W//2} {int(H*.75)} 300'); time.sleep(1); pick(src); mode('ok'); sh('input keyevent 3'); time.sleep(2); launch(); time.sleep(5); openrow(); watch(70)
    return f
def mem(): return re.sub(r'\s+',' ',' '.join(re.findall(r'(?:TOTAL PSS|TOTAL RSS|Graphics|Native Heap):\s+\d+',sh('dumpsys meminfo '+P))))
def bigphoto():
    sh('pm clear '+P); mode('503'); sh(f'monkey -p {P} -c android.intent.category.LAUNCHER 1'); peak=0
    for i in range(28):
        time.sleep(.7); r=re.findall(r'VmRSS:\s+(\d+)',sh('run-as x true; cat /proc/$(pidof '+P+')/status')); 
        if r: peak=max(peak,int(r[0]))
    say(f'  peak RSS {peak//1024} MB; settled '+mem()); time.sleep(60); say('  after 60s '+mem())
def tail(): return ' / '.join(dict.fromkeys((t or d) for t,d,_,_ in dump() if t or d))[-300:]
def crash():
    start('503'); sh('am crash '+P); time.sleep(3); start('503'); tap('^Settings',3,True); time.sleep(3)
    for _ in range(6): scroll()
    say('  ui '+tail()); tap('Share crash report'); time.sleep(2); say('  share '+tail())
def openfailed(m):
    def f():
        sh('pm clear '+P); mode(m); launch(); time.sleep(6); openrow(); say('  ok' if watch(65) else '  CRASH'); mode('ok')
        if m=='400': tap('Try again'); time.sleep(4); say('  after retry '+texts())
    return f
S={'open_503':openfailed('503'),'open_hang':openfailed('hang'),'open_400':openfailed('400'),'open_slow':openfailed('slowbody'),'crash_button':crash,'camera':real('Camera')}
say('screen %dx%d'%(W,H))
for k,f in S.items(): scenario(k,f)
