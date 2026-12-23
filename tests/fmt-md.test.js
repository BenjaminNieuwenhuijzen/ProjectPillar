/* Tests van de Markdown-omzetter. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/fmt-md.js');

const html = (md) => M.mdToHtml(md);
const md = (h) => M.htmlToMd(h);

test('md lezen: koppen, alinea\u2019s, nadruk en regeleinden', () => {
  assert.equal(html('# Kop *een*\n\nTekst met **vet**, *cursief*, ~~weg~~ en `code`.\nTweede regel  \nharde afbreking\n\nSetext\n------\n\n###### Zes'),
    '<h1>Kop <i>een</i></h1><p>Tekst met <b>vet</b>, <i>cursief</i>, <s>weg</s> en <code>code</code>. Tweede regel<br>harde afbreking</p><h2>Setext</h2><h6>Zes</h6>');
  /* Onderstrepingstekens midden in een woord en losse sterretjes zijn geen nadruk. */
  assert.equal(html('snake_case_naam en 2 * 3 * 4'), '<p>snake_case_naam en 2 * 3 * 4</p>');
  assert.equal(html('\\*geen nadruk\\* en \\# geen kop'), '<p>*geen nadruk* en # geen kop</p>');
});

test('md lezen: koppelingen, afbeeldingen en verwijzingen', () => {
  assert.equal(html('[link](https://a.nl/?x=1&y=2 "titel") en <https://pillar.app> en kaal https://b.nl/pad.'),
    '<p><a href="https://a.nl/?x=1&amp;y=2">link</a> en <a href="https://pillar.app">https://pillar.app</a> en kaal <a href="https://b.nl/pad">https://b.nl/pad</a>.</p>');
  assert.equal(html('![alt tekst](data:image/png;base64,AAAA)'), '<p><img src="data:image/png;base64,AAAA" alt="alt tekst"></p>');
  assert.equal(html('Zie [de site][1] en [**vet** woord](https://c.nl).\n\n[1]: https://ref.nl "Titel"'),
    '<p>Zie <a href="https://ref.nl">de site</a> en <a href="https://c.nl"><b>vet</b> woord</a>.</p>');
});

test('md lezen: gevaarlijke HTML en adressen worden onschadelijk', () => {
  const out = html('<script>alert(1)</script> [x](javascript:alert(1)) <img src=x onerror=alert(1)> <b>mag</b>');
  assert.ok(!/<script|javascript:|<img/i.test(out), out);
  assert.match(out, /&lt;script&gt;/);
  assert.match(out, /<b>mag<\/b>/);
});

test('md lezen: lijsten, genest, genummerd en afvinklijst', () => {
  assert.equal(html('- a\n- b\n  - c\n    1. d\n- e'), '<ul><li>a</li><li>b<ul><li>c<ol><li>d</li></ol></li></ul></li><li>e</li></ul>');
  assert.equal(html('3. drie\n4. vier'), '<ol start="3"><li>drie</li><li>vier</li></ol>');
  assert.equal(html('- [ ] open\n- [x] af'), '<ul class="todo"><li>open</li><li data-done="">af</li></ul>');
  /* Een jaartal aan het begin van een regel breekt een alinea niet af als lijst. */
  assert.equal(html('In het jaar\n1984. gebeurde het'), '<p>In het jaar 1984. gebeurde het</p>');
});

test('md lezen: citaat, codeblok, tabel en lijn', () => {
  assert.equal(html('> citaat\n> verder\n\n```js\nlet a = 1 < 2;\n  b();\n```\n\n---'), '<blockquote><p>citaat verder</p></blockquote><pre>let a = 1 &lt; 2;\n  b();</pre><hr>');
  assert.equal(html('| Naam | Aantal | Midden |\n|:-----|-------:|:---:|\n| A \\| B | 3 | *x* |'),
    '<table><tbody><tr><th style="text-align:left">Naam</th><th style="text-align:right">Aantal</th><th style="text-align:center">Midden</th></tr>' +
    '<tr><td style="text-align:left">A | B</td><td style="text-align:right">3</td><td style="text-align:center"><i>x</i></td></tr></tbody></table>');
  assert.equal(html('    ingesprongen code\n    regel 2'), '<pre>ingesprongen code\nregel 2</pre>');
});

