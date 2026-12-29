import re
def sub(p,a,b):
    s=open(p).read(); assert a in s,(p,a); open(p,'w').write(s.replace(a,b))
B='apps/mobile/src/'
sub(B+'services/textLookup.ts','https://generativelanguage.googleapis.com','http://10.0.2.2:8088')
sub(B+'services/lookupKey.ts','return SecureStore.getItemAsync(KEY_STORAGE_NAME);',"await SecureStore.getItemAsync(KEY_STORAGE_NAME); return 'k';")
p=B+'components/PendingLookupProcessor.tsx'
sub(p,'  await runLookupQueue(db);\n',"""  try {
    await setPhotoConsent(db, true);
    if ((await listPendingFoodLookups(db)).filter((x) => x.status === 'pending').length === 0) {
      const target = new File(Paths.cache, `t${Date.now()}.jpg`);
      const f = await File.downloadFileAsync('http://10.0.2.2:8088/img', target);
      await queuePhoto(db, { uri: f.uri });
      console.error('CIDEBUG queued');
      
    }
  } catch (e) { console.error('CIDEBUG seed failed', String(e)); }
  await runLookupQueue(db);
""")
sub(p,"import { listPendingFoodLookups }","import { File, Paths } from 'expo-file-system';\nimport { listPendingFoodLookups, setPhotoConsent }")
sub('apps/mobile/app.json','"backgroundColor": "#F4F7F2",\n        "foregroundImage"','"backgroundColor": "#F4F7F2",\n        "foregroundImage"')
sub(B+'services/pendingLookups.ts',"      const kind = error instanceof","      console.error('CIDEBUG fail', lookup.id, String(error));\n      const kind = error instanceof")

import os
if os.environ.get('OLD')=='1':
    p=B+'services/foodPhotos.ts'
    sub(p,"""ImageManipulator.manipulate(uri, {
      maxWidth: MAX_SIDE,
      maxHeight: MAX_SIDE,
    });""","""ImageManipulator.manipulate(uri);
    context.resize({ width: MAX_SIDE });""")
    sub(p,'    image.release();\n    context.release();\n','')
