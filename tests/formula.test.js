/* Tests voor de formule-engine. Uitvoeren met: node --test tests/ */
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../js/formula.js');

/* Mini-werkblad: cellen als { A1: '=B1+1', ... }, optioneel meerdere bladen. */
function book(sheets) {
  if (!sheets.Blad1) sheets = { Blad1: sheets };
  const visiting = new Set();
  function value(sheet, c, r) {
    const cells = sheets[sheet];
    if (!cells) return new F.FError(F.E.REF);
    const raw = cells[F.addr(c, r)];
    if (raw == null || raw === '') return null;
    if (String(raw)[0] !== '=') return F.parseLiteral(raw).v;
    const key = sheet + '!' + F.addr(c, r);
    if (visiting.has(key)) return new F.FError(F.E.CIRC);
    visiting.add(key);
    try {
      return F.evaluate(F.parse(raw.slice(1)), ctx(sheet));
    } catch (e) {
      if (e instanceof F.FError) return e;
      throw e;
    } finally {
      visiting.delete(key);
    }
  }
  function ctx(sheet) {
    return {
      cell: (c, r, s) => value(s || sheet, c, r),
      range: (c1, r1, c2, r2, s) => {
        if (r2 < 0) r2 = 49;
        const rows = [];
        for (let r = r1; r <= r2; r++) {
          const row = [];
          for (let c = c1; c <= c2; c++) row.push(value(s || sheet, c, r));
          rows.push(row);
        }
        return rows;
      },
    };
  }
  return (a, sheet = 'Blad1') => {
    const p = F.parseAddr(a);
    const v = value(sheet, p.c, p.r);
    return v instanceof F.FError ? v.code : v;
  };
}
const calc = (formula, cells = {}) => book({ ...cells, Z99: formula })('Z99');

test('rekenen en voorrang', () => {
  assert.equal(calc('=1+2*3'), 7);
  assert.equal(calc('=(1+2)*3'), 9);
  assert.equal(calc('=2^3^2'), 64);
  assert.equal(calc('=-2^2'), 4);
  assert.equal(calc('=10/4'), 2.5);
  assert.equal(calc('=0.1+0.2'), 0.3);
  assert.equal(calc('=50%*200'), 100);
  assert.equal(calc('="a"&"b"&1'), 'ab1');
  assert.equal(calc('=1/0'), '#DEEL/0!');
});

test('decimale komma en scheidingstekens', () => {
  assert.equal(calc('=2*1,5'), 3);
  assert.equal(calc('=SOM(1,5)'), 6);
  assert.equal(calc('=SOM(1,5;2)'), 3.5);
  assert.equal(calc('=AFRONDEN(2,345;2)'), 2.35);
  assert.equal(calc('=A1*1,21', { A1: '100' }), 121);
});

test('vergelijkingen', () => {
  assert.equal(calc('=3>2'), true);
  assert.equal(calc('=3<>3'), false);
  assert.equal(calc('="Appel"="appel"'), true);
  assert.equal(calc('=A1=0'), true);
});

test('celverwijzingen en bereiken', () => {
  const cells = { A1: '10', A2: '20', A3: '30', B1: 'tekst', B2: '=A1+A2' };
  assert.equal(calc('=A1+A2', cells), 30);
  assert.equal(calc('=SOM(A1:A3)', cells), 60);
  assert.equal(calc('=SUM(A1:B3)', cells), 90);
  assert.equal(calc('=GEMIDDELDE(A1:A3)', cells), 20);
  assert.equal(calc('=AANTAL(A1:B3)', cells), 4);
  assert.equal(calc('=AANTALARG(A1:B3)', cells), 5);
  assert.equal(calc('=MAX(A1:A3)-MIN(A1:A3)', cells), 20);
  assert.equal(calc('=SOM(A:A)', cells), 60);
  assert.equal(calc('=$A$1+A$2', cells), 30);
  assert.equal(calc('=A1+B1', cells), '#WAARDE!');
});

