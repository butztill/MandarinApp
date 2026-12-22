export const CERT_SIZE = { w: 1200, h: 850 };

const NUM = ['', '一', '二', '三', '四'];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const HZ = "'Noto Sans SC','Noto Sans CJK SC','PingFang SC','Microsoft YaHei',sans-serif";
const SERIF = "Georgia,'Noto Serif','Times New Roman',serif";

/** Urkunde als eigenständiges SVG: dieselbe Zeichnung für Anzeige und Bilddatei */
export function certificateSvg({ level, name, best, at, words }: { level: number; name: string; best: number; at: number; words: number }) {
  const { w, h } = CERT_SIZE;
  const date = new Date(at).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  // Lange Namen kleiner setzen, damit sie auf die Linie passen
  const size = name.length > 20 ? 48 : name.length > 14 ? 58 : 68;
  // Eckornament (Mäander) einmal zeichnen und in alle vier Ecken spiegeln
  const corner = 'M0 90V0H90M18 90V18H90M36 72V36H72V54H54V72H36';
  const corners = [
    `translate(62 62)`,
    `translate(${w - 62} 62) scale(-1 1)`,
    `translate(62 ${h - 62}) scale(1 -1)`,
    `translate(${w - 62} ${h - 62}) scale(-1 -1)`,
  ]
    .map((t) => `<path d="${corner}" transform="${t}" fill="none" stroke="#b8862b" stroke-width="5"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<rect width="${w}" height="${h}" fill="#fbf3df"/>
<rect x="24" y="24" width="${w - 48}" height="${h - 48}" fill="none" stroke="#b3202f" stroke-width="14"/>
<rect x="44" y="44" width="${w - 88}" height="${h - 88}" fill="none" stroke="#b8862b" stroke-width="3"/>
${corners}
<g text-anchor="middle" fill="#3a2a1c">
<text x="${w / 2 + 15}" y="178" font-family="${HZ}" font-size="92" font-weight="700" fill="#b3202f" letter-spacing="30">证书</text>
<text x="${w / 2 + 4}" y="238" font-family="${SERIF}" font-size="34" letter-spacing="8">URKUNDE</text>
<text x="${w / 2}" y="${360 + size / 3}" font-family="${SERIF}" font-size="${size}" font-style="italic">${esc(name || ' ')}</text>
<path d="M300 418H900" stroke="#b8862b" stroke-width="2"/>
<text x="${w / 2}" y="478" font-family="${SERIF}" font-size="30">hat die Abschlussprüfung bestanden:</text>
<text x="${w / 2}" y="562" font-family="${SERIF}" font-size="64" font-weight="700">HSK ${level} <tspan font-family="${HZ}" fill="#b3202f">${NUM[level] || level}级</tspan></text>
<text x="${w / 2}" y="626" font-family="${SERIF}" font-size="28">${Math.round(best * 100)} % richtig · ${words.toLocaleString('de-DE')} Wörter im Kurs</text>
</g>
<text x="170" y="722" font-family="${SERIF}" font-size="26" fill="#3a2a1c">${esc(date)}</text>
<path d="M165 735H430" stroke="#b8862b" stroke-width="2"/>
<text x="170" y="764" font-family="${SERIF}" font-size="17" fill="#7b6650">Übungsprüfung der App Hànzì Weg, kein offizielles HSK-Zeugnis</text>
<g transform="translate(915 612) rotate(-6)">
<rect width="112" height="112" rx="10" fill="#b3202f"/>
<rect x="8" y="8" width="96" height="96" rx="5" fill="none" stroke="#fbf3df" stroke-width="3"/>
<g font-family="${HZ}" font-size="42" font-weight="700" fill="#fbf3df" text-anchor="middle"><text x="34" y="50">之</text><text x="34" y="94">路</text><text x="78" y="50">汉</text><text x="78" y="94">字</text></g>
</g>
</svg>`;
}
