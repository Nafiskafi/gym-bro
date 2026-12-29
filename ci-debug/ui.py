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
    k=[l[:300] for l in log if re.search(r'FATAL|AndroidRuntime: (?!>|Using|Leaving|Calling|VM)|F DEBUG|Fatal signal|gymbro.* has died|ReactNativeJS|Force finishing|ANR in',l)]
    body='\n'.join(out+k[:60])
    print(f'::warning title={name}::'+body[:14000].replace('%','%25').replace('\n','%0A'),flush=True)
def start(m): mode(m); sh('am force-stop '+P); launch()
def s1(): start('503'); tap('Food photo',last=True); say('  review: '+texts()); say('  ok' if watch(200) else '  CRASH')
def s2():
    start('ok'); tap('Ready to review',8); say('  '+texts()); tap('grams$'); sh('input text 5'); time.sleep(1); sh('input keyevent 4'); sh('input swipe 500 1500 500 600'); tap('Confirm and add'); say('  '+texts()); watch(20)
def pick(src,keep=True):
    tap('Take food photo'); tap('I understand',2) ; tap('^'+src+'$'); time.sleep(4); say('  picker: '+texts())
    if src=='Gallery':
        tap('Photo taken|image|thumbnail|jpg',3)
    else:
        for _ in range(3):
            if tap('while using|only this time|^OK$|^Next$|^Allow$',2): continue
            break
        tap('shutter',4); time.sleep(4); tap('done|confirm|^OK$|ok_button',4)
    time.sleep(6)
def s3(): start('503'); pick('Gallery'); say('  after: '+texts()); say('  ok' if watch(90) else '  CRASH')
def s4(): start('503'); pick('Camera'); say('  after: '+texts()); say('  ok' if watch(90) else '  CRASH')
def s5(): sh('settings put global always_finish_activities 1'); start('503'); pick('Camera'); say('  after: '+texts()); say('  ok' if watch(90) else '  CRASH'); launch(); watch(20)
def s6():
    sh('settings put global always_finish_activities 1'); start('503')
    for _ in range(3): sh('input keyevent 3'); time.sleep(3); launch()
    say('  ok' if watch(70) else '  CRASH'); sh('settings put global always_finish_activities 0')
def s7():
    start('503')
    for i in range(3): sh('cmd connectivity airplane-mode enable'); time.sleep(4); say('  off: '+texts()[-120:]); sh('cmd connectivity airplane-mode disable'); time.sleep(8)
    watch(20)
def s8():
    for m in ['ok-gzip','ok-br','ok-zstd']: start(m); say('  '+m+' '+texts()[-160:])
S=dict(review_open=s1,save=s2,gallery=s3,camera=s4,camera_killed=s5,reopen=s6,network=s7,encodings=s8)
for k,f in S.items(): scenario(k,f)
