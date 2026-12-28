'use strict';
const KEY = 'monbudget.v1';
const TABS = {dash:'Tableau de bord', rev:'Revenus', fix:'Charges fixes', courses:'Courses', dep:'Dépenses', ep:'Épargne', inv:'Investissements', data:'Données'};
const FIXCATS = ['Loyer','Énergie','Abonnement','Assurance','Crédit','Autre fixe'];
const DEPCATS = ['Courses','Restaurant','Transport','Santé','Loisirs','Maison','Habits','Autre'];
const CARDS = {visa:'Carte Visa', tr:'Ticket Resto'};
const cardOf = x => x.card === 'tr' ? 'tr' : 'visa';
const PER = {1:'Mensuel',2:'Tous les 2 mois',3:'Trimestriel',12:'Annuel'};
const blank = () => ({rev:[], fix:[], list:[], dep:[], ep:[], epm:[], inv:[], invm:[], budgets:{}, listMax:0, cards:{}});

let S = blank(), tab = 'dash', edit = null;
try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { alert("Impossible d'enregistrer dans ce navigateur. Exportez vos données (onglet Données)."); } };

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const round = n => Math.round(n * 100) / 100;
const sum = (a, f) => round(a.reduce((t, x) => t + num(f(x)), 0));
const eur = n => num(n).toLocaleString('fr-FR', {style:'currency', currency:'EUR'});
const pad = n => String(n).padStart(2, '0');
const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
let month = today.slice(0, 7);
const addMonths = (m, k) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + k, 1); return `${d.getFullYear()}-${pad(d.getMonth()+1)}`; };
const diff = (a, b) => (+b.slice(0,4) - +a.slice(0,4)) * 12 + (+b.slice(5) - +a.slice(5));
const label = m => new Date(m + '-15').toLocaleDateString('fr-FR', {month:'long', year:'numeric'});
const day = d => d ? d.split('-').reverse().join('/') : '';
const inMonth = (a, m) => a.filter(x => (x.date || '').startsWith(m));
const defDate = () => month === today.slice(0,7) ? today : month + '-01';

/* Une ligne récurrente s'applique à partir de "start", tous les "per" mois, jusqu'à "end". */
const active = (x, m) => m >= x.start && (!x.end || m <= x.end) && (x.per ? diff(x.start, m) % x.per === 0 : m === x.start);
const amount = (x, m) => x.real && x.real[m] !== undefined ? num(x.real[m]) : num(x.amount);
const revs = m => S.rev.filter(x => active(x, m));
const fixes = m => S.fix.filter(x => active(x, m));
const signed = x => x.type === 'Retrait' ? -num(x.amount) : num(x.amount);

function totals(m) {
  const rev = sum(revs(m), x => amount(x, m));
  const fix = sum(fixes(m), x => amount(x, m));
  const dep = sum(inMonth(S.dep, m), x => x.amount);
  const ep = sum(inMonth(S.epm, m), signed);
  const inv = sum(inMonth(S.invm, m), signed);
  return {rev, fix, dep, ep, inv, reste: round(rev - fix - dep - ep - inv)};
}
function byCategory(m) {
  const o = {};
  fixes(m).forEach(x => o[x.cat] = round((o[x.cat] || 0) + amount(x, m)));
  inMonth(S.dep, m).forEach(x => o[x.cat] = round((o[x.cat] || 0) + num(x.amount)));
  return Object.entries(o).filter(e => e[1]).sort((a, b) => b[1] - a[1]);
}
/* solde/valeur à la fin du mois affiché */
const upTo = (a, id) => sum(a.filter(x => x.ref === id && x.date.slice(0,7) <= month), signed);
function position(p) {
  const invested = upTo(S.invm, p.id);
  const vals = Object.entries(p.values || {}).filter(([d]) => d.slice(0,7) <= month).sort();
  let value = invested;
  if (vals.length) {
    const [d, v] = vals[vals.length - 1];
    value = round(num(v) + sum(S.invm.filter(x => x.ref === p.id && x.date > d && x.date.slice(0,7) <= month), signed));
  }
  return {invested, value, gain: round(value - invested)};
}

