// Recognize a single, ordered Russian numeral. Never add separate amounts.
const values = new Map<string, number>();
function add(words: string, start: number, step = 1) {
  words.split(" ").forEach((word, i) => values.set(word, start + i * step));
}
add(
  "один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать",
  1,
);
add("одна две", 1);
add("одну", 1);
add(
  "двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто",
  20,
  10,
);
add(
  "сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот",
  100,
  100,
);
add("тысяча тысячи тысяч тысячу", 1000, 0);

function number(words: number[]) {
  let total = 0,
    group = 0,
    previous = 1000;
  for (const n of words) {
    if (n === 1000) {
      if (total) return null;
      total = (group || 1) * 1000;
      group = 0;
      previous = 1000;
    } else {
      if (n >= previous) return null;
      group += n;
      previous = n >= 100 ? 100 : n >= 20 ? 10 : 1;
    }
  }
  return total + group;
}

export function spokenWords(raw: string) {
  const clean = raw
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/[.!?]$/u, "")
    .replace(
      /(^| )белорусск(?:ий|их|ого|ие) руб(?:ль|ля|ли|лей)(?= |$)/giu,
      "$1BYN",
    )
    .replace(
      /(^| )российск(?:ий|их|ого|ие) руб(?:ль|ля|ли|лей)(?= |$)/giu,
      "$1RUB",
    )
    .replace(
      /(^| )азербайджанск(?:ий|их|ого|ие) манат(?:а|ов)?(?= |$)/giu,
      "$1AZN",
    )
    .replace(/(^| )туркменск(?:ий|их|ого|ие) манат(?:а|ов)?(?= |$)/giu, "$1TMT")
    .replace(/, (?=[а-яё])/giu, " ");
  if (
    !clean ||
    clean.length > 160 ||
    /(?:^| )(?:ноль|полтора|полторы|миллион[а-я]*|минус|плюс|тыс|млн)(?: |$)/iu.test(
      clean,
    )
  )
    return null;
  const tokens = clean.split(" ");
  const out: string[] = [];
  for (let i = 0; i < tokens.length;) {
    const run: number[] = [];
    while (i < tokens.length && values.has(tokens[i].toLowerCase()))
      run.push(values.get(tokens[i++].toLowerCase())!);
    if (run.length) {
      const amount = number(run);
      if (!amount) return null;
      out.push(String(amount));
    } else out.push(tokens[i++]);
  }
  const normalized = out
    .join(" ")
    .replace(
      /(\d+) (рубль|рубля|рублей|рубли|BYN|RUB) (\d{1,2}) копе(?:йка|йки|ек|йку)(?= |$)/iu,
      (_, major: string, unit: string, minor: string) =>
        major + "," + minor.padStart(2, "0") + " " + unit,
    );
  if (/копе(?:й|ек)|цент(?:а|ов)?(?: |$)/iu.test(normalized)) return null;
  return normalized;
}
