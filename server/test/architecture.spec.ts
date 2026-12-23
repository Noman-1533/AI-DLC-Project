import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * Boundary rules B2 / B7 (system-context): the training Dummy OrgaTEX owns the `orgatex`
 * schema, and WeighingMS reaches it only through ORGATEX_GATEWAY over HTTP.
 */
const SRC = join(__dirname, '..', 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'generated' ? [] : sourceFiles(full);
    return full.endsWith('.ts') && !full.endsWith('.spec.ts') ? [full] : [];
  });
}

const files = sourceFiles(SRC).map((full) => ({
  path: relative(SRC, full).split(sep).join('/'),
  code: readFileSync(full, 'utf8'),
}));

describe('architecture boundaries', () => {
  it('finds the source files it guards', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('only modules/dummy-orgatex/infrastructure touches the orgatex Prisma models', () => {
    const offenders = files
      .filter((f) =>
        /\.orgatex(Batch|RecipeComponent|ConsumptionPosting|ConsumptionLine)\b/.test(f.code),
      )
      .map((f) => f.path)
      .filter((p) => !p.startsWith('modules/dummy-orgatex/infrastructure/'));
    expect(offenders).toEqual([]);
  });

  it('nothing outside the dummy imports it, except the composition root (app.module.ts)', () => {
    const offenders = files
      .filter((f) => /from '[^']*dummy-orgatex\/[^']*'/.test(f.code))
      .map((f) => f.path)
      .filter((p) => !p.startsWith('modules/dummy-orgatex/') && p !== 'app.module.ts');
    expect(offenders).toEqual([]);
  });

  it('nothing outside the device dummies imports them, except app.module.ts', () => {
    const offenders = files
      .filter((f) => /from '[^']*dummy-devices\/[^']*'/.test(f.code))
      .map((f) => f.path)
      .filter((p) => !p.startsWith('modules/dummy-devices/') && p !== 'app.module.ts');
    expect(offenders).toEqual([]);
  });

  it('nothing outside the printer dummy imports it, except app.module.ts', () => {
    const offenders = files
      .filter((f) => /from '[^']*dummy-printer\/[^']*'/.test(f.code))
      .map((f) => f.path)
      .filter((p) => !p.startsWith('modules/dummy-printer/') && p !== 'app.module.ts');
    expect(offenders).toEqual([]);
  });

  it('the tickets module prints only through the PRINTER_GATEWAY port and reads weighing through its repositories', () => {
    const tickets = files.filter((f) => f.path.startsWith('modules/tickets/'));
    expect(tickets.length).toBeGreaterThanOrEqual(5);
    const imports = tickets.flatMap((f) =>
      [...f.code.matchAll(/from '([^']*)'/g)].map((m) => ({ path: f.path, from: m[1] })),
    );
    const offenders = imports.filter(
      (i) =>
        /dummy-|adapter/.test(i.from) ||
        (/printer-gateway\//.test(i.from) &&
          !/printer-gateway\/(printer\.gateway|printer-gateway\.module)$/.test(i.from)) ||
        (/weighing\//.test(i.from) &&
          !/weighing\/(weighing\.module|infrastructure\/[a-z-]+\.repository)$/.test(i.from)),
    );
    expect(offenders).toEqual([]);
  });

  it.each(['scale-gateway', 'scanner-gateway', 'printer-gateway'])(
    'the %s never uses the database (it talks HTTP only)',
    (gatewayModule) => {
      const offenders = files
        .filter((f) => f.path.startsWith(`modules/${gatewayModule}/`))
        .filter((f) => /prisma/i.test(f.code))
        .map((f) => f.path);
      expect(offenders).toEqual([]);
    },
  );

  it('the batches module reaches OrgaTEX only through the ORGATEX_GATEWAY port, never an adapter', () => {
    const batches = files.filter((f) => f.path.startsWith('modules/batches/'));
    expect(batches.length).toBeGreaterThan(0);
    const imports = batches.flatMap((f) =>
      [...f.code.matchAll(/from '([^']*)'/g)].map((m) => ({ path: f.path, from: m[1] })),
    );
    const offenders = imports.filter(
      (i) =>
        /dummy-|adapter/.test(i.from) ||
        (i.from.includes('orgatex-gateway/') &&
          !/orgatex-gateway\/orgatex(\.gateway|-gateway\.module)$/.test(i.from)),
    );
    expect(offenders).toEqual([]);
    expect(
      batches.filter((f) => /orgatex(Batch|RecipeComponent|Consumption)/.test(f.code)),
    ).toEqual([]);
  });

  it('the weighing module reaches other contexts only through ports and the batch service', () => {
    const weighing = files.filter((f) => f.path.startsWith('modules/weighing/'));
    expect(weighing.length).toBeGreaterThan(0);
    const imports = weighing.flatMap((f) =>
      [...f.code.matchAll(/from '([^']*)'/g)].map((m) => ({ path: f.path, from: m[1] })),
    );
    const gatewayPort = /(orgatex|scale|scanner|printer)-gateway\/\1(\.gateway|-gateway\.module)$/;
    const offenders = imports.filter(
      (i) =>
        /dummy-|adapter/.test(i.from) ||
        (/-gateway\//.test(i.from) && !gatewayPort.test(i.from)) ||
        (i.from.includes('batches/') &&
          !/batches\/(batches\.module|application\/station-batch\.service)$/.test(i.from)),
    );
    expect(offenders).toEqual([]);
    expect(
      weighing.filter((f) =>
        /orgatex(Batch|RecipeComponent|Consumption)|prisma\.container/.test(f.code),
      ),
    ).toEqual([]);
  });

  it('the weighing domain is pure: no NestJS, Prisma or generated-client imports', () => {
    const domain = files.filter((f) => f.path.startsWith('modules/weighing/domain/'));
    expect(domain.length).toBeGreaterThanOrEqual(3);
    expect(
      domain
        .filter((f) => /from '(@nestjs|@prisma|[^']*generated\/)/.test(f.code))
        .map((f) => f.path),
    ).toEqual([]);
  });

  it('audit events are insert-only: no code updates or deletes them (NFR-7)', () => {
    const offenders = files
      .filter((f) => /\.auditEvent\.(update|updateMany|upsert|delete|deleteMany)\b/.test(f.code))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('the OrgaTEX gateway never uses the database (it talks HTTP only)', () => {
    const offenders = files
      .filter((f) => f.path.startsWith('modules/orgatex-gateway/'))
      .filter((f) => /prisma/i.test(f.code))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('production-path code never calls the training-only /api/_sim controls (DB-6)', () => {
    const training = ['modules/dummy-', 'modules/training-sim/'];
    const offenders = files
      .filter((f) => !training.some((prefix) => f.path.startsWith(prefix)))
      .filter((f) => /_sim\b/.test(f.code))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('the training reset registry is only fed by dummy modules', () => {
    const offenders = files
      .filter((f) => /training-sim\/training-reset\.registry/.test(f.code))
      .map((f) => f.path)
      .filter((p) => !p.startsWith('modules/dummy-') && !p.startsWith('modules/training-sim/'));
    expect(offenders).toEqual([]);
  });
});