/* ---------- composants ---------- */
const kpi = (t, v, cls='') => `<div class="kpi"><span>${t}</span><b class="${cls}">${v}</b></div>`;
const card = (t, html) => `<section class="card"><h2>${t}</h2>${html}</section>`;
const table = (heads, rows, empty='Rien à afficher pour le moment.') => rows.length
  ? `<div class="scroll"><table><thead><tr>${heads.map(h => `<th class="${/Montant|Solde|Valeur|Versé|Gain|Prix|Qté/.test(h)?'num':''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
  : `<p class="mute">${empty}</p>`;
const actions = (coll, id, canEdit=true) => `<td class="num">${canEdit ? `<button class="link" data-edit="${coll}" data-id="${esc(id)}">Modifier</button>` : ''}<button class="link del" data-del="${coll}" data-id="${esc(id)}">Supprimer</button></td>`;

/* champs : [nom, libellé, type, options|valeur par défaut, facultatif] */
function form(coll, fields) {
  const cur = edit && edit.coll === coll ? S[coll].find(x => x.id === edit.id) : null;
  return `<form data-form="${coll}">${fields.map(([n, l, t, o, opt]) => {
    const v = cur ? cur[n] ?? '' : (t === 'select' ? '' : o ?? '');
    if (t === 'select') return `<label>${l}<select name="${n}">${o.map(([k, s]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>`;
    return `<label>${l}<input name="${n}" type="${t}" value="${esc(v)}" ${t === 'number' ? 'step="0.01" min="0"' : ''} ${opt ? '' : 'required'}></label>`;
  }).join('')}<button class="primary">${cur ? 'Enregistrer' : 'Ajouter'}</button>${cur ? '<button type="button" data-cancel>Annuler</button>' : ''}</form>`;
}
const opts = a => a.map(x => [x, x]);

function bars(entries, total) {
  if (!entries.length) return '<p class="mute">Aucune dépense ce mois-ci.</p>';
  return entries.map(([c, v]) => `<div class="row"><span>${esc(c)}</span><span>${eur(v)} · ${Math.round(v / total * 100)} %</span></div><div class="bar"><i style="width:${Math.max(0, v / total * 100)}%"></i></div>`).join('');
}
function chart() {
  const months = [...Array(6)].map((_, i) => addMonths(month, i - 5));
  const data = months.map(m => { const t = totals(m); return [t.rev, round(t.fix + t.dep), round(t.ep + t.inv)]; });
  const max = Math.max(1, ...data.flat());
  const colors = ['#0f9d8a', '#e0663f', '#6b7fd7'], names = ['Revenus', 'Dépenses', 'Épargne + invest.'];
  let g = '';
  data.forEach((vals, i) => {
    vals.forEach((v, j) => {
      const h = Math.max(0, v) / max * 150;
      g += `<rect x="${20 + i * 96 + j * 22}" y="${170 - h}" width="20" height="${h}" rx="3" fill="${colors[j]}"><title>${names[j]} ${label(months[i])} : ${eur(v)}</title></rect>`;
    });
    g += `<text x="${52 + i * 96}" y="188" text-anchor="middle">${new Date(months[i] + '-15').toLocaleDateString('fr-FR', {month:'short', year:'2-digit'})}</text>`;
  });
  return `<svg viewBox="0 0 600 196" role="img" aria-label="Évolution sur 6 mois">${g}<text x="2" y="12">max ${eur(max)}</text></svg>
  <div class="actions">${names.map((n, j) => `<span><b style="color:${colors[j]}">■</b> ${n}</span>`).join('')}</div>`;
}

/* montants du mois, sinon ceux du dernier mois saisi avant lui */
function cardMax(m) {
  const k = Object.keys(S.cards).filter(x => x <= m).sort().pop();
  if (k) return S.cards[k];
  return {visa: num(S.listMax), tr: 0};
}
function listBudget(m = month) {
  const max = cardMax(m), res = {};
  const list = m === today.slice(0,7) ? S.list : [];
  for (const c of Object.keys(CARDS)) {
    /* Visa : seules les courses comptent. Ticket resto : toutes les dépenses payées avec la carte. */
    const spent = sum(inMonth(S.dep, m).filter(x => cardOf(x) === c && (c === 'tr' || x.cat === 'Courses')), x => x.amount);
    const planned = sum(list.filter(x => cardOf(x) === c), x => num(x.qty) * num(x.price));
    res[c] = {max: num(max[c]), spent, planned, left: round(num(max[c]) - spent - planned)};
  }
  const t = k => sum(Object.values(res), x => x[k]);
  res.total = {max: t('max'), spent: t('spent'), planned: t('planned'), left: t('left')};
  res.noPrice = list.filter(x => !num(x.price)).length;
  return res;
}
function budgetCard() {
  const b = listBudget(), max = cardMax(month);
  const block = (name, x) => {
    const used = round(x.spent + x.planned), pct = x.max ? Math.min(100, used / x.max * 100) : (used ? 100 : 0);
    return `<div class="row"><b>${name}</b><b class="${x.left < 0 ? 'neg' : 'pos'}">${x.left < 0 ? 'Dépassement' : 'Reste'} ${eur(Math.abs(x.left))}</b></div>
      <div class="bar"><i class="${x.left < 0 ? 'over' : ''}" style="width:${pct}%"></i></div>
      <small class="mute">Budget ${eur(x.max)} · dépensé ${eur(x.spent)} · dans la liste ${eur(x.planned)}</small>`;
  };
  return card(`Budget courses de ${label(month)}`, `<form id="cardmax"><label>Montant carte Visa (€)<input name="visa" type="number" step="0.01" min="0" value="${num(max.visa) || ''}"></label><label>Montant Ticket Resto (€)<input name="tr" type="number" step="0.01" min="0" value="${num(max.tr) || ''}"></label><button class="primary">Valider</button></form>` +
    block('Carte Visa', b.visa) + block('Ticket Resto', b.tr) + block('Budget max total', b.total) +
    (b.noPrice ? `<p class="neg">${b.noPrice} article(s) sans prix : non décompté(s).</p>` : ''));
}
function cardExpenses() {
  const l = inMonth(S.dep, month).filter(x => x.cat === 'Courses' || cardOf(x) === 'tr').sort((a, b) => b.date.localeCompare(a.date));
  return card('Dépenses par carte', Object.entries(CARDS).map(([c, name]) => {
    const own = l.filter(x => cardOf(x) === c);
    return `<h2 style="margin-top:12px">${name} : ${eur(sum(own, x => x.amount))}</h2>` + table(['Date','Libellé','Catégorie','Montant',''], own.map(x => `<tr><td>${day(x.date)}</td><td>${esc(x.name)}${x.items?.length ? `<div class="mute">${esc(x.items.join(', '))}</div>` : ''}</td><td>${esc(x.cat)}</td><td class="num">${eur(x.amount)}</td>${actions('dep', x.id, false)}</tr>`), 'Aucune dépense ce mois-ci.');
  }).join(''));
}

/* ---------- vues ---------- */
const views = {
  dash() {
    const t = totals(month), cats = byCategory(month);
    const epTotal = sum(S.ep, a => upTo(S.epm, a.id)), invTotal = sum(S.inv, p => position(p).value);
    const budgets = DEPCATS.filter(c => S.budgets[c] > 0).map(c => {
      const spent = sum(inMonth(S.dep, month).filter(x => x.cat === c), x => x.amount), b = S.budgets[c];
      return `<div class="row"><span>${c}</span><span class="${spent > b ? 'neg' : ''}">${eur(spent)} / ${eur(b)}</span></div><div class="bar"><i class="${spent > b ? 'over' : ''}" style="width:${Math.min(100, spent / b * 100)}%"></i></div>`;
    }).join('');
    const empty = !S.rev.length && !S.fix.length && !S.dep.length;
    return (empty ? card('Bienvenue', `<p>Commencez par saisir votre salaire (onglet Revenus) et votre loyer (onglet Charges fixes).</p><button data-demo>Voir avec des données d'exemple</button>`) : '') +
      `<div class="kpis">${kpi('Revenus', eur(t.rev))}${kpi('Charges fixes', eur(t.fix))}${kpi('Dépenses courantes', eur(t.dep))}${kpi('Épargne + invest.', eur(t.ep + t.inv))}${kpi('Reste à vivre', eur(t.reste), t.reste < 0 ? 'neg' : 'pos')}${kpi('Épargne totale', eur(epTotal))}${kpi('Portefeuille', eur(invTotal))}</div>
      <div class="grid">${card('Évolution sur 6 mois', chart())}${card('Répartition des dépenses', bars(cats, sum(cats, c => c[1])))}
      ${card('Budgets du mois', budgets || '<p class="mute">Définissez des plafonds dans l\'onglet Dépenses.</p>')}</div>`;
  },
  rev() {
    return card('Salaire et revenus', form('rev', [['name','Libellé','text','Salaire'], ['amount','Montant (€)','number'], ['per','Fréquence','select',[[1,'Mensuel'],[0,'Une seule fois'],[3,'Trimestriel'],[12,'Annuel']]], ['start','À partir de','month',month], ['end','Jusqu\'à (facultatif)','month','',true]])) +
      card('Tous les revenus', table(['Libellé','Montant','Fréquence','Période',''], S.rev.map(x => `<tr><td>${esc(x.name)}</td><td class="num">${eur(x.amount)}</td><td>${PER[x.per] || 'Une fois'}</td><td>${esc(x.start)}${x.end ? ' → ' + esc(x.end) : ''}</td>${actions('rev', x.id)}</tr>`)));
  },
  fix() {
    const due = fixes(month);
    return card('Loyer, énergie, abonnements…', form('fix', [['name','Libellé','text'], ['cat','Catégorie','select',opts(FIXCATS)], ['amount','Montant (€)','number'], ['per','Fréquence','select',Object.entries(PER)], ['start','Premier prélèvement','month',month], ['end','Jusqu\'à (facultatif)','month','',true]])) +
      card(`À payer en ${label(month)} : ${eur(sum(due, x => amount(x, month)))}`, `<p class="mute">Facture différente ce mois-ci (énergie par exemple) ? Modifiez la case « Réel » : seul ce mois change.</p>` +
        table(['Libellé','Catégorie','Montant prévu','Réel ce mois'], due.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.cat)}</td><td class="num">${eur(x.amount)}</td><td><input type="number" step="0.01" min="0" aria-label="Montant réel" data-real="${esc(x.id)}" value="${amount(x, month)}"></td></tr>`))) +
      card('Toutes les charges', table(['Libellé','Catégorie','Montant','Fréquence','Période',''], S.fix.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.cat)}</td><td class="num">${eur(x.amount)}</td><td>${PER[x.per]}</td><td>${esc(x.start)}${x.end ? ' → ' + esc(x.end) : ''}</td>${actions('fix', x.id)}</tr>`)));
  },
  courses() {
    const checked = S.list.filter(x => x.done), est = a => sum(a, x => num(x.qty) * num(x.price));
    const known = [...new Set(S.list.map(x => x.name).concat(S.dep.flatMap(x => x.items || [])))];
    return budgetCard() + card('Ajouter à la liste de courses', form('list', [['name','Article','text'], ['qty','Quantité','number',1], ['price','Prix unitaire estimé (€)','number','',true], ['card','Payer avec','select',Object.entries(CARDS)]]).replace('name="name"', 'name="name" list="known"') + `<datalist id="known">${known.map(n => `<option value="${esc(n)}">`).join('')}</datalist>`) +
      card(`Ma liste · estimation ${eur(est(S.list))}`, table(['Pris','Article','Carte','Qté','Prix estimé',''], S.list.map(x => `<tr class="${x.done ? 'done' : ''}"><td><input type="checkbox" data-check="${esc(x.id)}" ${x.done ? 'checked' : ''} aria-label="Pris"></td><td>${esc(x.name)}</td><td>${CARDS[cardOf(x)]}</td><td class="num">${num(x.qty)}</td><td class="num">${eur(num(x.qty) * num(x.price))}</td>${actions('list', x.id)}</tr>`), 'La liste est vide.') +
      (checked.length ? `<form id="buy" class="actions">${Object.entries(CARDS).map(([c, name]) => `<label>Payé ${name} (€)<input name="${c}" type="number" step="0.01" min="0" value="${est(checked.filter(x => cardOf(x) === c)) || ''}"></label>`).join('')}<label>Date<input name="date" type="date" required value="${defDate()}"></label><button class="primary">Enregistrer l'achat (${checked.length} article${checked.length > 1 ? 's' : ''})</button></form>` : '<p class="mute">Cochez les articles achetés pour enregistrer le ticket en dépense.</p>')) + cardExpenses();
  },
  dep() {
    const l = inMonth(S.dep, month).sort((a, b) => b.date.localeCompare(a.date));
    return card('Nouvelle dépense', form('dep', [['date','Date','date',defDate()], ['name','Libellé','text'], ['cat','Catégorie','select',opts(DEPCATS)], ['amount','Montant (€)','number'], ['card','Payé avec','select',Object.entries(CARDS)]])) +
      card(`Dépenses de ${label(month)} : ${eur(sum(l, x => x.amount))}`, table(['Date','Libellé','Catégorie','Montant',''], l.map(x => `<tr><td>${day(x.date)}</td><td>${esc(x.name)}${x.items?.length ? `<div class="mute">${esc(x.items.join(', '))}</div>` : ''}</td><td>${esc(x.cat)}<div class="mute">${CARDS[cardOf(x)]}</div></td><td class="num">${eur(x.amount)}</td>${actions('dep', x.id)}</tr>`))) +
      card('Plafonds mensuels', `<form id="budgets">${DEPCATS.map(c => `<label>${c}<input type="number" min="0" step="1" name="${c}" value="${esc(S.budgets[c] || '')}"></label>`).join('')}<button class="primary">Enregistrer</button></form>`);
  },
  ep() {
    const acc = S.ep.map(a => { const s = upTo(S.epm, a.id), g = num(a.goal);
      return `<tr><td>${esc(a.name)}${g ? `<div class="bar"><i style="width:${Math.max(0, Math.min(100, s / g * 100))}%"></i></div><small class="mute">${Math.round(s / g * 100)} % de l'objectif</small>` : ''}</td><td class="num">${eur(s)}</td><td class="num">${g ? eur(g) : '—'}</td>${actions('ep', a.id)}</tr>`; });
    return card('Compte ou objectif d\'épargne', form('ep', [['name','Nom (Livret A, vacances…)','text'], ['goal','Objectif (€, facultatif)','number','',true]])) +
      card('Mes épargnes', table(['Nom','Solde','Valeur visée',''], acc)) + movements('epm', 'ep', ['Dépôt','Retrait']);
  },
  inv() {
    const rows = S.inv.map(p => { const x = position(p);
      return `<tr><td>${esc(p.name)}</td><td>${esc(p.kind)}</td><td class="num">${eur(x.invested)}</td><td class="num">${eur(x.value)}</td><td class="num ${x.gain < 0 ? 'neg' : 'pos'}">${eur(x.gain)}</td>${actions('inv', p.id)}</tr>`; });
    return card('Nouveau placement', form('inv', [['name','Nom','text'], ['kind','Type','select',opts(['Actions / ETF','Assurance vie','PEA','Crypto','Immobilier','Autre'])]])) +
      card('Portefeuille', table(['Nom','Type','Versé','Valeur','Gain / perte',''], rows)) + movements('invm', 'inv', ['Dépôt','Retrait']) +
      (S.inv.length ? card('Mettre à jour la valeur actuelle', `<form id="value"><label>Placement<select name="ref">${S.inv.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><label>Valeur (€)<input name="v" type="number" step="0.01" min="0" required></label><label>Date<input name="date" type="date" value="${defDate()}" required></label><button class="primary">Mettre à jour</button></form>`) : '');
  },
  data() {
    return card('Sauvegarde', `<p>Vos données restent dans ce navigateur. Faites une sauvegarde régulière : vider les données du navigateur les efface.</p>
      <div class="actions"><button data-export>Sauvegarder (JSON)</button><button data-csv>Exporter les dépenses (CSV)</button><button class="link del" data-wipe>Tout effacer</button></div>
      <div class="actions"><label>Restaurer une sauvegarde<input type="file" id="import" accept=".json,application/json"></label></div>`);
  }
};
function movements(coll, parent, types) {
  if (!S[parent].length) return '';
  const names = Object.fromEntries(S[parent].map(a => [a.id, a.name]));
  return card('Versement ou retrait', form(coll, [['ref','Compte','select',S[parent].map(a => [a.id, a.name])], ['type','Opération','select',opts(types)], ['amount','Montant (€)','number'], ['date','Date','date',defDate()]])) +
    card(`Mouvements de ${label(month)}`, table(['Date','Compte','Opération','Montant',''], inMonth(S[coll], month).map(x => `<tr><td>${day(x.date)}</td><td>${esc(names[x.ref])}</td><td>${esc(x.type)}</td><td class="num">${eur(x.amount)}</td>${actions(coll, x.id)}</tr>`)));
}

function render() {
  $('#month').value = month;
  $('#nav').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('');
  $('#main').innerHTML = views[tab]();
}
const commit = () => { edit = null; save(); render(); };

/* ---------- événements ---------- */
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f));
  if (f.id === 'budgets') { S.budgets = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, num(v)])); return commit(); }
  if (f.id === 'value') { const p = S.inv.find(x => x.id === d.ref); (p.values ||= {})[d.date] = num(d.v); return commit(); }
  if (f.id === 'buy') {
    const bought = S.list.filter(x => x.done);
    const paid = Object.keys(CARDS).filter(c => num(d[c]) > 0);
    if (!paid.length) return alert('Saisissez le montant payé sur au moins une carte.');
    paid.forEach(c => S.dep.push({id:uid(), date:d.date, name:'Courses', cat:'Courses', card:c, amount:num(d[c]), items:bought.filter(x => cardOf(x) === c).map(x => x.name)}));
    S.list = S.list.filter(x => !x.done);
    month = d.date.slice(0, 7); return commit();
  }
  if (f.id === 'cardmax') { S.cards[month] = {visa:num(d.visa), tr:num(d.tr)}; return commit(); }
  const coll = f.dataset.form;
  ['amount','goal','price','qty','per'].forEach(k => { if (k in d) d[k] = num(d[k]); });
  if (d.end && d.end < d.start) return alert('La date de fin précède la date de début.');
  if (edit && edit.coll === coll) Object.assign(S[coll].find(x => x.id === edit.id), d);
  else S[coll].push({id:uid(), ...d});
  if (d.date) month = d.date.slice(0, 7);
  commit();
});

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (b.id === 'prev' || b.id === 'next') { month = addMonths(month, b.id === 'prev' ? -1 : 1); edit = null; render(); }
  else if (b.id === 'pdf') exportPDF();
  else if (d.tab) { tab = d.tab; edit = null; render(); }
  else if (d.edit) { edit = {coll:d.edit, id:d.id}; render(); const f = $(`form[data-form="${d.edit}"]`); f.scrollIntoView({block:'center'}); }
  else if ('cancel' in d) { edit = null; render(); }
  else if (d.del) {
    if (!confirm('Supprimer cet élément ?')) return;
    S[d.del] = S[d.del].filter(x => x.id !== d.id);
    if (d.del === 'ep' || d.del === 'inv') S[d.del + 'm'] = S[d.del + 'm'].filter(x => x.ref !== d.id);
    commit();
  }
  else if ('export' in d) download(`budget-${today}.json`, JSON.stringify(S, null, 2), 'application/json');
  else if ('csv' in d) {
    const cell = v => { let s = String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const rows = [['Date','Libellé','Catégorie','Montant','Carte']].concat(S.dep.map(x => [x.date, x.name, x.cat, String(x.amount).replace('.', ','), CARDS[cardOf(x)]]));
    download(`depenses-${today}.csv`, '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n'), 'text/csv');
  }
  else if ('wipe' in d) { if (confirm('Effacer définitivement toutes les données ?')) { S = blank(); commit(); } }
  else if ('demo' in d) { demo(); commit(); }
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'month' && t.value) { month = t.value; edit = null; render(); }
  else if (t.dataset.check) { S.list.find(x => x.id === t.dataset.check).done = t.checked; save(); render(); }
  else if (t.dataset.real) {
    const x = S.fix.find(x => x.id === t.dataset.real); x.real ||= {};
    if (t.value === '') delete x.real[month]; else x.real[month] = num(t.value);
    save(); render();
  }
  else if (t.id === 'import' && t.files[0]) {
    t.files[0].text().then(txt => {
      const d = JSON.parse(txt);
      if (!['rev','fix','dep'].every(k => Array.isArray(d[k]))) throw 0;
      if (confirm('Remplacer les données actuelles par cette sauvegarde ?')) { S = Object.assign(blank(), d); commit(); }
    }).catch(() => alert("Ce fichier n'est pas une sauvegarde valide."));
  }
});

