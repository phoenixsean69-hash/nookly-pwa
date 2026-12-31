const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'src/components/Skeletons.tsx'),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});
const mod={exports:{}};
new Function('require','module','exports',outputText)(id=>id.endsWith('.css')?{}:require(id),mod,mod.exports);
const names=['PropertyGridSkeleton','FeaturedSkeleton','PropertyDetailSkeleton','RequestsSkeleton','ListingsSkeleton','DashboardSkeleton','MatchSkeleton','MapResultsSkeleton','MapCanvasSkeleton','ListingStatsSkeleton'];
for(const name of names){
  test(name+' is accessible and non-interactive',()=>{
    const markup=renderToStaticMarkup(React.createElement(mod.exports[name]));
    assert.match(markup,/role="status"/);
    assert.match(markup,/aria-busy="true"/);
    assert.match(markup,/aria-hidden="true"/);
    assert.match(markup,/nk-sk-sr/);
    assert.doesNotMatch(markup,/<(?:a|button|input|img|select|textarea)\b/);
    assert.doesNotMatch(markup,/href=|tabindex=|data-property-id=/i);
  });
}
test('skeleton motion respects reduced-motion preferences',()=>{
  const css=fs.readFileSync(path.join(root,'src/components/skeletons.css'),'utf8');
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/animation:none/);
  assert.doesNotMatch(css,/linear-gradient|radial-gradient/);
});
