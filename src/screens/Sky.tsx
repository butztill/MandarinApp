import { Header } from '../components/common';
import { MemorySky } from '../components/MemorySky';
import { navigate } from '../lib/router';
import { nextItem } from '../lib/progress';
import { useAppState } from '../lib/store';

export function SkyScreen() {
  const state = useAppState((s) => s);
  const nxt = nextItem(state);
  const lesson = nxt ? nxt.unit.lessons.find((l) => l.id === nxt.item.id) || nxt.unit.lessons[0] : undefined;
  return (
    <div className="screen sky-screen">
      <Header title="Gedächtnis-Himmel" onBack={() => navigate('/')} />
      <MemorySky full nextWords={lesson?.words || []} />
      <div className="sky-legend small muted">
        <span><i className="lg-warm" /> sitzt</span>
        <span><i className="lg-cool" /> verblasst, bald wiederholen</span>
        <span><i className="lg-red" /> nächste Lektion</span>
        <span><i className="lg-dust" /> noch zu entdecken</span>
      </div>
      <p className="small muted">
        Jedes Zeichen aus HSK 1–4 hat hier einen festen Platz. Zeichen mit gleichem Radikal liegen nah beieinander, Wörter verbinden ihre Zeichen zu Sternbildern. Je höher die HSK-Stufe, desto weiter außen. Ziehen dreht, zwei Finger zoomen, Tippen zeigt ein Zeichen.
      </p>
    </div>
  );
}
