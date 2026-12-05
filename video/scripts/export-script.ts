/** Writes SPEAKER-SCRIPT.md from src/script/segments.ts, so the script read aloud is the one subtitled. */
import fs from 'node:fs';
import path from 'node:path';
import { SEGMENTS } from '../src/script/segments';

const clean = (t: string) => t.replace(/\[\[[A-Za-z0-9_-]+\]\]/g, '');
const words = (t: string) => clean(t).split(/\s+/).filter(Boolean).length;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const total = SEGMENTS.reduce((n, s) => n + words(s.text), 0);

let md = `# Bursar demo video: speaker script

Generated from \`src/script/segments.ts\` by \`npm run script:md\`; edit that file, not this one, so the
subtitles match what you say. Read it in your own voice at about 140 to 150 words per minute.
Total: ${total} words: ${mmss(Math.round((total / 150) * 60))} at 150 wpm, ${mmss(Math.round((total / 140) * 60))} at
140 wpm, ${mmss(Math.round((total / 130) * 60))} at 130 wpm. The rendered video adds a 4 second tagline
hold, so aim for 3:40 to 3:50 in total; the maximum is 4:00. The planned timeline below ends at
${mmss(SEGMENTS[SEGMENTS.length - 1].plannedEnd)}. Never speed the recording up: trim words instead.

Recording tips: one take per segment is fine (pause two seconds between segments and cut later, or
record them in one file). A quiet room, the microphone a hand's width away, 48 kHz WAV.
Small deviations are fine: the sync step aligns your words to the script and interpolates the rest,
and it lists any words it did not hear as written.

`;
for (const s of SEGMENTS) {
  md += `## ${s.title}\n\n`;
  md += `Planned ${mmss(s.plannedStart)} to ${mmss(s.plannedEnd)} · ${words(s.text)} words\n\n`;
  md += `> ${clean(s.text)}\n\n`;
  md += `*Notes:* ${s.notes}\n\n`;
}
fs.writeFileSync(path.resolve(import.meta.dirname, '../SPEAKER-SCRIPT.md'), md);
console.log(`Wrote SPEAKER-SCRIPT.md (${total} words)`);
