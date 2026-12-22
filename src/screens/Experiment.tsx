import { Header, Icon, ProgressBar } from '../components/common';
import { CHECK_DAYS, METHODS, MIN_WORDS, checkWords, experimentStats, newSeed, verdict, type ArmStats, type Verdict } from '../lib/experiment';
import { back, navigate } from '../lib/router';
import { updateSettings, useAppState, useSettings } from '../lib/store';

const VERDICT: Record<Exclude<Verdict, 'wait'>, string> = {
  better: '✅ Hilft dir: Mit der Methode sitzen deutlich mehr Wörter.',
  worse: '❌ Bringt dir nichts: Ohne die Methode sitzen deutlich mehr Wörter.',
  unclear: '🤷 Kein klarer Unterschied. Kleine Effekte lassen sich mit so wenigen Wörtern nicht erkennen.',
};

function Arm({ label, s }: { label: string; s: ArmStats }) {
  const share = s.checked ? s.ok / s.checked : 0;
  return (
    <div className="exp-arm">
      <div className="row between small">
        <strong>{label}</strong>
        <span className="muted">{s.checked ? `${Math.round(share * 100)} % sitzen (${s.ok} von ${s.checked})` : `${s.words} gelernt, noch keins geprüft`}</span>
      </div>
      <ProgressBar value={share} />
    </div>
  );
}

export function ExperimentScreen() {
  const settings = useSettings();
  const srs = useAppState((s) => s.srs);
  const open = checkWords().length;
  const enabled = { guess: settings.guessFirst, say: settings.sayAloud };
  return (
    <div className="screen">
      <Header title="Was wirkt bei dir?" onBack={() => back('/settings')} />
      <div className="card">
        <p>
          Die App führt neue Wörter zufällig <strong>mit oder ohne</strong> eine Methode ein. Nach {CHECK_DAYS} Tagen fragt sie jedes Wort einmal ab. Ein Wort „sitzt“, wenn du es dann weißt und es in der Zwischenzeit nie vergessen hast.
        </p>
        <label className="setting">
          <span>
            <span className="setting-label">Vergleich mitlaufen lassen</span>
            <span className="tiny muted block">Gilt für Wörter, die du ab jetzt neu lernst. Etwa die Hälfte davon kommt dann ohne die jeweilige Methode.</span>
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={settings.experiment}
            onChange={(e) => updateSettings({ experiment: e.target.checked, expSeed: settings.expSeed || newSeed() })}
          />
        </label>
      </div>

      {open > 0 && (
        <button className="banner card" onClick={() => navigate('/learn/check')}>
          <Icon name="target" />
          <span>
            <strong>30-Tage-Check:</strong> {open === 1 ? '1 Wort' : `${open} Wörter`} abfragen
          </span>
          <Icon name="chev" />
        </button>
      )}

      {METHODS.map((m) => {
        const { on, off } = experimentStats(srs, m.id);
        const v = verdict(on, off);
        return (
          <div key={m.id} className="card exp-method">
            <h3>{m.title}</h3>
            <p className="small muted">{m.desc}</p>
            {settings.experiment && !enabled[m.id] && <p className="small warn">In den Einstellungen ausgeschaltet, wird gerade nicht verglichen.</p>}
            <Arm label="Mit" s={on} />
            <Arm label="Ohne" s={off} />
            <p className="small">
              {v === 'wait' ? `Ein Urteil gibt es ab ${MIN_WORDS} geprüften Wörtern je Gruppe (bisher ${on.checked} und ${off.checked}).` : VERDICT[v]}
            </p>
          </div>
        );
      })}
    </div>
  );
}
