import { isPunct, type Sentence } from '../data';

/**
 * Satzbau-Regeln: erkennt am Satz, welche Regel zur Wortreihenfolge darin steckt.
 * Damit gibt es beim Satzbauen eine kurze Erinnerung und nach einem Fehler einen Hinweis zum eigenen Satz.
 */
export type OrderRuleId = 'zeit' | 'ort' | 'mit' | 'adverb' | 'nicht' | 'frage' | 'ma' | 'de' | 'zahl' | 'dauer' | 'bi' | 'ba';

export interface OrderRule {
  id: OrderRuleId;
  title: string;
  /** Muster in einer Zeile, steht auch als Erinnerung über der Aufgabe */
  pattern: string;
  text: string;
  /** Beispielsatz: Wort und Rolle */
  example: [string, string][];
  de: string;
}

export const ORDER_RULES: OrderRule[] = [
  {
    id: 'zeit',
    title: 'Wann: vor dem Verb',
    pattern: 'Wer · Wann · Tun · Was',
    text: 'Die Zeit steht vor dem Verb, nie am Satzende. Sie darf auch ganz vorne stehen, aber das Verb rückt dabei nicht nach vorn wie im Deutschen („Heute gehe ich …“).',
    example: [['我', 'Wer'], ['明天', 'Wann'], ['去', 'Tun'], ['北京', 'Wohin']],
    de: 'Ich fahre morgen nach Peking.',
  },
  {
    id: 'ort',
    title: 'Wo: vor dem Verb',
    pattern: 'Wer · 在 + Ort · Tun · Was',
    text: 'Erst der Ort mit 在, dann, was dort passiert. Kommt auch eine Zeit vor, steht sie noch vor dem Ort.',
    example: [['我', 'Wer'], ['在', 'Wo'], ['家', 'Wo'], ['吃', 'Tun'], ['米饭', 'Was']],
    de: 'Ich esse zu Hause Reis.',
  },
  {
    id: 'mit',
    title: 'Mit wem, für wen, woher: vor dem Verb',
    pattern: 'Wer · 跟 / 给 / 从 … + Wort · Tun',
    text: 'Kleine Wörter wie 跟 (mit), 给 (für, an), 从 (von) oder 向 (nach) stehen mit ihrem Bezugswort vor dem Verb.',
    example: [['我', 'Wer'], ['给', 'Für wen'], ['妈妈', 'Für wen'], ['打电话', 'Tun']],
    de: 'Ich rufe Mama an.',
  },
  {
    id: 'adverb',
    title: 'Auch, alle, schon: vor dem Verb',
    pattern: 'Wer · 也 / 都 / 已经 … · Tun',
    text: 'Wörter wie 也 (auch), 都 (alle), 还 (noch), 已经 (schon) oder 常 (oft) stehen nach dem „Wer“ und vor dem Verb. Treffen sie sich, kommt 也 vor 都.',
    example: [['我们', 'Wer'], ['也', 'auch'], ['都', 'alle'], ['喜欢', 'Tun'], ['茶', 'Was']],
    de: 'Wir mögen auch alle Tee.',
  },
  {
    id: 'nicht',
    title: 'Nicht: direkt davor',
    pattern: '不 / 没 + Verb',
    text: '不 und 没 stehen vor dem, was sie verneinen, nicht am Ende wie oft im Deutschen („Ich trinke den Tee nicht“).',
    example: [['我', 'Wer'], ['不', 'nicht'], ['喝', 'Tun'], ['茶', 'Was']],
    de: 'Ich trinke keinen Tee.',
  },
  {
    id: 'frage',
    title: 'Fragewort: bleibt an seinem Platz',
    pattern: 'Fragewort steht dort, wo die Antwort steht',
    text: 'Das Fragewort rückt nicht nach vorn. Bau die Antwort und setze das Fragewort an die Stelle der Information: 你去北京 → 你去哪儿？',
    example: [['你', 'Wer'], ['去', 'Tun'], ['哪儿', 'Wohin?']],
    de: 'Wohin gehst du?',
  },
  {
    id: 'ma',
    title: 'Ja/Nein-Frage: 吗 ans Ende',
    pattern: 'Aussagesatz + 吗',
    text: 'Alles bleibt wie im Aussagesatz, nur 吗 kommt ans Ende. Das Verb rückt nicht nach vorn.',
    example: [['你', 'Wer'], ['是', 'Tun'], ['老师', 'Was'], ['吗', 'Frage']],
    de: 'Bist du Lehrer?',
  },
  {
    id: 'de',
    title: 'Beschreibung: vor dem Nomen',
    pattern: 'Beschreibung + 的 + Nomen',
    text: 'Alles, was ein Nomen beschreibt, steht mit 的 davor, auch das, was im Deutschen ein Nebensatz ist („das Buch, das ich gekauft habe“).',
    example: [['我', 'Beschreibung'], ['买', 'Beschreibung'], ['的', '的'], ['书', 'Nomen']],
    de: 'das Buch, das ich gekauft habe',
  },
  {
    id: 'zahl',
    title: 'Zahl, Zählwort, Nomen',
    pattern: 'Zahl / 这 / 那 · Zählwort · Nomen',
    text: 'Zwischen Zahl und Nomen steht ein Zählwort. Nach 这 (dies), 那 (das) und 几 (wie viele) ist es genauso.',
    example: [['三', 'Zahl'], ['本', 'Zählwort'], ['书', 'Nomen']],
    de: 'drei Bücher',
  },
  {
    id: 'dauer',
    title: 'Wie lange: nach dem Verb',
    pattern: 'Wer · Tun · Wie lange',
    text: 'Vorsicht, Ausnahme: „Wann“ steht vor dem Verb, „wie lange“ dahinter.',
    example: [['我', 'Wer'], ['学习', 'Tun'], ['了', 'fertig'], ['两', 'Wie lange'], ['个', 'Wie lange'], ['小时', 'Wie lange']],
    de: 'Ich habe zwei Stunden gelernt.',
  },
  {
    id: 'bi',
    title: 'Vergleich mit 比',
    pattern: 'A · 比 B · Eigenschaft',
    text: 'Womit man vergleicht, kommt zuerst, die Eigenschaft danach: wörtlich „Er – verglichen mit mir – groß“.',
    example: [['他', 'A'], ['比', 'als'], ['我', 'B'], ['高', 'Eigenschaft']],
    de: 'Er ist größer als ich.',
  },
  {
    id: 'ba',
    title: 'Mit 把: Sache vor dem Verb',
    pattern: 'Wer · 把 + Sache · Tun · Ergebnis',
    text: '把 holt die Sache nach vorn. Nach dem Verb steht, was mit ihr passiert ist.',
    example: [['我', 'Wer'], ['把', '把'], ['门', 'Sache'], ['关', 'Tun'], ['上', 'Ergebnis'], ['了', 'fertig']],
    de: 'Ich habe die Tür zugemacht.',
  },
];
export const orderRule = (id: OrderRuleId) => ORDER_RULES.find((r) => r.id === id)!;

