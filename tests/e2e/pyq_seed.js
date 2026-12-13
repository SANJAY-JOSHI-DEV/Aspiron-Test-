// Shared by tests/e2e/pyq.js and tests/e2e/pyq_admin.js: puts a small PYQ bank into the throw-away test database.
// a small but realistic bank: three subjects, several years, topics, a repeat and one question carrying a script
async function seed(q) {
  await q(`delete from public.cbt_pyq where paper like 'NEET 20%' or paper like 'AIPMT%'`);
  await q(`delete from cbt_private.pyq_free`);
  const rows = [];
  const add = (s, c, t, y, n, text, a, extra) => rows.push(Object.assign({ s, c, t, y, n, text, a }, extra || {}));
  const years = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
  years.forEach((y, i) => {
    add('phy', 'nuclei', 'Radioactivity', y, 10 + i, `A radioactive sample has half-life ${i + 2} days. Find the fraction left after ${2 * (i + 2)} days (2^-2).`, 1, { qtype: 'numerical', formula: 'N = N_0 (1/2)^{t/T}' });
    if (i % 3 === 0) add('phy', 'nuclei', 'Fission & fusion', y, 30 + i, `Energy released in fission of U-235 is about? (${y})`, 2);
    add('bio', 'cell', 'Cell organelles', y, 100 + i, `Which organelle is called the powerhouse of the cell? Set ${y}`, 0);
    if (i % 2) add('chem', 'equilibrium', 'Equilibrium constant', y, 60 + i, `For the reaction N_2 + 3H_2 -> 2NH_3 the K_p expression is (${y})`, 3);
  });
  add('bio', 'cell', 'Cell organelles', 2025, 140, 'Repeated: mitochondria are found in?', 2);
  add('bio', 'cell', 'Cell organelles', 2019, 141, 'Repeated: mitochondria are found in?', 2);
  add('bio', 'cell', 'Cell organelles', 2023, 142, 'XSS <img src=x onerror="window.__x=(window.__x||0)+1"> which organelle?', 1);
  for (const r of rows) {
    await q(`insert into public.cbt_pyq (exam, subject, chapter, topic, year, paper, qno, q, options, answer, explanation, rkey, qtype, formula)
             values ('NEET', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [r.s, r.c, r.t, r.y, 'NEET ' + r.y, r.n, r.text, JSON.stringify(['Option one', 'Option two', 'Option three', 'Option four <b>bold</b>']), r.a,
       'Step 1: read the question.\nStep 2: apply the idea.', r.text.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 90), r.qtype || '', r.formula || '']);
  }
  return rows.length;
}
module.exports = { seed };
