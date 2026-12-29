
export function parsePropertyRules(value:unknown):string[]{
  if(typeof value!=='string')return [];

  return value
    .split(/\r\n|\n|\r/)
    .map(rule=>rule.trim())
    .filter(Boolean);
}

export function serializePropertyRules(
  rules:readonly string[]
):string{
  return rules
    .flatMap(rule=>parsePropertyRules(rule))
    .join('\n');
}
