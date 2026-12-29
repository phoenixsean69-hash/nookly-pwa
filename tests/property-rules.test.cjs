
'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');

const source=fs.readFileSync(
  path.resolve(__dirname,'../src/lib/propertyRules.ts'),
  'utf8'
);

const moduleBox={exports:{}};

vm.runInNewContext(
  ts.transpileModule(source,{
    compilerOptions:{
      module:ts.ModuleKind.CommonJS,
      target:ts.ScriptTarget.ES2022
    }
  }).outputText,
  {module:moduleBox,exports:moduleBox.exports}
);

const {
  parsePropertyRules:parse,
  serializePropertyRules:serialize
}=moduleBox.exports;

test('rules remain optional',()=>{
  assert.equal(parse(null).length,0);
  assert.equal(parse('').length,0);
  assert.equal(serialize([]),'');
});

test('multiple rules survive storage and retrieval',()=>{
  const rules=['No smoking','Keep shared areas clean'];
  assert.equal(
    JSON.stringify(parse(serialize(rules))),
    JSON.stringify(rules)
  );
});

test('blank rules are not stored',()=>{
  assert.equal(
    serialize(['','  ','No smoking']),
    'No smoking'
  );
});

test('legacy rules containing commas are preserved',()=>{
  const rule='No smoking, drinking or loud music';
  assert.equal(parse(rule).length,1);
  assert.equal(parse(rule)[0],rule);
});

test('Windows newline characters are supported',()=>{
  assert.equal(parse('Rule one\r\nRule two').length,2);
});

test('deleting and reordering rules preserves remaining text',()=>{
  const rules=parse('First\nSecond\nThird');
  assert.equal(
    serialize([rules[2],rules[0]]),
    'Third\nFirst'
  );
});
