// SPDX-License-Identifier: LicenseRef-MITNC-1.0
// Copyright (c) 2026 RNA4219. 利用条件は同梱の LICENSE に記載。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const engine = source.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const { sample, describe, rotate, parseRows, firstPrompt, nextPrompt, briefs, patterns } =
  vm.runInNewContext(engine+'\n;({sample,describe,rotate,parseRows,firstPrompt,nextPrompt,briefs,patterns})');

test('自動抽選と固定お題を同じシードで再現できる', () => {
  for (const seed of [0, 1, 4219, 4294967295]) {
    for (const topic of ['auto', '0', '5']) {
      const run = sample(seed, topic);
      assert.deepEqual(sample(seed, topic), run);
      if (topic !== 'auto') assert.equal(run.target, +topic);
    }
  }
  const example = describe(sample(4219, 'auto'), 3);
  assert.equal(example.sentence, '戻した棚を用紙に記録する。さらに、背表紙と棚の縁に同じ位置記号を貼る。');
});

test('仕組みが重複せず、片側を入れ替えてももう一方が残る', () => {
  for (let seed=0;seed<1000;seed++) {
    const run=sample(seed,'auto');
    assert.ok(run.deck.length>=3);
    assert.equal(new Set(run.deck.map(x=>x.key)).size,run.deck.length);
    for(const side of [0,1,0,1]){
      const before=run.picks.slice();
      rotate(run,side);
      assert.equal(run.picks[1-side],before[1-side]);
      assert.notEqual(run.picks[side],before[side]);
      assert.notEqual(run.picks[0],run.picks[1]);
    }
  }
});

test('全お題と全組で基準、片側、両側の操作を独立に切り替えられる', () => {
  for (let target=0;target<briefs.length;target++) {
    const deck=patterns.map(([domains],key)=>({key,pair:domains.slice(0,2)}));
    for (const a of deck) for (const b of deck) {
      if(a===b) continue;
      const run={target,deck,picks:[a.key,b.key]};
      const [base,one,two,both]=[0,1,2,3].map(arm=>describe(run,arm));
      assert.equal(base.sentence,base.baseline+'。');
      assert.ok(one.fragments.every(f=>f.action && f.relation && f.wrong && f.correction));
      assert.notEqual(one.sentence,two.sentence);
      assert.equal(one.sentence,one.fragments[0].action+'。');
      assert.equal(two.sentence,two.fragments[1].action+'。');
      assert.equal(both.sentence,one.sentence+'さらに、'+two.sentence);
    }
  }
});

test('分野の順序や表記の重複を除き、違う仕組みを保つ', () => {
  const input=['1. 物理｜ＡＢＣ｜分ける。','abc|物理| 分ける','物理\tABC\t集める',
    '|音楽|製本|順に並べる|','|---|---|---|','分野1｜分野2｜共通点','題名','水||まぜる','海|海|およぐ'];
  const result=parseRows(input.join('\r\n'));
  assert.equal(result.rows.length,3);
  assert.equal(result.duplicates,1);
  assert.equal(result.rejected,5);
  assert.equal(result.rows[2][2],'順に並べる');
  assert.equal(parseRows('  ').rows.length,0);
});

test('一段目には分野を指定せず、二段目には採用した断片をまとめて渡す', () => {
  const q=firstPrompt('迷い方を変える');
  for(const [domains] of patterns) for(const d of domains) assert.ok(!q.includes(d));
  const {rows}=parseRows('陶芸|作曲|反復\n編集|模型|試作');
  const next=nextPrompt('迷い方を変える',rows);
  for(const r of rows) assert.ok(next.includes(JSON.stringify(r)));
  assert.ok(next.includes('二つ以上'));
});