const set = (s: string) => new Set(s.split(' '));
const VERBS = set(
  '是 叫 姓 认识 有 爱 吃 喝 喜欢 想 买 去 来 回 住 工作 学习 说 会 能 写 读 看 看见 听 说话 睡觉 做 坐 开 打电话 下雨 下雪 介绍 欢迎 起床 洗 上班 准备 休息 要 穿 卖 走 到 进 出 生病 运动 跑步 跑 游泳 打篮球 踢 笑 开始 考试 问 回答 懂 知道 告诉 帮助 旅游 找 送 希望 唱歌 跳舞 玩 觉得 可以 搬 洗澡 打扫 放 拿 刷 换 选择 带 骑 经过 离开 复习 练习 提高 讲 教 上网 发现 完成 解决 决定 打算 必须 需要 检查 用 帮忙 发烧 锻炼 担心 生气 哭 照顾 表演 比赛 参加 爬山 画 遇到 见面 见 接 借 关 结婚 了解 举行 结束 忘记 等 聊天 加班 出差 毕业 留学 预习 阅读 打印 复印 翻译 逛 参观 散步 收拾 整理 扔 挂 修 租 躺 理发 尝 购物 抽烟 讨论 商量 寄 发 交 谈 学 应该 愿意 吃饭 擦 还给 丢 弄',
);
const ADJ = set('好 高兴 多 大 小 少 漂亮 热 冷 贵 便宜 长 远 近 累 高 快 慢 忙 新 白 黑 红 好吃 年轻 老 矮 成熟 胖 瘦 可爱 聪明 干净 安静 方便 甜 新鲜 短 旧 难 容易 简单 重要 舒服 有名 暖和 凉快 早 晚 重 轻 厚 宽');
const TIME = set('今天 明天 昨天 现在 早上 上午 中午 下午 晚上 去年 今年 明年 周末 刚才 最近');
const NUM = set('一 二 三 四 五 六 七 八 九 十 两 百 千');
const CLOCK = set('点 半 刻 分 月 号 日 星期 年 每 天');
/** Folgt eines davon, steht dort kein Nomen („das Rote ist teuer“, „dieses kostet …“) */
const NO_NOUN = set('很 也 都 真 太 吗 呢 吧 了 什么 多少 怎么样 不 是 在');
const LENGTH = set('小时 分钟 天 年 月 星期');
const PREP = set('跟 给 从 向 往');
const ADVERBS = set('也 都 还 已经 常 经常 总是 一直 一起');
const MEASURE = set('个 本 只 条 张 件 位 辆 杯 双 家 块 台 座 种 把 份 篇 棵 朵 瓶 碗');
const QUESTION = set('什么 谁 哪儿 哪 几 多少 怎么 怎么样 为什么');
const PRONOUN = set('我 你 您 他 她 它 我们 你们 他们 她们 咱们 大家 谁 自己');
const PERSON = set('爸爸 妈妈 哥哥 姐姐 弟弟 妹妹 老师 安娜 王明 小王 爷爷 奶奶');

