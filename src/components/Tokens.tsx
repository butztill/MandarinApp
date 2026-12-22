/** Zeichen auf einem Mahjong-Stein oder einer Bronzemünze, statt Emojis.
 *  Alle Zeichen, die hier landen, müssen in src/assets/look/tile.woff2 stehen (scripts/tile-font.py). */
type Size = 's' | 'm' | 'l';

export function Tile({ c, size = 'm' }: { c: string; size?: Size }) {
  return (
    <span className={`mj mj-size-${size}`} aria-hidden>
      {c}
    </span>
  );
}

/** Münzen gibt es für Erreichtes; `off` = noch nicht verdient */
export function Coin({ c, size = 'm', off = false }: { c: string; size?: Size; off?: boolean }) {
  return (
    <span className={`coin coin-size-${size} ${off ? 'off' : ''}`} aria-hidden>
      {c}
    </span>
  );
}
