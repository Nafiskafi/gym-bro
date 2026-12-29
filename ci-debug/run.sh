#!/bin/bash
P=com.gymbro.app; adb install -r "$1"; adb logcat -G 16M
for m in hang slowbody 503 400 ok; do
 echo $m > /tmp/mode; adb shell am force-stop $P; adb logcat -c; adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
 W=150; [ $m = 400 ] && W=80; [ $m = ok ] && W=40
 last=; for i in $(seq 1 $((W/5))); do sleep 5; pid=$(adb shell pidof $P | tr -d '\r'); [ "$pid" != "$last" ] && echo "t=$((i*5)) pid=$pid" >> /tmp/$m.txt; last=$pid; done
 { echo "MODE $m"; cat /tmp/$m.txt; adb shell dumpsys meminfo $P | grep -E "TOTAL PSS|TOTAL RSS"; adb logcat -d | grep -E "CIDEBUG|ReactNativeJS|FATAL|AndroidRuntime|DEBUG  |Fatal signal|libc  |has died" | cut -c1-260 | head -70; } > /tmp/res-$m.txt; cat /tmp/res-$m.txt
 adb exec-out screencap -p > /tmp/s-$m.png
 python3 - $m <<'Y'
import sys;t=open(f'/tmp/res-{sys.argv[1]}.txt').read()[:12000];print('::warning title=res-'+sys.argv[1]+'::'+t.replace('%','%25').replace('\r','').replace('\n','%0A'))
Y
done; echo "::warning title=server::$(tail -40 /tmp/server.log | sed ':a;N;$!ba;s/\n/%0A/g')"
