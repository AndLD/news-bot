// The direction of the layers of packages/bot (stack §2), checked by `npm run check:boundaries`: an import goes only downward
// (interfaces and infrastructure → application → domain), interfaces and infrastructure never import each other, and src/main.ts,
// the composition root, is the only file that may import every layer.
const layer = (name) => `^src/${name}/`

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-imports-nothing-of-the-project',
      comment: 'The domain holds the entities and the pure rules: it imports no other layer of the project.',
      severity: 'error',
      from: { path: layer('domain') },
      to: { path: '^src/', pathNot: layer('domain') }
    },
    {
      name: 'application-imports-only-domain',
      comment: 'The use cases and their ports import the domain only.',
      severity: 'error',
      from: { path: layer('application') },
      to: { path: '^src/', pathNot: [layer('application'), layer('domain')] }
    },
    {
      name: 'infrastructure-not-into-interfaces',
      comment: 'The adapters import the application and the domain, never the interfaces.',
      severity: 'error',
      from: { path: layer('infrastructure') },
      to: { path: [layer('interfaces'), '^src/main\\.ts$'] }
    },
    {
      name: 'interfaces-not-into-infrastructure',
      comment: 'The handlers and the jobs import the application and the domain, never the adapters.',
      severity: 'error',
      from: { path: layer('interfaces') },
      to: { path: [layer('infrastructure'), '^src/main\\.ts$'] }
    },
    {
      name: 'only-the-layers-and-the-root',
      comment:
        'Every source file is in one of the four layers or is the composition root src/main.ts: a file elsewhere fails once it imports anything.',
      severity: 'error',
      from: {
        path: '^src/',
        pathNot: ['^src/(domain|application|infrastructure|interfaces)/', '^src/main\\.ts$']
      },
      to: {}
    },
    {
      name: 'no-circular',
      comment: 'A cycle of imports hides the direction of the layers.',
      severity: 'error',
      from: { path: '^src/' },
      to: { circular: true }
    },
    {
      name: 'no-unresolvable',
      comment: 'An import that cannot be resolved is a typo or a missing dependency.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true }
    }
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default']
    }
  }
}
