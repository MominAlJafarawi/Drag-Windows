# Drag لويندوز

نسخة ويندوز من Drag: اسحب ملف، اضغط زر، أفلته على الأداة.

| الزر (بعد ما تبدأ السحب) | العجلة |
|---|---|
| Shift | تحويل الصيغة |
| Ctrl | أدوات (ضغط، قص، خلفية، PDF، ترجمة ريلز…) |
| Alt | أفعال (Float، zip، نقل، نسخ المسار) |

## التثبيت على كمبيوتر ويندوز (64-bit، ويندوز 10 أو 11)

1. انسخ الملفين من `dist` لنفس المجلد على الكمبيوتر (مثلاً التنزيلات):
   `Drag-Setup-1.0.0.exe` و `ggml-large-v3-turbo-q5_0.bin`
2. شغّل ملف التثبيت. المثبّت بينسخ موديل الترجمة لحاله.
3. إذا طلع «Windows protected your PC»: **More info** ثم **Run anyway** (البرنامج مش موقّع).
4. بتفتح الجولة التعريفية لحالها.

إذا نسيت ملف الموديل: حطه بمجلد التنزيلات، وبيشتغل بدون إعادة تثبيت. كل الأدوات الثانية بتشتغل بدونه.

## حدود معروفة

- ما انجرّب على ويندوز حقيقي. انبنى وانفحص على الماك.
- لو ضغطت Shift وأنت عم تسحب شي مش ملف (ببرنامج تصميم مثلاً)، العجلة ممكن تطلع لحظة وتختفي لما تحرك الماوس. Esc بيسكرها.
- البرامج المفتوحة «كمسؤول» ما بيوصلها السحب.
- «PDF من Office» و«تحويل صيغ Office» بدهم Microsoft Office مثبّت.

## البناء

```bash
./build.sh
```

بيحتاج البرامج والموديلات بـ `~/Library/Caches/DragWinBuild/stage`:
`bin/{ffmpeg.exe, ffprobe.exe, whisper/, gs/, 7z/}` · `models/{silueta.onnx, face.onnx}` ·
`tessdata/{ara,deu,eng}.traineddata` · `vcrt64/*.dll` (من Microsoft VC++ Redistributable).

الفحص (على الماك، من مجلد فيه `node_modules`): `npx electron tools/selftest.js`

## البنية

`main.js` النوافذ والعجلة والشريط · `src/core` · `src/tools` الأدوات · `src/hook.js` مراقبة السحب ·
`app` واجهات النوافذ والجولة.

## برامج مرفقة من غيرنا

FFmpeg (GPL)، whisper.cpp (MIT)، Ghostscript (AGPL)، 7-Zip (LGPL)، Tesseract (Apache 2.0)،
موديلا Silueta و UltraFace، ومكتبات Electron و sharp و pdf.js و pdf-lib. للاستعمال الشخصي؛
توزيع البرنامج لغيرك بيخضع لرخصهم.
