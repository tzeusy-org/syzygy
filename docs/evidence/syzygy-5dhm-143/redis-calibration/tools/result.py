"""Write the v3 Redis calibration's result record from the stored evidence: figures are read, never typed."""
import json, pathlib
E = pathlib.Path('docs/evidence/syzygy-5dhm-143/redis-calibration')
j = lambda n: json.loads((E / n).read_text())
subject, tallies, scores, sessions, nf = j('subject.json'), j('tallies.json'), j('scores.json'), j('sessions.json'), j('notfound-breakdown.json')
verify = {f.stem: json.loads(f.read_text())['tally'] for f in sorted((E / 'verify').glob('*.json'))}
records = {r: j(f'record-{r}.json') for r in ('r1', 'r2')}
result = {
 'format': 'polaris-benchmark-calibration/3', 'bead': 'syzygy-5dhm.143',
 'subject': records['r1']['subject'], 'protocolSha256': subject['protocolSha256'],
 'verdict': {'label': 'Observed', 'subject': subject['verdict'], 'weaker': subject['weaker'],
             'perRun': {v['run']: {'verdict': v['verdict'], 'lost': v['lost'], 'open': v['open']} for v in subject['perRun']}},
 'claims': {'label': 'Inferred', 'why': 'one model checker', 'tallies': tallies, 'notFoundBreakdown': nf},
 'answers': {'label': 'Inferred', 'why': 'one model grader', 'scores': {k: {p: v[p] for p in ('comprehension', 'depth', 'tasks', 'notStated', 'wrong', 'correct')} for k, v in scores.items()}},
 'cost': {'label': 'Inferred', 'why': 'agent-reported usage counts, cache reads included on both sides',
          'polaris': {r: records[r]['cost']['polarisTokens'] for r in records}, 'plain': records['r1']['cost']['opponentTokens'], 'sessions': sessions},
 'deterministicVerify': {'label': 'Observed', 'why': 'syzygy dossier verify --text against each arm\'s run; reported, never judged', 'tallies': verify},
 'disclosures': [
  '[Observed] The key has nine held-out questions where key.txt asks for eight; kept as written, bound by redis-key-freeze-v3.json.',
  '[Observed] Equal reach is not equal: the dossier author read the whole clone, while the plain arm and the claim checker read the screened copy (1,643 of 1,861 files). Of the counted not-found dossier claims, run 1 has 1 and run 2 has 3 that name a path present at the commit but absent from the screened copy (notFoundBreakdown).',
  '[Observed] Most counted not-found dossier claims are statistics-table rows (run 1: 6 of 8; run 2: 9 of 15) the checker says it cannot check against a tree. The v3 draw excludes navigation pages, not these rows.',
  '[Observed] The run limit --token-budget 30000000 did not bound the counted session total: run 1 counted 61,425,872 tokens and run 2 45,842,536, mostly cache reads. The protocol\'s corpus pass budget (22 runs x 30M tokens) is stated in a unit the runs do not keep to.',
  '[Observed] The dossier runs record operator minutes as Unknown; the records carry null. Every benchmark session records 0 (agent-started, unattended).',
  '[Observed] The plain text has 146 eligible sentences, under the 300 draw size; 83 were checked to count 80.',
  '[Observed] The dossier runs record no model id in their usage; the model is run.json declared.model.',
  '[Inferred] The whole calibration used one model (claude-opus-5-5) for every arm, the key, the grader and the checker.',
 ],
}
(E / 'calibration-result.json').write_text(json.dumps(result, indent=2) + '\n')
print(result['verdict'])
