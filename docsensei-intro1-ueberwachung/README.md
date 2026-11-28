# DocSensei Podcast – Intro Clip 1: Überwachungs-Overlay

Motion Graphic (HyperFrames) als transparentes Overlay für CapCut. Sie zeigt nicht die Realität,
sondern das, was der Gast in dem Moment geglaubt hat: dass ein Fremder am Telefon ihn überwacht
und an seine Arbeit meldet.

## Dateien

| Datei | Wofür |
|---|---|
| `renders/DocSensei_Intro1_Ueberwachung_Overlay_1280x720_30fps_ProRes4444.mov` | **Finale Datei.** ProRes 4444 mit Alphakanal, 1280×720, 30 fps, exakt 10,000 s (300 Frames). |
| `renders/DocSensei_Intro1_Ueberwachung_Overlay_1280x720_30fps_VP9-Alpha.webm` | Kleine Alternative (VP9 mit Alpha, ~2 MB), z. B. für Browser/Web-Editoren. |
| `renders/…_Vorschau_Overlay_ueber_Clip.mp4` | Nur lokal: Overlay über dem Original-Clip mit Ton, zum Abnehmen. |

## In CapCut

1. Original-Clip auf die Hauptspur, Overlay-MOV auf eine Spur darüber, beide bei **00:00:00**.
2. Kein Mischmodus nötig – der Hintergrund ist echt transparent.
3. Das Overlay endet bei 10:00 (CapCut-Anzeige Sekunden:Frames) hart in einem Frame.

## Ablauf

- **Phase 1 (0 – 3,65 s):** nur ein kleines Anruf-Element (Telefon-Icon, „ANRUF“, Timer 00:00 → 00:09),
  55 % Deckkraft, erscheint auf „telefoniert“.
- **Phase 2 (ab „Und in dem Moment“, Frame 110):** Rahmen → Scan legt eine dunkle Linien-Stadtkarte frei →
  Hauptstraßen zeichnen sich → roter Pin landet auf „sicher“ und bewegt sich langsam →
  Protokoll tippt jede Zeile exakt auf ihr Stichwort; Koordinaten, Uhrzeit (ms) und GPS-Genauigkeit laufen am Kartenrand mit.
- **Spannung:** Pin pulsiert immer schneller (1,05 s → 0,24 s), digitale Zoomstufen auf „Arbeit“ und „wo ich bin“,
  Datenleitung Pin → Telefon während „gibt … durch“, ab 8,5 s vereinzelte Ein-Frame-Glitches (Flackern, versetzte Kartenstreifen), dichter zum Ende.
- **10,000 s:** alles weg, ohne Ausblenden.

Timing-Details und Messmethode: [`transcript/TIMING.md`](transcript/TIMING.md).

## Gestaltung

- Protokoll: Montserrat Black (900), Großbuchstaben, weiß mit schwarzem Schatten; Messwerte: JetBrains Mono.
- Einzige Akzentfarbe `#E03B3B`: Pin und die wichtigste Zeile („AKTIVITÄT WIRD GEMELDET“). Sonst Weiß und transparente Grautöne.
- Alles in der rechten Bildhälfte (x 696–1176 px); die linke Hälfte bleibt für den Gast frei.
- Dezente Scanlines und Rauschen nur auf der Karte.
- Die Stadt ist fiktiv und wird reproduzierbar generiert (`tools/generate_map.py`, Seed 1977).

## Neu rendern

Voraussetzungen: Node ≥ 22, FFmpeg, `npm i -g hyperframes@0.9.104`. GSAP und Schriften liegen lokal in `assets/` (offline-fähig).

```bash
hyperframes check
```

```bash
hyperframes render --format mov --quality delivery --fps 30 -o renders/DocSensei_Intro1_Ueberwachung_Overlay_1280x720_30fps_ProRes4444.mov
```

Karte neu erzeugen (setzt die Straßen auch in `compositions/surveillance.html` ein): `python3 tools/generate_map.py` (braucht `shapely`).

## Struktur

```
index.html                     Root: 1280×720, 30 fps, 10 s, transparent
compositions/surveillance.html Szene: Layout, Aufbau (GSAP), framegenaue Anzeigen (render(t))
assets/fonts, assets/vendor    Montserrat 900, JetBrains Mono, GSAP 3.15 (lokal)
assets/map                     generierte Karte (streets.svg, map-data.json)
tools/                         Karten-Generator, Transkription (Whisper, Parakeet), Spektrogramm-Check
transcript/TIMING.md           gemessene Einsätze
```
