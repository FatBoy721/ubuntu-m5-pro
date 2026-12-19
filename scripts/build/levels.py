import json, re, subprocess, sys
from pathlib import Path

from recipe import dsc_binary_architectures

def fields(path):
    values, key = {}, None
    for line in path.read_text().splitlines():
        if line[:1] in (' ', '\t') and key:
            values[key] += '\n' + line.strip()
        elif ':' in line:
            key, _, value = line.partition(':')
            values[key] = value.strip()
    return values

def names(relation):
    found = set()
    for alternative in re.split(r'[,|]', relation):
        alternative = re.sub(r'\([^)]*\)|\[[^]]*\]|<[^>]*>', '', alternative).strip()
        if alternative:
            found.add(alternative.split(':')[0])
    return found

recipes = sorted(path.parent.name for path in Path('packages').glob('*/recipe.json'))
built, needs, identities = {}, {}, {}
for name in recipes:
    # recipe.py prints the .dsc last; patch output may come before it.
    output = subprocess.run([sys.executable, 'scripts/recipe.py', 'prepare', name, f'out/work/{name}'],
                            stdout=subprocess.PIPE, text=True, check=True).stdout
    source = fields(Path(output.splitlines()[-1]))
    for binary in source['Binary'].split(','):
        binary = binary.strip()
        if binary in built:
            raise ValueError(f'{binary} is declared by both {built[binary]} and {name}')
        built[binary] = name
    binaries = dsc_binary_architectures(source['Package-List'])
    identities[name] = {'version': source['Version'], 'binaries': binaries}
    needs[name] = set().union(*(names(source.get(key, '')) for key in
                                ('Build-Depends', 'Build-Depends-Arch', 'Build-Depends-Indep')))
depends = {name: {built[package] for package in needs[name] if package in built} - {name}
           for name in recipes}

def reachable(start):
    seen, stack = set(), [start]
    while stack:
        for name in depends[stack.pop()]:
            if name not in seen:
                seen.add(name)
                stack.append(name)
    return seen

reach = {name: reachable(name) for name in recipes}
# Recipes that build-depend on each other (mutter and
# gnome-settings-daemon) share a level and build against Debian's
# packages of each other.
after = {name: {other for other in reach[name] if name not in reach[other]} for name in recipes}
level = {}

def place(name):
    if name not in level:
        level[name] = 1 + max((place(other) for other in after[name]), default=-1)
    return level[name]

def runner(name):
    # x86-64 guest code builds on an amd64 runner (recipe build_on).
    recipe = json.loads(Path(f'packages/{name}/recipe.json').read_text())
    return 'ubuntu-24.04' if recipe.get('build_on') == 'amd64' else 'ubuntu-24.04-arm'

levels = [[] for _ in range(1 + max(place(name) for name in recipes))]
for name in recipes:
    identity = identities[name]
    # Debhelper can generate an architecture-specific debug package
    # for each binary, unless that name is explicitly declared.
    debug = [f'{binary}-dbgsym' for binary, arch in identity['binaries'].items()
             if arch != 'all' and f'{binary}-dbgsym' not in built]
    levels[level[name]].append({'name': name, 'runner': runner(name), **identity, 'debug': debug})
for number, members in enumerate(levels):
    print(f'level {number}:', ' '.join(member['name'] for member in members), file=sys.stderr)
Path(sys.argv[1]).write_text(json.dumps(levels) + '\n')