export interface OrderHit {
  rule: OrderRuleId;
  /** Das erste Wort muss vor dem zweiten stehen */
  before: string;
  after: string;
  /** ganzer Hinweis zum Satz, z. B. „在家“ steht vor „吃“ */
  here: string;
}

/** Speziellere Regeln zuerst: Die erste passende wird als Erinnerung gezeigt */
const PRIORITY: OrderRuleId[] = ['ba', 'bi', 'dauer', 'ort', 'mit', 'zeit', 'de', 'frage', 'adverb', 'nicht', 'zahl', 'ma'];

function clauses(tokens: string[]): string[][] {
  const out: string[][] = [[]];
  for (const t of tokens) {
    if (isPunct(t)) {
      // Aufzählungskomma und Anführungszeichen trennen keinen Satzteil ab
      if (!/^[、“”‘’（）《》]+$/.test(t) && out[out.length - 1].length) out.push([]);
    } else out[out.length - 1].push(t);
  }
  return out.filter((c) => c.length);
}

/** Ende einer Zeitangabe ab Stelle `from` („明天 三 点“, „每 天 早上“); gleich `from`, wenn dort keine steht */
function timeEnd(c: string[], from: number): number {
  let k = from;
  while (k < c.length && (TIME.has(c[k]) || NUM.has(c[k]) || CLOCK.has(c[k]))) k++;
  // „今天 两 个 人“: Die Zahl gehört nicht mehr zur Zeit, bei „星期 六“ schon
  while (k > from && NUM.has(c[k - 1]) && c[k - 2] !== '星期') k--;
  const run = c.slice(from, k);
  const oclock = NUM.has(run[0]) && run.includes('点') && run.slice(0, 2).join('') !== '一点';
  const every = run[0] === '每' && ['天', '年', '月', '星期'].includes(run[1]);
  return run.some((t) => TIME.has(t)) || oclock || every ? k : from;
}

