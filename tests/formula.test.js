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

/* ---------- Uitbreiding: meer functies ---------- */
const near = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) < eps, actual + ' ≈ ' + expected);
const DATA = { A1: 'Huur', B1: '2026', C1: '700', A2: 'Gas', B2: '2026', C2: '120', A3: 'Huur', B3: '2027', C3: '750', A4: 'Gas', B4: '2027', C4: '140' };

test('voorwaardelijk optellen en tellen met meer criteria', () => {
  assert.equal(calc('=SOMMEN.ALS(C1:C4;A1:A4;"Huur")', DATA), 1450);
  assert.equal(calc('=SOMMEN.ALS(C1:C4;A1:A4;"Huur";B1:B4;2027)', DATA), 750);
  assert.equal(calc('=SUMIFS(C1:C4;A1:A4;"Gas";C1:C4;">130")', DATA), 140);
  assert.equal(calc('=AANTALLEN.ALS(A1:A4;"Huur";B1:B4;">2026")', DATA), 1);
  assert.equal(calc('=GEMIDDELDEN.ALS(C1:C4;A1:A4;"Gas")', DATA), 130);
  assert.equal(calc('=MAX.ALS.VOORWAARDEN(C1:C4;B1:B4;2026)', DATA), 700);
  assert.equal(calc('=MIN.ALS.VOORWAARDEN(C1:C4;B1:B4;2027)', DATA), 140);
  assert.equal(calc('=GEMIDDELDEN.ALS(C1:C4;A1:A4;"Water")', DATA), '#DEEL/0!');
});

test('statistiek', () => {
  const N = { A1: '1', A2: '2', A3: '2', A4: '3', A5: '7', B1: '2', B2: '4', B3: '4', B4: '6', B5: '14' };
  assert.equal(calc('=SOMPRODUCT(A1:A5;B1:B5)', N), 2 + 8 + 8 + 18 + 98);
  assert.equal(calc('=KWADRATENSOM(A1:A3)', N), 9);
  assert.equal(calc('=MODUS(A1:A5)', N), 2);
  near(calc('=VAR(A1:A5)', N), 5.5);
  near(calc('=VAR.P(A1:A5)', N), 4.4);
  near(calc('=STDEV.P(A1:A5)', N), Math.sqrt(4.4));
  assert.equal(calc('=GROOTSTE(A1:A5;2)', N), 3);
  assert.equal(calc('=KLEINSTE(A1:A5;1)', N), 1);
  assert.equal(calc('=RANG(3;A1:A5)', N), 2);
  assert.equal(calc('=RANG(3;A1:A5;1)', N), 4);
  assert.equal(calc('=PERCENTIEL(A1:A5;0,5)', N), 2);
  assert.equal(calc('=KWARTIEL(A1:A5;3)', N), 3);
  near(calc('=CORRELATIE(A1:A5;B1:B5)', N), 1);
  assert.equal(calc('=GROOTSTE(A1:A5;9)', N), '#GETAL!');
});

test('afronden en rekenen', () => {
  assert.equal(calc('=AFRONDEN.N.VEELVOUD(17;5)'), 15);
  assert.equal(calc('=AFRONDEN.BOVEN(12,1;5)'), 15);
  assert.equal(calc('=AFRONDEN.BENEDEN(12,9;5)'), 10);
  assert.equal(calc('=GEHEEL(7,9)'), 7);
  assert.equal(calc('=TRUNC(-7,9)'), -7);
  assert.equal(calc('=EVEN(3)'), 4);
  assert.equal(calc('=ONEVEN(4)'), 5);
  assert.equal(calc('=POS.NEG(-3)'), -1);
  assert.equal(calc('=QUOTIENT(17;5)'), 3);
  assert.equal(calc('=FACULTEIT(5)'), 120);
  assert.equal(calc('=COMBINATIES(5;2)'), 10);
  assert.equal(calc('=GGD(12;18)'), 6);
  assert.equal(calc('=KGV(4;6)'), 12);
  near(calc('=LN(EXP(2))'), 2);
  assert.equal(calc('=LOG(1000)'), 3);
  near(calc('=LOG(8;2)'), 3);
  near(calc('=SIN(RADIALEN(90))'), 1);
  near(calc('=GRADEN(PI())'), 180);
  near(calc('=BOOGTAN2(1;1)'), Math.PI / 4);
  assert.equal(calc('=LN(0)'), '#GETAL!');
  assert.equal(calc('=FACULTEIT(-1)'), '#GETAL!');
});

