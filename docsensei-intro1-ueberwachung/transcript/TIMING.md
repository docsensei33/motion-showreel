# Timing der Einsätze

Quelle: `reference/clip.mp4` – 1280×720, 30 fps (konstant), 301 Frames (10,033 s), Audio 44,1 kHz.
Die Grafik ist exakt 10,000 s lang (Frames 0–299); Frame 300 ist bereits ohne Overlay = harter Schnitt.

## Methode

1. Zwei unabhängige Spracherkenner mit Wort-Zeitstempeln:
   - Whisper small (faster-whisper, CTranslate2 int8), Raster 20 ms
   - NVIDIA Parakeet TDT 0.6B v3 (sherpa-onnx), Raster 80 ms
2. Wo beide abweichen, wurde jeder Einsatz auf dem Spektrogramm mit 1/30-s-Framegitter
   entschieden (Verschlusspausen, Plosiv-Bursts, Frikative): `tools/spectrogram_check.py`.

Die vollständigen Wortlisten liegen nur lokal in `transcript/private/` (nicht im öffentlichen Repo).

## Verwendete Einsätze

| Stichwort | Whisper | Parakeet | **verwendet** | erster Frame mit Grafik | Ereignis |
|---|---|---|---|---|---|
| „telefoniert“ | 0,68 | 0,88 | **0,77** | 24 (0,800 s) | Anruf-Element blendet ein, Timer 00:00 |
| „**Und** in dem Moment“ | 3,70 | 3,60 | **3,650** | 110 (3,667 s) = CapCut 00:03:20 | Phase 2: Interface baut sich auf |
| „ganz **sicher**“ | 4,90 | 4,88 | **4,76** | 143 (4,767 s) | Pin landet, Fadenkreuz |
| „der **telefoniert** gerade“ | 5,48 | 5,60 | **5,56** | 167 (5,567 s) | Protokoll öffnet, Cursor wartet |
| „**meiner** Arbeit“ | 6,32 | 6,40 | **6,39** | 192 (6,400 s) | tippt „VERBINDUNG: “ |
| „meiner **Arbeit**“ | 6,56 | 6,72 | **6,62** | 199 (6,633 s) | tippt „ARBEITGEBER“, Zoomstufe 1 |
| „der **gibt** dem … durch“ | 7,68 | 7,60 | **7,52** | 226 (7,533 s) | Uplink + Datenleitung Pin → Telefon |
| „**wo** ich bin“ | 8,82 | 8,80 | **8,815** | 265 (8,833 s) | „STANDORT ÜBERMITTELT“, Lock, Zoomstufe 2 |
| „**was** ich mache“ | 9,36 | 9,44 | **9,405** | 283 (9,433 s) | „AKTIVITÄT WIRD GEMELDET“ (rot) |
| Ende | – | – | **10,000** | – | harter Schnitt (Datei endet nach Frame 299) |

Jede Grafik setzt 0–1 Frame (≤ 33 ms) nach dem Wortbeginn ein.
Die Werte stehen als `T` am Anfang des Skripts in `compositions/surveillance.html`.