/** Alle Satzbau-Regeln, die in einem Satz stecken, die wichtigste zuerst */
export function orderHits(s: Pick<Sentence, 'tokens'>): OrderHit[] {
  const hits: OrderHit[] = [];
  const add = (rule: OrderRuleId, before: string, after: string, phrase = before) =>
    hits.push({ rule, before, after, here: `„${phrase}“ steht vor „${after}“` });
  for (const c of clauses(s.tokens)) {
    const verbFrom = (i: number) => c.findIndex((t, k) => k >= i && VERBS.has(t));
    const firstVerb = verbFrom(0);
    c.forEach((t, i) => {
      const next = c[i + 1];
      if (t === '把' && next && !NUM.has(c[i - 1]) && !['这', '那', '几'].includes(c[i - 1])) {
        const v = verbFrom(i + 2);
        if (v > 0) add('ba', '把', c[v], c.slice(i, v).join(''));
      }
      if (t === '比') {
        const a = c.findIndex((x, k) => k >= i + 2 && ADJ.has(x));
        if (i > 0 && a > 0) add('bi', '比', c[a], c.slice(i, a).filter((x) => x !== '更' && x !== '还').join(''));
      }
      if (t === '在' || PREP.has(t)) {
        const v = verbFrom(i + 2);
        const between = c.slice(i + 1, v);
        // „在桌子上的书“ ist eine Beschreibung, „住在北京“ und „送给他“ stehen hinter dem Verb
        if (v > 0 && between.length <= 4 && !between.includes('的') && !VERBS.has(c[i - 1])) {
          const p = between.filter((x) => !ADVERBS.has(x));
          add(t === '在' ? 'ort' : 'mit', t, c[v], t + p.join(''));
        }
      }
      const te = timeEnd(c, i);
      if (te > i && (i === 0 || timeEnd(c, i - 1) === i - 1) && c[te] !== '的' && c.length > te - i + 1) {
        const v = verbFrom(te);
        if (v > 0 && c[v] !== '是') add('zeit', t, c[v], c.slice(i, te).join(''));
      }
      if (LENGTH.has(t) && firstVerb >= 0) {
        let k = i;
        while (k > 0 && (NUM.has(c[k - 1]) || c[k - 1] === '个' || c[k - 1] === '半' || c[k - 1] === '几')) k--;
        // „一月“, „三号“ sind Zeitpunkte; Wochen und Monate brauchen für die Dauer ein 个
        const span = k < i && (!['月', '星期'].includes(t) || c[i - 1] === '个');
        const v = c.slice(0, k).map((x) => VERBS.has(x)).lastIndexOf(true);
        // direkt hinter dem Verb, höchstens mit 了 oder 过 dazwischen
        if (span && v >= 0 && !['是', '有'].includes(c[v]) && c.slice(v + 1, k).every((x) => x === '了' || x === '过') && next !== '的')
          hits.push({ rule: 'dauer', before: c[v], after: t, here: `„${c.slice(k, i + 1).join('')}“ steht nach „${c[v]}“` });
      }
      if (t === '的' && i > 0 && next && next !== '时候' && !PRONOUN.has(c[i - 1]) && (VERBS.has(c[i - 1]) || ADJ.has(c[i - 1])) && !VERBS.has(next) && !ADJ.has(next) && !NUM.has(next) && !NO_NOUN.has(next))
        add('de', '的', next, `${c[i - 1]}的`);
      if (ADVERBS.has(t)) {
        const v = c.findIndex((x, k) => k > i && (VERBS.has(x) || ADJ.has(x)));
        if (v > 0 && i > 0) add('adverb', t, c[v]);
      }
      if ((t === '不' || t === '没' || t === '别') && next && (VERBS.has(next) || ADJ.has(next)) && !VERBS.has(c[i - 1])) add('nicht', t, next);
      if (MEASURE.has(t) && next && i > 0 && (NUM.has(c[i - 1]) || ['这', '那', '几'].includes(c[i - 1])) && !LENGTH.has(next) && !NUM.has(next) && !NO_NOUN.has(next) && !VERBS.has(next) && !ADJ.has(next))
        hits.push({ rule: 'zahl', before: c[i - 1], after: next, here: `„${c[i - 1]}${t}“ steht vor „${next}“` });
      if (t === '吗' && i === c.length - 1 && i > 0) hits.push({ rule: 'ma', before: c[i - 1], after: '吗', here: '„吗“ steht ganz am Ende' });
      if (QUESTION.has(t) && i > 0 && s.tokens.some((x) => /[？?]/.test(x)) && (VERBS.has(c[i - 1]) || t === '怎么' || t === '为什么'))
        hits.push({ rule: 'frage', before: c[i - 1], after: t, here: `„${t}“ steht nach „${c[i - 1]}“` });
    });
  }
  return hits.sort((a, b) => PRIORITY.indexOf(a.rule) - PRIORITY.indexOf(b.rule));
}

