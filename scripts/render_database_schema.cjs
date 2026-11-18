// Optional documentation tooling lives in .tmp, outside product dependencies:
// npm install --prefix .tmp/schema-tools --ignore-scripts @dbml/core @viz-js/viz @resvg/resvg-js
// Run after export_database_schema.py: node scripts/render_database_schema.cjs
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const requireTool = createRequire(path.join(root, '.tmp/schema-tools/package.json'));
const { Parser } = requireTool('@dbml/core');
const { instance } = requireTool('@viz-js/viz');
const { Resvg } = requireTool('@resvg/resvg-js');
const output = path.join(root, 'docs/database');
const audit = JSON.parse(fs.readFileSync(path.join(output, 'schema-audit.json'), 'utf8'));
const html = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const quote = (value) => JSON.stringify(value);
const uniques = (table) => table.constraints.filter(c => ['p', 'u'].includes(c.kind) && !c.condition).map(c => JSON.stringify(c.columns));
const isUnique = (table, columns) => uniques(table).includes(JSON.stringify(columns));

function validate(file, tables) {
  const text = fs.readFileSync(path.join(output, file), 'utf8');
  const db = new Parser().parse(text, 'dbml');
  const actual = db.schemas.flatMap(schema => schema.tables);
  assert.equal(actual.length, tables.length);
  let columns = 0;
  for (const expected of tables) {
    const table = actual.find(t => t.name === expected.name);
    assert.ok(table, expected.name);
    assert.deepEqual(table.fields.map(f => f.name), expected.columns.map(c => c.name));
    const pk = expected.constraints.filter(c => c.kind === 'p').flatMap(c => c.columns);
    for (const column of expected.columns) {
      const field = table.fields.find(f => f.name === column.name);
      assert.equal(Boolean(field.not_null), !column.nullable, `${expected.name}.${column.name} nullable`);
      assert.equal(Boolean(field.pk), pk.includes(column.name), `${expected.name}.${column.name} PK`);
      assert.equal(field.type.type_name, column.type, `${expected.name}.${column.name} type`);
      assert.equal(Boolean(field.unique || field.pk), isUnique(expected, [column.name]), `${expected.name}.${column.name} unique`);
      columns++;
    }
  }
  const signature = (table, columns, parent, parentColumns, unique) => JSON.stringify([table, columns, parent, parentColumns, unique]);
  const expectedRefs = tables.flatMap(table => table.constraints.filter(c => c.kind === 'f').map(fk =>
    signature(table.name, fk.columns, fk.referenced_table, fk.referenced_columns, isUnique(table, fk.columns)))).sort();
  const refs = db.schemas.flatMap(schema => schema.refs);
  const actualRefs = refs.map(ref => {
    const [first, second] = ref.endpoints;
    const oneToOne = first.relation === '1' && second.relation === '1';
    const [child, parent] = oneToOne ? [second, first] : [first, second];
    assert.ok(oneToOne || (child.relation === '*' && parent.relation === '1'));
    return signature(child.tableName, child.fieldNames, parent.tableName, parent.fieldNames, oneToOne);
  }).sort();
  assert.deepEqual(actualRefs, expectedRefs, file + ' FK endpoints and cardinalities');
  return { file, tables: actual.length, columns, foreign_keys: refs.length, result: 'passed' };
}

const names = {
  auth_user: 'User account', api_userprofile: 'User profile', api_cemetery: 'Cemetery',
  api_cemeterysection: 'Cemetery section', api_cemeterypathway: 'Pathway', api_burialplot: 'Ground plot',
  api_columbariumslot: 'Columbarium niche', api_grave: 'Legacy grave', api_burialapplication: 'Burial application',
  api_burialdocument: 'Application document', api_deathcertificatereview: 'Death certificate cause review', api_familycompositionmember: 'Family member',
  api_interviewschedule: 'Interview', api_burialrecord: 'Burial record',
  api_burialverificationevent: 'Verification event', api_maintenancereport: 'Maintenance report',
  api_citizenrequest: 'Citizen request',
};

