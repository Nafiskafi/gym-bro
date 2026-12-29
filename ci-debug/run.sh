#!/bin/bash
echo ok > /tmp/mode; adb install -r "$1"; adb logcat -G 16M; adb push /tmp/i.jpg /sdcard/Pictures/meal.jpg
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/meal.jpg
adb shell settings put global window_animation_scale 0
python3 ci-debug/ui.py
