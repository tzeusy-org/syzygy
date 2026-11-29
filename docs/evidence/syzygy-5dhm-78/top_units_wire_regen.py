"""Rewrite the top-unit wiring script (written for the v2.66 running example) for another predecessor. Usage: regen.py <in> <out> stf|cleq"""
import sys, re, pathlib
src, out, which = sys.argv[1:4]
T = {
 'stf': dict(U='STF', l='stf', name='state figures', Name='State figures', slug='state-figures', bead='syzygy-3efd.63', ver='2.67',
             gU='REX', gl='rex', gname='running example', gver='2.66', gbead='syzygy-3efd.54'),
 'cleq': dict(U='CLEQ', l='cleq', name='claim-ledger equality', Name='Claim-ledger equality', slug='claim-ledger-equality', bead='syzygy-5dhm.35', ver='2.83',
             gU='STF', gl='stf', gname='state figures', gver='2.67', gbead='syzygy-3efd.63'),
}[which]
s = pathlib.Path(src).read_text()
# phase 1: grand (salience) -> marks
for a, b in (('is_sal_row', '@GR@'), ('SAL_', '@GU_@'), ('sal_', '@gl_@'), ("'SAL'", "'@GU@'"), ('salience ranking', '@GN@'), ('v2.80', '@GV@'), ('syzygy-5dhm.77', '@GB@')):
    s = s.replace(a, b)
# phase 2: predecessor (running example) -> new predecessor
for a, b in (('is_rex_row', f"is_{T['l']}_row"), ('REX_', f"{T['U']}_"), ('rex_', f"{T['l']}_"), ("'REX'", f"'{T['U']}'"),
             ('(rex[1]', f"({T['l']}[1]"), ('(rex[2]', f"({T['l']}[2]"), ('int(rex[', f"int({T['l']}["),
             ('dossier-running-example', f"dossier-{T['slug']}"), ('running-example-', f"{T['slug']}-"),
             ('[Running example amendment', f"[{T['Name']} amendment"), ('Running example', T['Name']), ('running example', T['name']),
             ("'2.66'", f"'{T['ver']}'"), ('v2.66', f"v{T['ver']}"), ('syzygy-3efd.54', T['bead']), ('"rex"', f'"{T["l"]}"')):
    s = s.replace(a, b)
# phase 3: marks -> new grand
for a, b in (('@GR@', f"is_{T['gl']}_row"), ('@GU_@', f"{T['gU']}_"), ('@gl_@', f"{T['gl']}_"), ("'@GU@'", f"'{T['gU']}'"),
             ('@GN@', T['gname']), ('@GV@', f"v{T['gver']}"), ('@GB@', T['gbead'])):
    s = s.replace(a, b)
i = s.index('def rename(text: str) -> str:'); j = s.index('    return text\n', i)
s = s[:j] + "    text = text.replace('top-unit coverage add to', 'top-unit coverage adds to').replace('top-unit coverage require effective', 'top-unit coverage requires effective')  # a plural predecessor name\n" + s[j:]
left = re.findall(r'\brex\b|\bREX\b|salience|@\w+@', s)
print('leftovers', sorted(set(left)))
pathlib.Path(out).write_text(s)