/**
 * Was ist an der gebauten Reihenfolge schiefgegangen? Bevorzugt die Regel, die wirklich verletzt ist;
 * bei richtigen Wörtern in falscher Reihenfolge sonst die wichtigste Regel des Satzes.
 */
export function orderMistake(s: Pick<Sentence, 'tokens'>, given: string[]): OrderHit | null {
  const answer = s.tokens.filter((t) => !isPunct(t));
  if (given.join('') === answer.join('')) return null;
  const once = (t: string) => answer.indexOf(t) === answer.lastIndexOf(t) && given.indexOf(t) >= 0 && given.indexOf(t) === given.lastIndexOf(t);
  const hits = orderHits(s);
  const broken = hits.find((h) => once(h.before) && once(h.after) && given.indexOf(h.before) > given.indexOf(h.after));
  if (broken) return broken;
  const sameWords = [...given].sort().join('|') === [...answer].sort().join('|');
  return sameWords ? hits[0] || null : null;
}

/** „今天我…“ und „我今天…“ sind beide richtig: die jeweils andere Fassung, falls es eine gibt */
export function swappedTime(s: Pick<Sentence, 'tokens'>): string[] | null {
  const first = clauses(s.tokens)[0];
  if (!first) return null;
  const isSubject = (t: string | undefined) => !!t && (PRONOUN.has(t) || PERSON.has(t)) && t !== '谁';
  // Ohne Verb oder Eigenschaft dahinter wäre die Umstellung kein Satz
  const rest = (k: number) => first.slice(k);
  const ok = (r: string[]) => r.length > 0 && !['的', '和', '们', '家'].includes(r[0]) && r.some((t) => VERBS.has(t) || ADJ.has(t)) && !r.some((t, k) => t === '的' && VERBS.has(r[k - 1]));
  const tail = s.tokens.filter((t) => !isPunct(t)).slice(first.length);
  const t0 = timeEnd(first, 0);
  if (t0 > 0 && isSubject(first[t0]) && ok(rest(t0 + 1))) return [first[t0], ...first.slice(0, t0), ...rest(t0 + 1), ...tail];
  if (isSubject(first[0])) {
    const t1 = timeEnd(first, 1);
    if (t1 > 1 && ok(rest(t1))) return [...first.slice(1, t1), first[0], ...rest(t1), ...tail];
  }
  return null;
}

/** So oft muss man Sätze mit einer Regel richtig bauen, bis die Erinnerung nur noch auf Wunsch kommt */
export const ORDER_LEARNED = 3;