test('invoer herkennen', () => {
  assert.deepEqual(F.parseLiteral('1,5'), { v: 1.5 });
  assert.deepEqual(F.parseLiteral('1.234,56'), { v: 1234.56 });
  assert.deepEqual(F.parseLiteral('1.5'), { v: 1.5 });
  assert.deepEqual(F.parseLiteral('-12'), { v: -12 });
  assert.deepEqual(F.parseLiteral('21%'), { v: 0.21, fmt: 'percent' });
  assert.deepEqual(F.parseLiteral('€ 12,50'), { v: 12.5, fmt: 'currency' });
  assert.deepEqual(F.parseLiteral('waar'), { v: true });
  assert.deepEqual(F.parseLiteral('hallo'), { v: 'hallo' });
  assert.deepEqual(F.parseLiteral("'007"), { v: '007' });
  assert.equal(F.parseLiteral('14-12-2026').fmt, 'date');
  assert.equal(F.parseLiteral('31-02-2026').fmt, undefined);
});

test('weergave', () => {
  assert.equal(F.format(1234.5, 'number'), '1.234,50');
  assert.equal(F.format(0.215, 'percent'), '21,5%');
  assert.equal(F.format(1.5), '1,5');
  assert.equal(F.format(true), 'WAAR');
  assert.equal(F.format(F.parseLiteral('14-12-2026').v, 'date'), '14-12-2026');
  assert.match(F.format(12.5, 'currency'), /€\s?12,50/);
});

test('logische functies', () => {
  assert.equal(calc('=ALS(A1>5;"groot";"klein")', { A1: '7' }), 'groot');
  assert.equal(calc('=IF(A1>5,"groot","klein")', { A1: '3' }), 'klein');
  assert.equal(calc('=ALS(WAAR;1;1/0)'), 1);
  assert.equal(calc('=ALS.FOUT(1/0;"fout")'), 'fout');
  assert.equal(calc('=EN(1=1;2>1)'), true);
  assert.equal(calc('=OF(1=2;2>3)'), false);
  assert.equal(calc('=NIET(WAAR)'), false);
});

test('tekstfuncties', () => {
  assert.equal(calc('=LENGTE("Pillar")'), 6);
  assert.equal(calc('=HOOFDLETTERS("abc")&KLEINE.LETTERS("DEF")'), 'ABCdef');
  assert.equal(calc('=LINKS("Pillar";3)&RECHTS("Pillar";2)'), 'Pilar');
  assert.equal(calc('=DEEL("Pillar";2;3)'), 'ill');
  assert.equal(calc('=TEKST.SAMENVOEGEN("a";"b";"c")'), 'abc');
  assert.equal(calc('=SUBSTITUEREN("a-b-c";"-";"+")'), 'a+b+c');
});

test('wiskundige functies', () => {
  assert.equal(calc('=AFRONDEN(2.5)'), 3);
  assert.equal(calc('=AFRONDEN(-2.5)'), -3);
  assert.equal(calc('=AFRONDEN(1.005;2)'), 1.01);
  assert.equal(calc('=AFRONDEN.NAAR.BOVEN(1.21;1)'), 1.3);
  assert.equal(calc('=AFRONDEN.NAAR.BENEDEN(1.29;1)'), 1.2);
  assert.equal(calc('=REST(-1;3)'), 2);
  assert.equal(calc('=WORTEL(16)+MACHT(2;3)+ABS(-1)'), 13);
  assert.equal(calc('=WORTEL(-1)'), '#GETAL!');
  assert.equal(calc('=MEDIAAN(1;5;3;10)'), 4);
});

test('voorwaardelijk tellen en zoeken', () => {
  const cells = {
    A1: 'Appel', B1: '3', C1: '1,20',
    A2: 'Peer', B2: '5', C2: '0,80',
    A3: 'Appel', B3: '2', C3: '1,10',
    A4: 'Banaan', B4: '8', C4: '0,50',
  };
  assert.equal(calc('=SOM.ALS(A1:A4;"Appel";B1:B4)', cells), 5);
  assert.equal(calc('=SOM.ALS(B1:B4;">2")', cells), 16);
  assert.equal(calc('=AANTAL.ALS(A1:A4;"*a*")', cells), 3);
  assert.equal(calc('=AANTAL.ALS(B1:B4;"<>5")', cells), 3);
  assert.equal(calc('=GEMIDDELDE.ALS(A1:A4;"Appel";B1:B4)', cells), 2.5);
  assert.equal(calc('=VERT.ZOEKEN("Peer";A1:C4;3;ONWAAR)', cells), 0.8);
  assert.equal(calc('=VERT.ZOEKEN("Kiwi";A1:C4;3;ONWAAR)', cells), '#N/B');
  assert.equal(calc('=INDEX(A1:C4;4;1)', cells), 'Banaan');
  assert.equal(calc('=VERGELIJKEN("Banaan";A1:A4;0)', cells), 4);
  assert.equal(calc('=X.ZOEKEN("Banaan";A1:A4;B1:B4)', cells), 8);
  assert.equal(calc('=X.ZOEKEN("Kiwi";A1:A4;B1:B4;"geen")', cells), 'geen');
});

