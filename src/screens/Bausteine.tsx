import { useEffect } from 'react';
import { BAUSTEIN_GROUPS, CHARS, UNITS, shortGloss } from '../data';
import { useAppState } from '../lib/store';
import { isDone } from '../lib/progress';
import { navigate, back } from '../lib/router';
import { Header, Icon } from '../components/common';

const GROUP_UNITS = UNITS.filter((u) => u.level === 1).slice(0, BAUSTEIN_GROUPS.length);

/** Übersicht aller Zeichen-Bausteine, mit den vier kurzen Lektionen */
export function BausteineScreen({ focus }: { focus?: string }) {
  const lessons = useAppState((s) => s);
  useEffect(() => {
    if (!focus) return;
    // nach dem Hochscrollen beim Seitenwechsel zum gewählten Baustein springen
    const t = setTimeout(() => document.getElementById(`b-${focus}`)?.scrollIntoView({ block: 'center' }), 80);
    return () => clearTimeout(t);
  }, [focus]);
  return (
    <div className="screen">
      <Header title="Zeichen-Bausteine" onBack={() => back('/practice')} />
      <div className="card">
        <p>
          Die meisten Zeichen sind aus wenigen Grundteilen zusammengesetzt, z. B. <span className="hz">好</span> = <span className="hz">女</span> Frau +{' '}
          <span className="hz">子</span> Kind. Wer diese Bausteine kennt, kann neue Zeichen zerlegen und sich mit einer kleinen Geschichte merken.
        </p>
        <p className="small muted">
          Bei jedem neuen Wort zeigt die App, aus welchen Bausteinen seine Zeichen bestehen. Das sind Eselsbrücken: Sie helfen beim Merken, auch wenn die echte Herkunft
          eines Zeichens manchmal anders ist.
        </p>
      </div>
      {BAUSTEIN_GROUPS.map((group, g) => {
        const unit = GROUP_UNITS[g];
        const done = unit && isDone(lessons, `${unit.id}-bausteine`);
        return (
          <section key={g}>
            <div className="row between baustein-group-head">
              <h3 className="section-title">
                Gruppe {g + 1} {done && <span className="muted small">✓</span>}
              </h3>
              {unit && (
                <button className="btn btn-sm btn-primary" onClick={() => navigate(`/learn/bausteine/${unit.id}/ov`)}>
                  <Icon name="play" size={14} /> {done ? 'Wiederholen' : 'Lernen'}
                </button>
              )}
            </div>
            <div className="baustein-list">
              {group.map((b) => (
                <div key={b.forms[0]} id={`b-${b.forms[0]}`} className={`card baustein-row ${focus && b.forms.includes(focus) ? 'focus' : ''}`}>
                  <div className="baustein-row-forms hz" lang="zh-CN">
                    {b.forms.join(' ')}
                  </div>
                  <div className="baustein-row-body">
                    <strong>{b.name}</strong>
                    <div className="small muted">{b.text}</div>
                    <div className="baustein-row-ex">
                      {b.ex.slice(0, 6).map((c) => (
                        <button key={c} className="tag tag-link" onClick={() => navigate(`/char/${encodeURIComponent(c)}`)} title={shortGloss(CHARS[c]?.g || '')}>
                          <span className="hz">{c}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