function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], {type}));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportPDF() {
  if (!window.jspdf) return alert('Le module PDF est introuvable : gardez le dossier « vendor » à côté de index.html.');
  const doc = new window.jspdf.jsPDF();
  const clean = v => String(v ?? '').replace(/[\u202f\u00a0]/g, ' ').replace(/→/g, '-');
  const money = v => clean(eur(v));
  const t = totals(month);
  let y = 18;
  doc.setFontSize(18); doc.text(`Mon Budget - ${label(month)}`, 14, y); y += 6;
  const section = (title, head, body) => {
    if (!body.length) return;
    if (y > 255) { doc.addPage(); y = 12; }
    doc.setFontSize(12); doc.text(title, 14, y + 6);
    doc.autoTable({startY: y + 9, head:[head], body: body.map(r => r.map(clean)), headStyles:{fillColor:[15,118,110]}, styles:{fontSize:9}});
    y = doc.lastAutoTable.finalY + 4;
  };
  section('Synthèse', ['Poste','Montant'], [['Revenus', money(t.rev)], ['Charges fixes', money(t.fix)], ['Dépenses courantes', money(t.dep)], ['Épargne nette', money(t.ep)], ['Investissement net', money(t.inv)], ['Reste à vivre', money(t.reste)]]);
  section('Répartition par catégorie', ['Catégorie','Montant'], byCategory(month).map(([c, v]) => [c, money(v)]));
  section('Revenus', ['Libellé','Montant'], revs(month).map(x => [x.name, money(amount(x, month))]));
  section('Charges fixes', ['Libellé','Catégorie','Montant'], fixes(month).map(x => [x.name, x.cat, money(amount(x, month))]));
  section('Dépenses', ['Date','Libellé','Catégorie','Carte','Montant'], inMonth(S.dep, month).sort((a,b) => a.date.localeCompare(b.date)).map(x => [day(x.date), x.name + (x.items?.length ? ` (${x.items.join(', ')})` : ''), x.cat, CARDS[cardOf(x)], money(x.amount)]));
  section('Épargne (solde en fin de mois)', ['Nom','Solde','Objectif'], S.ep.map(a => [a.name, money(upTo(S.epm, a.id)), a.goal ? money(a.goal) : '-']));
  section('Investissements (fin de mois)', ['Nom','Type','Versé','Valeur','Gain / perte'], S.inv.map(p => { const x = position(p); return [p.name, p.kind, money(x.invested), money(x.value), money(x.gain)]; }));
  const lb = listBudget();
  section('Budget courses par carte', ['Carte','Budget','Dépensé','Dans la liste','Reste'], lb.total.max || lb.total.spent ? [['visa','Carte Visa'], ['tr','Ticket Resto'], ['total','Total']].map(([k, n]) => [n, money(lb[k].max), money(lb[k].spent), money(lb[k].planned), money(lb[k].left)]) : []);
  section('Liste de courses', ['Article','Carte','Quantité','Prix estimé'], S.list.map(x => [x.name, CARDS[cardOf(x)], x.qty, money(num(x.qty) * num(x.price))]));
  doc.save(`budget-${month}.pdf`);
}