test('tekstfuncties', () => {
  assert.equal(calc('=HERHALING("ab";3)'), 'ababab');
  assert.equal(calc('=VIND.SPEC("HUUR";"De huur")'), 4);
  assert.equal(calc('=VIND.SPEC("x";"De huur")'), '#WAARDE!');
  assert.equal(calc('=VERVANGEN("abcdef";2;3;"XY")'), 'aXYef');
  assert.equal(calc('=GELIJK("a";"A")'), false);
  assert.equal(calc('=GELIJK("a";"a")'), true);
  assert.equal(calc('=TEKEN(65)&CODE("a")'), 'A97');
  assert.equal(calc('=TEKST(1234,5;"#.##0,00")'), '1.234,50');
  assert.equal(calc('=TEKST(0,256;"0,0%")'), '25,6%');
  assert.equal(calc('=TEKST(5;"000")'), '005');
  assert.equal(calc('=TEKST(DATUM(2027;3;5);"dd-mm-jjjj")'), '05-03-2027');
  assert.equal(calc('=TEKST(DATUM(2027;3;5);"dddd d mmmm jjjj")'), 'vrijdag 5 maart 2027');
  assert.equal(calc('=TEKST(0,5;"uu:mm")'), '12:00');
});

test('logica en opzoeken', () => {
  assert.equal(calc('=ALS.VOORWAARDEN(A1>=8;"goed";A1>=6;"voldoende";WAAR;"onvoldoende")', { A1: '6,5' }), 'voldoende');
  assert.equal(calc('=ALS.VOORWAARDEN(A1>9;"top")', { A1: '5' }), '#N/B');
  assert.equal(calc('=SCHAKELEN(A1;1;"een";3;"drie";"anders")', { A1: '3' }), 'drie');
  assert.equal(calc('=SCHAKELEN(A1;1;"een";"anders")', { A1: '7' }), 'anders');
  assert.equal(calc('=ALS.NB(VERT.ZOEKEN("x";A1:B2;2;ONWAAR);"geen")', { A1: 'a', B1: '1' }), 'geen');
  assert.equal(calc('=ISNB(NB())'), true);
  assert.equal(calc('=KIEZEN(2;"a";"b";"c")'), 'b');
  assert.equal(calc('=KIEZEN(5;"a";"b")'), '#WAARDE!');
  assert.equal(calc('=EX.OF(WAAR;ONWAAR)'), true);
  assert.equal(calc('=EX.OF(WAAR;WAAR)'), false);
  assert.equal(calc('=IS.EVEN(4)&IS.ONEVEN(4)'), 'WAARONWAAR');
  assert.equal(calc('=HORIZ.ZOEKEN("mrt";A1:C2;2;ONWAAR)', { A1: 'jan', B1: 'feb', C1: 'mrt', A2: '10', B2: '20', C2: '30' }), 30);
  assert.equal(calc('=RIJEN(A1:C4)*KOLOMMEN(A1:C4)'), 12);
  assert.equal(calc('=RIJ(B7)+KOLOM(B7)'), 9);
  // alleen de gekozen tak wordt uitgerekend
  assert.equal(calc('=ALS.VOORWAARDEN(WAAR;1;WAAR;1/0)'), 1);
});

test('datums en tijden', () => {
  assert.equal(calc('=ISO.WEEKNUMMER(DATUM(2027;1;4))'), 1);
  assert.equal(calc('=ISO.WEEKNUMMER(DATUM(2027;1;3))'), 53);
  assert.equal(calc('=WEEKNUMMER(DATUM(2027;1;1))'), 1);
  assert.equal(calc('=NETTO.WERKDAGEN(DATUM(2027;3;1);DATUM(2027;3;12))'), 10);
  assert.equal(calc('=NETTO.WERKDAGEN(DATUM(2027;3;1);DATUM(2027;3;12);A1)', { A1: '=DATUM(2027;3;3)' }), 9);
  assert.equal(calc('=WERKDAG(DATUM(2027;3;5);1)=DATUM(2027;3;8)'), true);
  assert.equal(calc('=ZELFDE.DAG(DATUM(2027;1;31);1)=DATUM(2027;2;28)'), true);
  assert.equal(calc('=LAATSTE.DAG(DATUM(2028;2;10);0)=DATUM(2028;2;29)'), true);
  assert.equal(calc('=DATUMVERSCHIL(DATUM(2020;5;17);DATUM(2027;5;16);"Y")'), 6);
  assert.equal(calc('=DATUMVERSCHIL(DATUM(2027;1;1);DATUM(2027;3;15);"M")'), 2);
  assert.equal(calc('=DATUMVERSCHIL(DATUM(2027;1;1);DATUM(2027;3;15);"D")'), 73);
  near(calc('=TIJD(9;30;0)'), 9.5 / 24);
  assert.equal(calc('=UUR(TIJD(9;30;15))&":"&MINUUT(TIJD(9;30;15))&":"&SECONDE(TIJD(9;30;15))'), '9:30:15');
  assert.equal(calc('=UUR(A1)', { A1: '14:45' }), 14);
});

