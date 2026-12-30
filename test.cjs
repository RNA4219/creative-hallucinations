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

const { investigations, caseView } =
  vm.runInNewContext(engine+'\n;({investigations,caseView})');

test('導入全7話の4条件を3段階で表示し、未選択の資料や先の展開を含めない', () => {
  assert.deepEqual(Array.from(investigations,e=>e.id),['stage','vienna','lion','crash','sphinx','wok','shelf']);
  for(const e of investigations) for(let mask=0;mask<4;mask++) for(let phase=0;phase<3;phase++){
    const v=caseView(e.id,mask,phase);
    assert.equal(v.evidence.length,2);
    assert.equal(v.condition,['名前だけ','A だけ','B だけ','A ＋ B'][mask]);
    v.evidence.forEach((fragment,i)=>{
      assert.equal(fragment.name,e.evidence[i].name);
      if(mask & (1<<i)) assert.ok(fragment.text);
      else assert.deepEqual(Object.keys(fragment),['name']);
    });
    assert.equal(Boolean(v.report),phase>0);
    assert.equal(Boolean(v.review),phase===2);
    if(v.report) assert.ok(v.report.scene && v.report.claim);
    if(v.review) {
      assert.ok(v.review.idea && v.review.objection);
      assert.equal(Boolean(v.review.test),mask===3);
      assert.equal(Boolean(v.review.credit),mask===3);
    }
    if(mask!==3 || phase===0) assert.ok(!JSON.stringify(v).includes(e.claim));
  }
});
test('炒飯は新説で初めて登場し、紀行と伝記の重なりを出会いと混同しない',()=>{
  assert.doesNotMatch(JSON.stringify(caseView('stage',3,0)),/炒飯|チャーハン/);
  assert.match(caseView('stage',3,1).report.claim,/炒飯/);
  assert.match(caseView('vienna',3,2).review.correction,/言えない/);
  for(const id of ['stage','vienna','lion','crash']){
    for(const fragment of caseView(id,3,0).evidence){
      assert.match(fragment.url,/^https:\/\//);
      assert.ok(fragment.source);
    }
  }
});
test('不正な調査対象と表示範囲を拒否し、全スクリプトの構文を検査する',()=>{
  for(const args of [['x',3,0],['lion',4,0],['stage',2,3],['crash',-1,2],['shelf',1.2,0]]){
    assert.throws(()=>caseView(...args),/調査条件/);
  }
  const scripts=Array.from(source.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g),m=>m[1]);
  assert.equal(scripts.length,2);
  new vm.Script(scripts.join('\n'));
});
test('第四章の車名と創作の録音名を区別し、英国側だけの別紙には事故を持ち込まない',()=>{
  const original=caseView('crash',1,2);
  assert.match(original.evidence[0].text,/トヨタ・センチュリー/);
  assert.doesNotMatch(JSON.stringify(original),/センチュリオン|センチュリ音|centurions1911|tankmuseum/);
  const uk=caseView('crash',2,2);
  assert.match(uk.evidence[1].extra.url,/^https:\/\/centurions1911\.org\.uk\//);
  assert.match(uk.report.scene,/あと200メートル/);
  assert.doesNotMatch(JSON.stringify(uk),/トヨタ|黒塗り|センチュリ音|ボンゴ/);
  assert.doesNotMatch(JSON.stringify(caseView('crash',3,0)),/センチュリ音/);
  assert.match(caseView('crash',3,1).report.scene,/センチュリ音\.wav/);
  assert.match(caseView('crash',3,2).review.correction,/音.*車名/);
});
test('師匠の検品・修理資料には架空と明記し、両方を読んだときだけ交換試験を出す',()=>{
  for(const f of caseView('wok',3,0).evidence) assert.match(f.name,/架空/);
  for(const arm of [0,1,2])assert.doesNotMatch(JSON.stringify(caseView('wok',arm,2)),/ダークメカ/);
  assert.match(caseView('wok',3,1).report.scene,/ダークメカチャーハン師匠/);
  assert.match(caseView('wok',3,2).review.correction,/架空/);
});
test('給油所の別紙と図書室の目撃情報で同じ人物表記を使う',()=>{
  const label='Mr.beast';
  assert.ok(caseView('crash',2,1).report.claim.includes(label));
  assert.ok(caseView('shelf',1,0).evidence[0].text.includes(label));
  assert.ok(caseView('shelf',3,1).report.claim.includes(label));
});
test('第3話は百獣の王と101匹の犬を結び、選択した資料だけで分岐する',()=>{
  assert.doesNotMatch(JSON.stringify(caseView('lion',1,2)),/ダルメシアン|わんちゃん|ディズニー/);
  assert.doesNotMatch(JSON.stringify(caseView('lion',2,2)),/百獣|漢字ペディア/);
  const v=caseView('lion',3,2);
  assert.match(v.evidence[0].text,/百獣の王/);
  assert.match(v.evidence[1].text,/101匹わんちゃん/);
  assert.match(v.report.claim,/百一匹目/);
  assert.match(v.review.correction,/すべての獣/);
});
test('第3話と第5話の封筒の中身は両方の資料を使った調査報告で開いたときだけ記録する',()=>{
  for(const e of investigations) for(const arm of [0,1,2,3]) for(const step of [0,1,2]){
    const v=caseView(e.id,arm,step);
    assert.equal(v.report?.envelope,undefined);
    const opened=caseView(e.id,arm,step,true);
    if(e.id==='lion' && arm===3 && step===1){
      assert.match(opened.report.envelope.front,/二枚目/);
      assert.match(opened.report.envelope.back,/帰巣本能/);
    }else if(e.id==='sphinx' && arm===3 && step===1){
      assert.match(opened.report.envelope.front,/三脚/);
      assert.match(opened.report.envelope.back,/第二問/);
    }else assert.deepEqual(opened,v);
  }
});
test('第5話は足跡の数と足の本数を区別し、第一問と調査隊の創作を分ける',()=>{
  const id=investigations[4].id;
  assert.equal(id,'sphinx');
  const clues=caseView(id,3,0);
  assert.match(clues.evidence[0].text,/十五個.*奇数/);
  assert.match(clues.evidence[1].text,/朝は四本足、昼は二本足、夕方は三本足/);
  assert.match(clues.evidence[1].url,/^https:\/\/www\.otani\.ac\.jp\//);
  assert.doesNotMatch(JSON.stringify(clues),/人間|杖|三脚/);
  assert.doesNotMatch(JSON.stringify(caseView(id,1,2)),/四本足|三本足|オイディプス|大谷大学/);
  assert.doesNotMatch(JSON.stringify(caseView(id,2,2)),/十五個|二枚目|三脚/);
  const v=caseView(id,3,2);
  assert.match(v.report.scene,/夕方の三本足.*人間.*杖/);
  assert.match(v.review.correction,/足跡の個数.*足の本数/);
  assert.match(v.review.credit,/第二問.*創作/);
});
