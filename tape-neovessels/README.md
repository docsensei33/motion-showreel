# TAPE / Frozen Shoulder – Neovaskularisation & einsprießende Schmerzfasern

Ein 9-Sekunden-Clip im Hochformat (1080×1920, 9:16, 30 fps), rein visuell, ohne Text.

**Datei:** `tape-neovessels-9x16.mp4`

## Ablauf

| Zeit | Inhalt |
|---|---|
| 0–1 s | Ruhiges Gewebe: Arteriole mit fließenden Erythrozyten, Nervenstrang im Hintergrund, Schärfe zieht auf |
| 0,4–2,4 s | Entzündung: Gewebe rötet sich, das Gefäß weitet sich, der Blutfluss wird schneller |
| 1,3–4,5 s | Krankhafte Neogefäße („Fake-Gefäße“) sprießen chaotisch und gewunden aus dem Gefäß |
| 3,3–6,5 s | Feine Nervenfasern wachsen vom Nervenstrang aus an den Neogefäßen entlang ein (mit freien Nervenendigungen) |
| 6–9 s | Schmerzsignale: Impulse laufen über die Fasern, kurze rote Lichtblitze, leichtes Kamerazittern |

## Neu rendern

Alles ist prozedural (three.js, gerendert in Headless-Chromium):

```bash
npm install
node tape-neovessels/render.cjs --out tape-neovessels/frames
ffmpeg -framerate 30 -i tape-neovessels/frames/f_%04d.png -c:v libx264 -profile:v high -crf 18 -tune grain -preset slow -pix_fmt yuv420p -movflags +faststart tape-neovessels/tape-neovessels-9x16.mp4
```

Zeitpunkte, Kamera und Farben stehen oben in `scene.js` (`TL`) und in `setTime()`.