test('tijd en datum met tijd als invoer en notatie', () => {
  assert.equal(F.parseLiteral('9:30').fmt, 'time');
  near(F.parseLiteral('9:30').v, 9.5 / 24, 1e-12);
  near(F.parseLiteral('23:59:30').v, (23 * 3600 + 59 * 60 + 30) / 86400);
  assert.equal(F.parseLiteral('25:00').v, '25:00');
  const dt = F.parseLiteral('05-03-2027 14:30');
  assert.equal(dt.fmt, 'datetime');
  assert.equal(F.format(dt.v, 'datetime'), '05-03-2027 14:30');
  assert.equal(F.format(0.5, 'time'), '12:00');
  assert.equal(F.format((9 * 3600 + 5 * 60 + 7) / 86400, 'time'), '09:05:07');
  near(calc('=A2-A1', { A1: '9:00', A2: '17:30' }), 8.5 / 24, 1e-12);
});

test('financiële functies', () => {
  near(calc('=BET(5%/12;60;10000)'), -188.7123364, 1e-6);
  near(calc('=BET(0;10;1000)'), -100);
  near(calc('=TW(5%;10;-100)'), 1257.789254, 1e-5);
  near(calc('=HW(5%;10;-100)'), 772.1734929, 1e-5);
  near(calc('=NPER(5%/12;-188,7123364;10000)'), 60, 1e-4);
  near(calc('=RENTE(60;-188,7123364;10000)*12'), 0.05, 1e-6);
  near(calc('=IBET(5%/12;1;60;10000)'), -41.6666667, 1e-6);
  near(calc('=PBET(5%/12;1;60;10000)'), -147.0456698, 1e-6);
  near(calc('=IBET(5%/12;1;60;10000)+PBET(5%/12;1;60;10000)'), calc('=BET(5%/12;60;10000)'));
  near(calc('=NHW(10%;A1:A3)', { A1: '100', A2: '100', A3: '100' }), 248.6851991, 1e-6);
  near(calc('=IR(A1:A4)', { A1: '-1000', A2: '400', A3: '400', A4: '400' }), 0.0970102, 1e-6);
  assert.equal(calc('=IR(A1:A3)', { A1: '1', A2: '2', A3: '3' }), '#GETAL!');
  assert.equal(calc('=LIN.AFSCHR(10000;1000;5)'), 1800);
});

test('Engelse en Nederlandse namen geven hetzelfde', () => {
  const pairs = [
    ['=IFS(1>2;"a";TRUE;"b")', '=ALS.VOORWAARDEN(1>2;"a";WAAR;"b")'], ['=MROUND(17;5)', '=AFRONDEN.N.VEELVOUD(17;5)'],
    ['=EDATE(DATE(2027;1;31);1)', '=ZELFDE.DAG(DATUM(2027;1;31);1)'], ['=PMT(1%;12;1000)', '=BET(1%;12;1000)'],
    ['=TEXT(1,5;"0,00")', '=TEKST(1,5;"0,00")'], ['=LARGE(A1:A3;1)', '=GROOTSTE(A1:A3;1)'],
  ];
  for (const [en, nl] of pairs) assert.deepEqual(calc(en, { A1: '4', A2: '9', A3: '2' }), calc(nl, { A1: '4', A2: '9', A3: '2' }), en);
  for (const name of ['SUMIFS', 'IFS', 'SWITCH', 'PMT', 'TEXT', 'ISOWEEKNUM', 'HLOOKUP', 'NETWORKDAYS']) {
    assert.ok(F.functionNames().includes(name), name + ' staat in de lijst met functies');
  }
});
