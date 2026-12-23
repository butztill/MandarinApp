import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UNITS, WORD_LIST, WORDS, lookup, unitSentences } from '../src/data';
import { lessonSession, practiceSession, recallExercise } from '../src/lib/exercises';
import { checkRecall, pinyinCandidates } from '../src/lib/recall';
import { ORDER_RULES, orderHits, orderMistake, swappedTime } from '../src/lib/wordOrder';
import { setState } from '../src/lib/store';
import { clearState, reviewCard } from './helpers';

const NOW = new Date(2026, 2, 10, 10, 0, 0).getTime();
const all = WORD_LIST.map((w) => w.id);
const s = (text: string) => ({ tokens: text.split(' ') });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  clearState();
});

describe('Aus dem Kopf schreiben', () => {
  it('nimmt Zeichen und Lautschrift mit und ohne Töne an', () => {
    for (const v of ['喜欢', 'xihuan', 'Xi huan', 'xi3huan', 'xǐhuan']) expect(checkRecall(v, '喜欢', all)).toEqual({ kind: 'right' });
    expect(checkRecall('nv er', '女儿', all).kind).toBe('right');
    for (const v of ['nar', 'naer']) expect(checkRecall(v, '哪儿', ['哪儿']).kind).toBe('right');
    expect(checkRecall('xihua', '喜欢', all).kind).toBe('wrong');
  });

  it('jedes Lernwort lässt sich über seine Lautschrift finden', () => {
    const lost = all.filter((id) => !pinyinCandidates(WORDS[id].s.join(''), all).includes(id));
    expect(lost).toEqual([]);
  });

  it('zeigt Zeichen erst beim ganzen Wort und bei Gleichklang alle', () => {
    expect(pinyinCandidates('xih', all)).toEqual([]);
    expect(pinyinCandidates('ta', all)).toEqual(expect.arrayContaining(['他', '她', '它']));
    expect(pinyinCandidates('shi4', all)).not.toContain('十');
  });

  it('unterscheidet falsches Zeichen und gleichbedeutendes Wort', () => {
    expect(checkRecall('他', '她', all)).toEqual({ kind: 'wrong', word: '他' });
    expect(checkRecall('大概', '大约', all)).toEqual({ kind: 'synonym', word: '大概' });
  });

  it('nimmt als Lückensatz nur Sätze aus bekannten Wörtern', () => {
    expect(recallExercise('喜欢')).not.toHaveProperty('sentence');
    setState((x) => ({ ...x, srs: Object.fromEntries(all.map((w) => [w, reviewCard(NOW, 20, 1)])) }));
    expect((recallExercise('喜欢') as { sentence?: { tokens: string[] } }).sentence?.tokens).toContain('喜欢');
  });

  it('steht am Ende jeder Lektion mit neuen Wörtern', () => {
    const l = UNITS[0].lessons[0];
    const last = lessonSession(l.id)!.exercises.slice(-2);
    expect(last.map((e) => e.kind)).toEqual(['recall', 'recall']);
    for (const e of last) expect(l.words).toContain((e as { word: string }).word);
  });
});

describe('Satzbau-Regeln', () => {
  it('erkennt die Regel im Satz', () => {
    const top = (t: string) => orderHits(s(t))[0]?.rule;
    expect(top('我 在 家 吃 米饭 。')).toBe('ort');
    expect(top('我 每 天 早上 六 点 起床 。')).toBe('zeit');
    expect(top('我 十 一 点 睡觉 。')).toBe('zeit');
    expect(top('我 每 天 工作 八 个 小时 。')).toBe('dauer');
    expect(top('哥哥 比 我 高 。')).toBe('bi');
    expect(top('请 把 门 关 上 。')).toBe('ba');
    expect(top('我 给 奶奶 写 了 一 封 信 。')).toBe('mit');
    expect(top('你 去 哪儿 ？')).toBe('frage');
    expect(top('我 是 学生 。')).toBeUndefined();
    // „wohnen in“ und Beschreibungen sind kein Ort vor dem Verb
    expect(orderHits(s('我 住 在 北京 。')).map((h) => h.rule)).not.toContain('ort');
  });

  it('nennt die verletzte Regel, nicht irgendeine', () => {
    const x = s('我 每 天 在 家 吃 米饭 。');
    expect(orderMistake(x, ['我', '每', '天', '吃', '米饭', '在', '家'])?.rule).toBe('ort');
    expect(orderMistake(x, ['我', '在', '家', '吃', '米饭', '每', '天'])?.rule).toBe('zeit');
    expect(orderMistake(x, ['我', '每', '天', '在', '家', '吃', '米饭'])).toBeNull();
    // falsches Wort statt falscher Reihenfolge
    expect(orderMistake(x, ['我', '每', '天', '在', '家', '喝', '米饭'])).toBeNull();
  });

  it('lässt die Zeit vor und nach dem „Wer“ zu', () => {
    expect(swappedTime(s('今天 我 太 累 了 。'))?.join('')).toBe('我今天太累了');
    expect(swappedTime(s('他 下午 三 点 喝 茶 。'))?.join('')).toBe('下午三点他喝茶');
    expect(swappedTime(s('你 今天 穿 的 衣服 真 漂亮 ！'))).toBeNull();
    expect(swappedTime(s('我 是 学生 。'))).toBeNull();
  });

  it('jede Regel kommt im Kurs vor und ihr Beispiel passt', () => {
    const found = new Set(UNITS.flatMap(unitSentences).flatMap((x) => orderHits(x).map((h) => h.rule)));
    for (const r of ORDER_RULES) {
      expect(found.has(r.id), r.id).toBe(true);
      expect(r.example.filter(([w]) => !lookup(w)), r.id).toEqual([]);
      const q = r.id === 'frage' || r.id === 'ma' ? ['？'] : [];
      expect(orderHits({ tokens: [...r.example.map(([w]) => w), ...q] }).map((h) => h.rule), r.id).toContain(r.id);
    }
  });

  it('übt verschiedene Regeln, auch ganz am Anfang', () => {
    for (const words of [[], all]) {
      const ex = practiceSession('order', words).exercises;
      expect(ex).toHaveLength(10);
      const rules = ex.map((e) => (e.kind === 'build' ? orderHits(e.sentence)[0].rule : null));
      expect(new Set(rules).size).toBeGreaterThan(words.length ? 6 : 3);
    }
  });
});
