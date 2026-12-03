import type {ReportContent, ReportSection} from './dairyReportContent';

type Document = {title:string; scope:string; content:ReportContent};

function csvCell(value:string) {
 const text = value.trim();
 const safe = /^[=+@-]/.test(text) ? `'${text}` : text;
 return `"${safe.replace(/"/g,'""')}"`;
}
export function dairyReportCsv({title,scope,content}:Document) {
 const rows = [[title],[scope],[],...content.metrics];
 for(const section of content.sections) {
  rows.push([], [section.title]);
  if(section.columns.length) rows.push(section.columns,...section.rows);
  if(section.note) rows.push([section.note]);
 }
 return '\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n');
}

function escapeHtml(value:string) {
 return value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]??char));
}
function table(section:ReportSection) {
 const head = section.columns.map(cell=>`<th>${escapeHtml(cell)}</th>`).join('');
 const rows = section.rows.map(row=>`<tr>${row.map(cell=>`<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
 return `<h2>${escapeHtml(section.title)}</h2>${rows?`<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`:''}${section.note?`<p>${escapeHtml(section.note)}</p>`:''}`;
}
export function dairyReportHtml({title,scope,content}:Document) {
 const metrics = content.metrics.map(([label,value])=>`<li><strong>${escapeHtml(label)}</strong> ${escapeHtml(value)}</li>`).join('');
 return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
 @page{size:A4 landscape;margin:14mm}body{font:11px system-ui,sans-serif;color:#162a20;background:#fff}
 h1{font-size:21px}h2{font-size:15px;margin-top:22px;break-after:avoid;color:#19563a}ul{padding-left:18px}
 table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}
 th,td{border:1px solid #ccd8ce;padding:5px;vertical-align:top;overflow-wrap:anywhere;text-align:start}
 th{background:#ecf4ee}tr{break-inside:avoid}
 </style></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(scope)}</p><ul>${metrics}</ul>${content.sections.map(table).join('')}</body></html>`;
}