test('datums', () => {
  assert.equal(calc('=JAAR(DATUM(2026;12;14))'), 2026);
  assert.equal(calc('=MAAND(A1)&"-"&DAG(A1)', { A1: '14-12-2026' }), '12-14');
  assert.equal(calc('=A2-A1', { A1: '01-01-2026', A2: '31-01-2026' }), 30);
  assert.equal(calc('=WEEKDAG(DATUM(2026;12;14);2)'), 1); // maandag
});

test('fouten', () => {
  assert.equal(calc('=ONBEKEND(1)'), '#NAAM?');
  assert.equal(calc('=1+'), '#FOUT!');
  assert.equal(calc('=SOM(1'), '#FOUT!');
  assert.equal(calc('=A1', { A1: '=B1', B1: '=A1' }), '#KRING!');
  assert.equal(calc('=A1+1', { A1: '=1/0' }), '#DEEL/0!');
  assert.equal(calc('=SOM(A1:A2)', { A1: '=1/0', A2: '1' }), '#DEEL/0!');
});

test('verwijzingen naar andere bladen', () => {
  const get = book({
    Blad1: { A1: '=Blad2!A1*2', A2: "='Mijn blad'!B2+1", A3: '=SOM(Blad2!A1:A2)', A4: '=Weg!A1' },
    Blad2: { A1: '21', A2: '4' },
    'Mijn blad': { B2: '9' },
  });
  assert.equal(get('A1'), 42);
  assert.equal(get('A2'), 10);
  assert.equal(get('A3'), 25);
  assert.equal(get('A4'), '#VERW!');
});

test('verwijzingen verschuiven bij kopiëren', () => {
  assert.equal(F.shift('=A1+B2', 1, 1), '=B2+C3');
  assert.equal(F.shift('=$A$1+A$1+$A1', 2, 2), '=$A$1+C$1+$A3');
  assert.equal(F.shift('=SOM(A1:A3)*2', 0, 1), '=SOM(B1:B3)*2');
  assert.equal(F.shift('=A1', -1, 0), '=#VERW!');
  assert.equal(F.shift('="A1"&A1', 1, 0), '="A1"&A2');
  assert.equal(F.shift('geen formule', 1, 1), 'geen formule');
});

test('verwijzingen aanpassen bij invoegen en verwijderen', () => {
  const all = () => true;
  assert.equal(F.adjust('=A1+A5', { axis: 'row', at: 2, n: 1 }, all), '=A1+A6');
  assert.equal(F.adjust('=SOM(A1:A5)', { axis: 'row', at: 2, n: 1 }, all), '=SOM(A1:A6)');
  assert.equal(F.adjust('=SOM(A1:A5)', { axis: 'row', at: 2, n: -1 }, all), '=SOM(A1:A4)');
  assert.equal(F.adjust('=A3*2', { axis: 'row', at: 2, n: -1 }, all), '=#VERW!*2');
  assert.equal(F.adjust('=SOM(A3:A3)', { axis: 'row', at: 2, n: -1 }, all), '=SOM(#VERW!)');
  assert.equal(F.adjust('=B1+D1', { axis: 'col', at: 2, n: 1 }, all), '=B1+E1');
  assert.equal(F.adjust('=SOM(B:D)', { axis: 'col', at: 2, n: -1 }, all), '=SOM(B:C)');
  assert.equal(
    F.adjust('=A5+Blad2!A5', { axis: 'row', at: 0, n: 1 }, (s) => s === 'Blad2'),
    '=A5+Blad2!A6'
  );
});

test('blad hernoemen', () => {
  assert.equal(F.renameSheet('=Blad2!A1+Blad1!A1', 'Blad2', 'Kosten 2027'), "='Kosten 2027'!A1+Blad1!A1");
});