function demo() {
  const s = addMonths(month, -5), d = n => `${month}-${pad(n)}`;
  S = blank();
  S.rev.push({id:uid(), name:'Salaire', amount:2400, per:1, start:s, end:''});
  [['Loyer','Loyer',850,1], ['Électricité','Énergie',75,1], ['Internet + mobile','Abonnement',45,1], ['Assurance habitation','Assurance',180,12]]
    .forEach(([name, cat, a, per]) => S.fix.push({id:uid(), name, cat, amount:a, per, start:s, end:''}));
  [['Courses','Courses',86.4,3], ['Essence','Transport',60,8], ['Cinéma','Loisirs',22,12], ['Pharmacie','Santé',14.9,15]]
    .forEach(([name, cat, a, j]) => S.dep.push({id:uid(), name, cat, amount:a, date:d(j)}));
  S.list.push({id:uid(), name:'Lait', qty:6, price:1.1, done:false}, {id:uid(), name:'Pâtes', qty:2, price:1.4, done:true});
  S.ep.push({id:'demo-ep', name:'Livret A', goal:3000});
  S.epm.push({id:uid(), ref:'demo-ep', type:'Dépôt', amount:200, date:d(2)});
  S.inv.push({id:'demo-inv', name:'ETF Monde', kind:'PEA', values:{[d(20)]:158}});
  S.invm.push({id:uid(), ref:'demo-inv', type:'Dépôt', amount:150, date:d(5)});
  S.budgets = {Courses:350, Loisirs:100};
}
render();