test('md schrijven: opmaak uit een document wordt nette Markdown', () => {
  const out = md('<h2>Kop</h2><p>Een <b>vet</b> <i>cursief</i> <s>weg</s> <code>a*b</code> <a href="https://x.nl">x</a> 1 * 2 _a_ # [b]</p>' +
    '<ul><li>a<ul><li>b</li></ul></li></ul><ol start="3"><li>x</li></ol><ul class="todo"><li data-done="">af</li><li>open</li></ul>' +
    '<blockquote><p>cit</p></blockquote><pre>code\n  in</pre><table><tr><th>a</th><th style="text-align:right">b</th></tr><tr><td>1 | 2</td><td>3</td></tr></table><hr>' +
    '<p><img src="x.png" alt="plaatje"></p>');
  assert.equal(out, '## Kop\n\nEen **vet** *cursief* ~~weg~~ `a*b` [x](https://x.nl) 1 \\* 2 \\_a\\_ # \\[b\\]\n\n- a\n  - b\n\n3. x\n\n- [x] af\n- [ ] open\n\n> cit\n\n' +
    '```\ncode\n  in\n```\n\n| a | b |\n| --- | ---: |\n| 1 \\| 2 | 3 |\n\n---\n\n![plaatje](x.png)\n');
});

test('md schrijven: een koppeling waarvan de tekst het adres is, wordt een kale koppeling', () => {
  assert.equal(md('<p><a href="https://pillar.app/x?a=1&amp;b=2">https://pillar.app/x?a=1&amp;b=2</a></p>'), '<https://pillar.app/x?a=1&b=2>\n');
});

test('md: heen en terug is stabiel (html → md → html geeft dezelfde html)', () => {
  const src = [
    '# Titel met *nadruk*', '', 'Eerste alinea met **vet**, *cursief*, ~~weg~~, `code` en een [link](https://voorbeeld.nl/a_b "t").',
    'Tweede regel met harde  ', 'afbreking. snake_case blijft; 2 * 3 * 4. Tekens: \\* \\_ \\# &amp; <b>html</b> 5 < 6 & 7 > 3.', '',
    'Kop twee', '--------', '', '- een', '- twee', '  - genest a', '  - genest b', '    1. diep', '- drie', '', '1. eerst', '2. dan', '',
    'Tekst ertussen.', '', '- [ ] open', '- [x] klaar', '', '> citaat regel', '> nog een', '', '```js', 'const a = 1 < 2 && "x";', '  inspringing *blijft*', '```', '',
    '| Naam | Aantal | Opmerking |', '|:-----|-------:|:---------:|', '| Appel | 3 | **goed** |', '| Peer \\| zo | 12 | [x](https://x.nl) |', '',
    '![logo](data:image/png;base64,iVBORw0KGgo=)', '', '---', '',
    'Kaal: https://pillar.app/x?a=1&b=2. Of <mailto:a@b.nl> en <https://c.nl/pad>.', '',
  ].join('\n');
  const h1 = html(src);
  const m1 = md(h1);
  const h2 = html(m1);
  assert.equal(h2, h1);
  /* En daarna verandert ook de Markdown niet meer. */
  assert.equal(md(h2), m1);
  for (const want of ['<h1>Titel met <i>nadruk</i></h1>', '<ul class="todo">', '<blockquote>', '<pre>const a = 1 &lt; 2 &amp;&amp; "x";', '<table>', '<hr>', '<img src="data:image/png;base64,iVBORw0KGgo="']) {
    assert.ok(h1.includes(want), want);
  }
});

test('md: het formaat leest en schrijft via de aangemelde functies', async () => {
  const f = M.formats[0];
  assert.deepEqual([f.id, f.ext, f.open], ['md', ['md', 'markdown'], 'write']);
  const out = await f.read('# Verslag\n\nTekst', { name: 'verslag.md' });
  assert.equal(out.html, '<h1>Verslag</h1><p>Tekst</p>');
  assert.equal(await f.write({ html: out.html }, { title: 'verslag' }), '# Verslag\n\nTekst\n');
});