async function render(viz, tables, prefix, target) {
  const liveNames = new Set(audit.live_tables.map(t => t.name));
  const selected = tables.filter(table => names[table.name]);
  const selectedNames = new Set(selected.map(t => t.name));
  const links = selected.flatMap(table => table.constraints.filter(c => c.kind === 'f' && selectedNames.has(c.referenced_table))
    .filter(c => c.referenced_table !== 'auth_user' ||
      ['api_userprofile', 'api_burialapplication', 'api_citizenrequest', 'api_maintenancereport'].includes(table.name) &&
      ['user_id', 'submitted_by_id', 'reported_by_id'].includes(c.columns[0]))
    .map(fk => ({table, fk})));
  const title = target ? 'GraveTrak | Latest code core ERD' : 'GraveTrak | Verified live core ERD';
  const appliedApi = audit.applied_migrations.filter(m => m.app === 'api').map(m => m.name).sort();
  const localApi = [...appliedApi, ...audit.pending_migrations.filter(m => m.app === 'api').map(m => m.name)].sort();
  const liveVersion = appliedApi.at(-1).slice(0,4);
  const localVersion = localApi.at(-1).slice(0,4);
  const auditDate = new Intl.DateTimeFormat('en-GB', {day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Manila'}).format(new Date(audit.captured_at_asia_manila));
  const subtitle = target ? `Local migration state through api.${localVersion}. ` +
    (audit.latest_code_matches_live_structure ? 'Schema structure matches verified Supabase.' : `Live Supabase is at api.${liveVersion}. Amber tables are absent from live.`) :
    `Supabase public schema through api.${liveVersion}. Audited ${auditDate}, Asia/Manila.`;
  const dot = [
    'digraph ERD {',
    'graph [rankdir=LR, bgcolor="white", pad="0.35", nodesep="0.6", ranksep="1.35", splines=spline, fontname="Segoe UI", fontsize=21, labelloc=t, outputorder=edgesfirst,',
    'label=<<B>' + html(title) + '</B><BR/><FONT POINT-SIZE="12">' + html(subtitle) +
      '</FONT><BR/><FONT POINT-SIZE="10">Core links only; audit/reviewer links and supporting tables are in the full DBML.</FONT>' +
      '<BR/><FONT POINT-SIZE="10">Endpoint labels = children per parent. ? = nullable parent FK; UQ = unique.</FONT>>];',
    'node [shape=plain, fontname="Segoe UI", fontsize=11];',
    'edge [color="#74849a", fontname="Segoe UI", fontsize=9, fontcolor="#425168", arrowsize=0.6, arrowhead=none, labeldistance=2.4];',
  ];
  for (const table of selected) {
    const pks = table.constraints.filter(c => c.kind === 'p').flatMap(c => c.columns);
    const relevant = new Set([...pks,
      ...links.filter(l => l.table.name === table.name).flatMap(l => l.fk.columns),
      ...links.filter(l => l.fk.referenced_table === table.name).flatMap(l => l.fk.referenced_columns)]);
    const fill = target && !liveNames.has(table.name) ? '#fff0d3' : '#e8f0fb';
    const header = '<TR><TD COLSPAN="3" BGCOLOR="' + fill + '" ALIGN="LEFT" CELLPADDING="9"><B>' + html(names[table.name]) +
      '</B><BR/><FONT POINT-SIZE="9" COLOR="#52627a">' + html(table.name) + '</FONT></TD></TR>';
    const rows = table.columns.filter(c => relevant.has(c.name)).map(column => {
      const key = pks.includes(column.name) ? 'PK' : isUnique(table,[column.name]) ? 'FK UQ' : 'FK';
      return '<TR><TD PORT="' + html(column.name) + '_in" ALIGN="LEFT"><FONT COLOR="#65748b">' + key + '</FONT></TD><TD' +
        ' ALIGN="LEFT">' + html(column.name) + (column.nullable ? ' ?' : '') + '</TD><TD PORT="' + html(column.name) + '_out" ALIGN="LEFT"><FONT COLOR="#65748b">' +
        html(column.type.replace('character varying','varchar')) + '</FONT></TD></TR>';
    }).join('');
    dot.push(quote(table.name) + ' [label=<<TABLE BORDER="1" BGCOLOR="white" COLOR="#b4c2d4" CELLBORDER="0" CELLSPACING="0" CELLPADDING="5">' + header + rows + '</TABLE>>];');
  }
  for (const {table,fk} of links) {
    const options = ['headlabel=' + quote(isUnique(table,fk.columns) ? '0..1' : '0..*')];
    if (table.name === 'api_burialplot' && fk.referenced_table === 'api_burialapplication') options.push('constraint=false');
    dot.push(quote(fk.referenced_table) + ':' + quote(fk.referenced_columns[0]+'_out') + ':e -> ' + quote(table.name) + ':' + quote(fk.columns[0]+'_in') + ':w [' + options.join(',') + '];');
  }
  dot.push('}');
  const source = dot.join('\n') + '\n';
  const svg = viz.renderString(source, {format:'svg',engine:'dot'});
  fs.writeFileSync(path.join(output,prefix+'.dot'), source);
  fs.writeFileSync(path.join(output,prefix+'.svg'), svg);
  const png = new Resvg(svg, {fitTo:{mode:'width',value:2800},font:{defaultFontFamily:'Segoe UI'}}).render().asPng();
  fs.writeFileSync(path.join(output,prefix+'.png'),png);
  return { file:prefix+'.svg', entities:selected.length, relationships:links.length, result:'rendered' };
}

(async () => {
  const validation = [validate('live-schema.dbml',audit.live_tables), validate('latest-code-schema.dbml',audit.latest_code_tables)];
  const viz = await instance();
  const diagrams = [await render(viz,audit.live_tables,'live-overview',false), await render(viz,audit.latest_code_tables,'latest-code-overview',true)];
  const result = { audit_snapshot:audit.captured_at_asia_manila, validation, diagrams };
  fs.writeFileSync(path.join(output,'diagram-validation.json'), JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
})().catch(error => { console.error(error.diags || error.stack); process.exitCode=1; });
