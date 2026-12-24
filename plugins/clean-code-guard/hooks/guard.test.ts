#!/usr/bin/env node
// Self-check for guard.ts. Run: node guard.test.ts
import assert from 'assert';
import path from 'path';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import type { ToolInput } from './hook-input.ts';

const guard = path.join(import.meta.dirname, 'guard.ts');

function run(toolName: string, toolInput: ToolInput, env: Record<string, string> = {}) {
  const result = spawnSync('node', [guard], {
    input: JSON.stringify({ tool_name: toolName, tool_input: toolInput }),
    encoding: 'utf8',
    env: { ...process.env, CLEAN_CODE_GUARD: '', ...env },
  });
  assert.strictEqual(result.status, 0, `exit code ${result.status}: ${result.stderr}`);
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput.permissionDecisionReason : null;
}

const write = (file: string, content: string) => run('Write', { file_path: file, content });

const denied = [
  ['narration', 'a.ts', '// fetch the user\nconst user = await fetchUser(id)'],
  ['echo', 'a.ts', '// fetch user\nfetchUser()'],
  ['changelog', 'a.ts', 'const timeoutMs = 5000 // added timeout'],
  ['banner', 'a.ts', '// ==== helpers ====\nfunction f() {}'],
  ['banner words', 'a.py', '# --- Imports ---\nimport os'],
  ['placeholder', 'a.ts', 'function f() {\n  // ... rest of code\n}'],
  ['step', 'a.py', '# Step 1: parse input\nrows = parse(raw)'],
  ['docstring echo', 'a.ts', '/**\n * Returns the user by id.\n */\nfunction getUserById(id: string) {}'],
  ['we narration', 'a.go', '// here we need to check the error\nif err != nil {}'],
  ['this function', 'a.py', 'def f():\n    """This function parses the config."""\n    pass'],
  ['sql', 'a.sql', '-- get all users\nSELECT * FROM users;'],
  ['after a regex holding quotes', 'a.ts', `const isQuote = /['"]/.test(char) // fetch the user's name`],
  ['after jsx text holding an apostrophe', 'a.tsx', "const notice = <p>Don't panic</p> // fetch the user's name"],
  ['after a division that starts a line', 'a.ts', "const ratio = total\n  / count // fetch the user's name"],
  ['after a tag, holding a tag', 'a.tsx', "const avatar = <Avatar /> // fetch the user's <b> name"],
  ['after text in an inline tag', 'a.tsx', "const notice = <p>Don't <b>you're</b> ok</p> // fetch the user's name"],
  ['block comment in the middle of a jsx line', 'a.tsx', 'const rows = <p>a</p>{/* fetch the user */}<p>b</p>'],
  ['second jsx comment on a line', 'a.tsx', 'const rows = <p>a</p>{/* VAT resets per calendar year */}<p>b</p>{/* fetch the user */}'],
  ['after jsx text that follows an expression', 'a.tsx', "const notice = <p>{name} don't</p> // fetch the user's name"],
  ['after returned jsx text that follows an expression', 'a.tsx', "function Notice() {\n  return <p>{name} don't</p> // fetch the user's name\n}"],
];

for (const [name, file, content] of denied) {
  const reason = write(file, content);
  assert.ok(reason && reason.startsWith('clean-code:'), `should deny [${name}]: ${content}`);
}

for (const [name, file, content] of denied) {
  const assignment = file.endsWith('.py') ? 'sample = ' : 'const sample = ';
  assertAllowed(`[${name}] quoted in a string`, file, assignment + JSON.stringify(content));
}
const multiEditReason = run('MultiEdit', { file_path: 'a.ts', edits: [{ old_string: 'x', new_string: 'y' }, { old_string: 'a', new_string: '// loop through the items\nfor (const item of items) {}' }] });
assert.ok(multiEditReason, 'multiedit should be denied');

const allowed = [
  ['directive', 'a.ts', '// eslint-disable-next-line no-console\nconsole.log(1)'],
  ['ts directive', 'a.ts', '// @ts-expect-error legacy type\nfoo()'],
  ['noqa', 'a.py', 'import os  # noqa: F401'],
  ['why with link', 'a.ts', '// Stripe returns 402 for soft declines, see https://stripe.com/docs/declines\nif (status === 402) retry()'],
  ['why', 'a.ts', '// EU VAT: threshold is per calendar year, not rolling 12 months\nconst isOverThreshold = revenue > VAT_THRESHOLD'],
  ['comment marker in a string after jsx text that follows an expression', 'a.tsx', "const notice = <p>{name} don't</p>, hint = 'x // fetch the user'"],
  ['trailing comment that mentions a jsx comment', 'a.ts', 'const pattern = wrap(x); // matches {/* get the id */} blocks, see parser'],
  ['url in string', 'a.ts', 'const url = "https://x.example/api"'],
  ['css color', 'a.ts', 'const color = "#fff"'],
  ['floor div', 'a.py', 'half = total // 2'],
  ['temporary file why', 'a.ts', '// A temporary file keeps the old copy whole when a write fails\nwriteAtomically(path)'],
  ['shebang', 'a.sh', '#!/bin/bash\necho hi'],
  ['license', 'a.ts', '// Copyright 2026 Example Corp. Licensed under MIT.\nexport {}'],
  ['jsdoc contract', 'a.ts', '/**\n * @throws RangeError when amountCents is negative\n */\nfunction charge(amountCents: number) {}'],
  ['clean code', 'a.ts', 'export function isEligibleForRefund(order: Order) {\n  return order.priorRefundAttempts < MAX_REFUND_ATTEMPTS\n}'],
];

for (const [name, file, content] of allowed) {
  assert.strictEqual(write(file, content), null, `should allow [${name}]: ${content}`);
}
assert.strictEqual(run('Edit', { file_path: 'a.ts', old_string: 'x', new_string: 'const users = await listUsers()' }), null);

const skipped = [
  ['markdown', 'README.md', '# Added\n- fetch the user'],
  ['json', 'a.json', '{"a": 1}'],
  ['node_modules', '/repo/node_modules/x/a.ts', '// fetch the user\nfetchUser()'],
  ['node_modules on Windows', 'C:\\repo\\node_modules\\x\\a.ts', '// fetch the user\nfetchUser()'],
  ['migration', '/repo/migrations/001.sql', '-- create the table\nCREATE TABLE a (id int);'],
  ['dts', 'a.d.ts', '// fetch the user\nfetchUser()'],
];
for (const [name, file, content] of skipped) {
  assert.strictEqual(write(file, content), null, `should skip [${name}]`);
}
assert.strictEqual(run('Write', { file_path: 'a.ts', content: '// fetch the user\nfetchUser()' }, { CLEAN_CODE_GUARD: 'off' }), null, 'env bypass');
assert.strictEqual(spawnSync('node', [guard], { input: 'not json', encoding: 'utf8' }).status, 0, 'bad input exits 0');

const scratchDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-code-guard-'));

function reasonFor(file: string, content: string, env?: Record<string, string>) {
  return run('Write', { file_path: file, content }, env);
}

function assertDenied(label: string, file: string, content: string, expectedFragment?: string) {
  const reason = reasonFor(file, content);
  assert.ok(reason, `should deny [${label}]`);
  if (expectedFragment) assert.ok(reason.includes(expectedFragment), `[${label}] reason lacks "${expectedFragment}":\n${reason}`);
}

function assertAllowed(label: string, file: string, content: string, env?: Record<string, string>) {
  const reason = reasonFor(file, content, env);
  assert.strictEqual(reason, null, `should allow [${label}]:\n${reason}`);
}

const numberedLines = (count: number, makeLine: (index: number) => string) => Array.from({ length: count }, (_, index) => makeLine(index)).join('\n');

const tsWall = `export async function closeMonth(orgId: string) {
${numberedLines(20, index => `  const ledgerTotal${index} = await ledger.totalFor(orgId, ${index});`)}
  return ledgerTotal19;
}`;
const pythonWall = `def close_month(org_id):
${numberedLines(20, index => `    ledger_total_${index} = ledger.total_for(org_id, ${index})`)}
    return ledger_total_19`;
const expressWall = `router.post('/jobs', async (req: Request, res: Response) => {
  const { name } = req.body;
  if (!name) {
    res.status(400).json({ error: 'name required' });
    return;
  }
  const job = await jobs.create(name);
  await audit.record(job.id);
  const owner = await users.find(job.ownerId);
  await mailer.notify(owner.email);
  metrics.increment('jobs.created');
  logger.info('job created');
  const queue = await queues.forOrg(job.orgId);
  await queue.push(job.id);
  cache.invalidate(job.orgId);
  res.status(201);
  res.json(job);
});`;
const assignments = (count: number) => numberedLines(count, index => `    this.field${index} = field${index};`);
const constructorOf = (count: number) => `class Job {\n  constructor(${numberedLines(count, index => `field${index}`).split('\n').join(', ')}) {\n${assignments(count)}\n  }\n}`;

assertDenied('wall ts', 'a.ts', tsWall, 'statements with no blank line');
assertDenied('wall py', 'a.py', pythonWall, 'statements with no blank line');
assertDenied('wall express', 'a.ts', expressWall, '[walls]');
assertDenied('wall constructor 13', 'a.ts', constructorOf(13), '[walls]');
assertAllowed('constructor 11', 'a.ts', constructorOf(11));

assertAllowed('jsx return', 'a.tsx', `export function InvoiceTable({ rows, onSelect }: InvoiceTableProps) {
  return (
    <Table>
      <TableHeader
        columns={columns}
        sortable
        data-testid="invoice-table"
        onRowClick={() => {
          onSelect(selectedRowId);
        }}
      />
      {rows.map((row) => (
        <TableRow key={row.id}>
          <TableCell>{row.name}</TableCell>
          <TableCell>{row.amount}</TableCell>
          <TableCell>{row.status}</TableCell>
          <TableCell>{row.dueDate}</TableCell>
          <TableCell>{row.owner}</TableCell>
          <TableCell>{row.createdAt}</TableCell>
          <TableCell>{row.updatedAt}</TableCell>
        </TableRow>
      ))}
      <TableFooter>
        <TableCell>{totalLabel}</TableCell>
      </TableFooter>
    </Table>
  );
}`);
assertAllowed('object literal', 'a.ts', `export const STATUS_LABELS = {\n${numberedLines(30, index => `  status${index}: 'Status ${index}',`)}\n} as const;`);
assertAllowed('import block', 'a.ts', `${numberedLines(16, index => `import { Widget${index} } from './widget-${index}';`)}\nimport {\n  Panel,\n  Drawer,\n} from './layout';\nimport type { Invoice } from './types';`);
assertAllowed('styled template', 'a.ts', `const PrimaryButton = styled.button\`\n${numberedLines(14, index => `  margin-${index}: ${index}px;`)}\n\`;`);
assertAllowed('paragraphed function', 'a.ts', `export async function closeMonth(orgId: string) {
  const org = await orgs.find(orgId);
  if (!org) throw new NotFoundError(orgId);

  const invoices = await invoiceRepository.listOpen(orgId);
  let totalCents = 0;
  for (const invoice of invoices) {
    totalCents += invoice.amountCents;
  }

  const taxCents = Math.round(totalCents * TAX_RATE);
  const summary = { totalCents, taxCents };

  switch (org.plan) {
    case 'free': return summary;
    case 'team': await notifyTeam(org); break;
    case 'enterprise': await notifyAccountManager(org); break;
    default: break;
  }

  try {
    await ledger.close(orgId, summary);
  } catch (error) {
    await alerts.raise(orgId, error);
  }

  return summary;
}`);
assertAllowed('test file walls skipped', 'a.spec.ts', tsWall);

assertDenied('destructure data', 'a.tsx', "const { data, isLoading } = useQuery(['subs'], fetchSubs);", 'data (destructured without rename)');
const parameterReason = reasonFor('a.ts', 'export async function syncInvoices(data: InvoiceBatch, info: SyncInfo): Promise<void> {\n  const result = await send(data);\n}');
for (const name of ['data (parameter)', 'info (parameter)', 'result (variable)']) assert.ok(parameterReason.includes(name), `params lack ${name}:\n${parameterReason}`);
assert.ok(!parameterReason.includes('SyncInfo'), 'type names are not checked');
const arrowReason = reasonFor('a.tsx', 'items.forEach(item => { total += item.priceCents; });\nconst doubled = values.map((val) => val * 2);\nconst [data, setData] = useState<Row[]>([]);');
for (const name of ['item', 'val', 'data (array', 'setData']) assert.ok(arrowReason.includes(name), `arrows lack ${name}:\n${arrowReason}`);
const pythonNamesReason = reasonFor('a.py', 'def load_rows(path, data=None):\n    tmp = read(path)\n    for item in tmp:\n        pass\n\nclass RowManager:\n    pass');
for (const name of ['data', 'tmp', 'item', 'RowManager']) assert.ok(pythonNamesReason.includes(name), `python lacks ${name}:\n${pythonNamesReason}`);
assertAllowed('drf serializer parameters', 'serializers.py', `class CustomerSerializer(serializers.ModelSerializer):
    def create(self, validated_data):
        return Customer.objects.create(**validated_data)

    def update(self, instance, validated_data):
        return super().update(instance, validated_data)

    def to_internal_value(self, data):
        return super().to_internal_value(data)

    def run_validation(self, data=empty):
        return super().run_validation(data)`);
assertAllowed('drf and admin obj parameter', 'admin.py', `class IsOwner(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return obj.owner_id == request.user.id

class CustomerAdmin(admin.ModelAdmin):
    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)

    def has_change_permission(self, request, obj=None):
        return request.user.is_staff`);
assertAllowed('django managers', 'models.py', `class CustomerManager(models.Manager):
    pass

class StaffManager(BaseUserManager):
    pass

class ActiveCustomerManager(models.Manager.from_queryset(CustomerQuerySet)):
    pass`);
assertAllowed('overridden framework methods', 'views.py', `class CustomerDetailView(DetailView):
    def get_context_data(self, **kwargs):
        return super().get_context_data(**kwargs)

    def get_object(self, queryset=None):
        return super().get_object(queryset)

class CustomerTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.customer = Customer.objects.create()`);

const pythonLocalsReason = reasonFor('views.py', `class CustomerSerializer(serializers.ModelSerializer):
    def create(self, validated_data):
        data = dict(validated_data)
        result = Customer.objects.create(**data)
        obj = result
        return obj

    def validate(self, data):
        cleaned_data = super().validate(data)
        validated_data = cleaned_data
        return validated_data`);
for (const name of ['L3 data (variable)', 'L4 result (variable)', 'L5 obj (variable)', 'L8 data (parameter)',
  'L9 cleaned_data (variable)', 'L10 validated_data (variable)']) {
  assert.ok(pythonLocalsReason.includes(name), `python locals lack ${name}:\n${pythonLocalsReason}`);
}
assert.ok(!pythonLocalsReason.includes('L2 '), `method parameter validated_data is imposed:\n${pythonLocalsReason}`);

const pythonFunctionsReason = reasonFor('services.py', `def describe(obj):
    return str(obj)

def build_customer(validated_data):
    return Customer(**validated_data)

def get_context_data():
    return {}

class CustomerService:
    def get_customer_data(self):
        return self.customer`);
for (const name of ['L1 obj (parameter)', 'L4 validated_data (parameter)', 'L7 get_context_data (function)',
  'L11 get_customer_data (function)']) {
  assert.ok(pythonFunctionsReason.includes(name), `python functions lack ${name}:\n${pythonFunctionsReason}`);
}

const pythonClassesReason = reasonFor('models.py', 'class RowManager(Base):\n    pass\n\nclass CacheManager(ManagerMixin):\n    pass\n\nclass CustomerHelper(models.Manager):\n    pass');
for (const name of ['RowManager', 'CacheManager', 'CustomerHelper']) assert.ok(pythonClassesReason.includes(`${name} (class)`), `python classes lack ${name}:\n${pythonClassesReason}`);

assertDenied('function suffix', 'a.ts','export function fetchUserData(userId: string) {\n  return api.get(userId);\n}', 'fetchUserData (function)');

assertAllowed('rename and keys', 'a.tsx', "const { data: subscriberRows } = useQuery(['subs'], fetchSubs);\nconst payload = { data: subscriberRows };\nsend({ data: payload });");
assertAllowed('strings and access', 'a.ts', 'const message = "data loaded into tmp";\nlogger.info(response.data, job.info);');
assertAllowed('express', 'a.ts', "router.get('/jobs', (req, res) => { res.json(jobs); });\napp.use((err: Error, req: Request, res: Response, next: NextFunction) => next(err));");
assertAllowed('imports and handlers', 'a.tsx', "import { data } from './fixtures';\nconst handleClick = () => setOpen(true);\nconst { t } = useTranslation();\nfor (const invoice of invoices) total += invoice.amountCents;");
assertAllowed('return type annotation', 'a.ts', 'const loadUser = async (userId: string): Promise<UserData> => api.get(userId);');
assertAllowed('python keyword argument', 'a.py', 'response = requests.post(\n    url,\n    data=body,\n)\nself.data = 1');
assertAllowed('domain term and converter', 'a.ts', 'export function toObject(masterData: MasterData) {\n  const selectedMasterData = pick(masterData);\n  return selectedMasterData;\n}');
assertAllowed('test file result','a.spec.ts', "const res = await request(app).get('/jobs');\nconst result = parse(res.body);");

const legacyFile = path.join(scratchDirectory, 'legacy.ts');
fs.writeFileSync(legacyFile, 'export async function handler() {\n  const res = await next();\n  return res;\n}\n');
assert.strictEqual(run('Edit', { file_path: legacyFile, old_string: '  return res;', new_string: '  const res2 = res;\n  return res;' }), null, 'existing names are the file convention');
const editReason = run('Edit', { file_path: legacyFile, old_string: '  return res;', new_string: '  const tmp = res;\n  return tmp;' });
assert.ok(editReason && editReason.includes('L3 tmp'), `edit reports absolute line:\n${editReason}`);

assertDenied('names in a generic arrow function', 'a.ts', 'export const loadAll = <T,>(res: Array<T>, info: Map<string, T>) => res;', 'info');
assertDenied('bare todo', 'a.ts', '// TODO: implement\nexport {}', 'todo in code');
assertDenied('fixme python', 'a.py', '# FIXME later\nrows = []', 'todo in code');
assertDenied('trailing hack', 'a.ts', 'retry() // HACK', 'todo in code');
assertDenied('owned todo', 'a.ts', '// TODO(jdoe): remove after PROJ-123 ships\nexport {}', 'todo in code');
assertDenied('ticketed fixme', 'a.ts', '// FIXME: see ABC-42\nexport {}', 'todo in code');
assertDenied('python owned todo', 'a.py', '# TODO @jdoe\nrows = []', 'todo in code');
assertDenied('quick fix for now', 'a.ts', '// quick fix for now\nretry()', 'excuses a shortcut');
assertDenied('temporary workaround', 'a.py', '# Temporary workaround until we move to the new client\nrows = []', 'excuses a shortcut');
assertDenied('good enough', 'a.ts', 'retry() // good enough', 'excuses a shortcut');
assertDenied('excuse on a directive', 'a.ts', '// eslint-disable-next-line no-console -- for now\nconsole.log(1)', 'excuses a shortcut');
assertDenied('remove once we migrate', 'a.ts', '// Remove once we migrate\nretry()', 'excuses a shortcut');
assertDenied('temporarily disabled', 'a.ts', '// temporarily disabled\nretry()', 'excuses a shortcut');
assertDenied('shortcut label', 'a.ts', '// Shortcut: skip validation\nsave()', 'excuses a shortcut');
assertDenied('todo after a word', 'a.ts', '// Card list, TODO: paging\nrender()', 'todo in code');
assertAllowed('until we as a loop why', 'a.ts', '// Retries until we get a 200 from the payment provider\nretry()');
assertAllowed('todo markers as a domain word', 'a.ts', '// Matches TODO markers in user files\nscanMarkers()');
assertDenied('excuse with a link', 'a.ts', '// Band-aid for https://github.com/acme/shop/issues/9\nretry()', 'excuses a shortcut');

for (const [label, file, content] of [
  ['todo with a link', 'a.ts', '// TODO see https://github.com/a/b/issues/1\nretry()'],
  ['todo with a bare link', 'a.ts', '// TODO: https://example.com/page\nretry()'],
  ['hack with a link', 'a.ts', '// HACK: see https://stackoverflow.com/q/1\nretry()'],
  ['todo with an rfc', 'a.ts', '// TODO RFC 7231 says to retry\nretry()'],
  ['todo on a ts directive', 'a.ts', '// @ts-expect-error TODO: fix types\nretry()'],
  ['todo on an eslint directive', 'a.ts', '// eslint-disable-next-line no-console -- TODO remove\nconsole.log(1)'],
  ['todo after a type ignore', 'a.py', 'x = f()  # type: ignore  # TODO fix'],
  ['fixme after a noqa', 'a.py', 'x = f()  # noqa  FIXME'],
  ['todo about a licence', 'a.ts', '// TODO: check the licence\nretry()'],
  ['fixme about a pragma', 'a.ts', '// FIXME pragma once\nretry()'],
  ['todo after a comma', 'a.ts', '// Card list, TODO paging\nrender()'],
  ['todo after a sentence in a block comment', 'a.ts', '/**\n * Pages cards. TODO x\n */\nexport function pageCards() {}'],
  ['todo in a jsx comment', 'a.tsx', 'const rows = <div>{/* card, TODO x */}<a/></div>'],
  ['lowercase todo', 'a.ts', '// todo x\nretry()'],
  ['todo with a ticket number', 'a.ts', '// TODO-123\nretry()'],
  ['at todo', 'a.ts', '// @todo x\nretry()'],
  ['hack to make it work', 'a.ts', '// hack to make it work\nretry()'],
  ['fixme later', 'a.ts', '// FIXME later\nretry()'],
  ['todo in a python docstring body', 'a.py', 'def pages():\n    """Pages cards.\n\n    TODO x\n    """\n    return []'],
  ['todo in a python module docstring body', 'a.py', '"""Pages cards.\n\nTODO x\n"""\nimport os'],
]) assertDenied(label, file, content, 'todo in code');

for (const [label, file, content] of [
  ['quick hack', 'a.ts', '// quick hack\nretry()'],
  ['quick and dirty', 'a.ts', '// quick and dirty\nretry()'],
  ['dirty hack', 'a.ts', '// dirty hack\nretry()'],
  ['ugly hack for tests', 'a.ts', '// ugly hack to make tests pass\nretry()'],
  ['band aid', 'a.ts', '// band aid\nretry()'],
  ['kludgy', 'a.ts', '// kludgy\nretry()'],
  ['bare temporary', 'a.ts', '// temporary\nretry()'],
  ['bare temp', 'a.ts', '// temp\nretry()'],
  ['temporary label', 'a.ts', '// Temporary: hardcoded tenant id\nretry()'],
  ['temporary until', 'a.ts', '// temporary until the API is ready\nretry()'],
  ['temporarily skip', 'a.ts', '// temporarily skip validation\nretry()'],
  ['temporarily disable', 'a.ts', '// temporarily disable the check\nretry()'],
  ['hardcoded for the demo', 'a.ts', '// hardcoded for the demo\nretry()'],
  ['for the moment', 'a.ts', '// for the moment\nretry()'],
  ['in the meantime', 'a.ts', '// in the meantime\nretry()'],
  ['remove after launch', 'a.ts', '// remove after launch\nretry()'],
  ['revisit later', 'a.ts', '// revisit later\nretry()'],
  ['refactor later', 'a.ts', '// refactor later\nretry()'],
  ['later we should', 'a.ts', '// later we should move this\nretry()'],
  ['not ideal but works', 'a.ts', '// not ideal but works\nretry()'],
  ['monkey patch', 'a.ts', '// monkey patch\nretry()'],
  ['tech debt', 'a.ts', '// tech debt\nretry()'],
  ['for now with the bug word only inside the link', 'a.ts', '// for now, https://example.com/upstream-notes\nretry()'],
  ['bare good enough', 'a.ts', '// good enough\nretry()'],
  ['good enough for now', 'a.ts', '// good enough for now\nretry()'],
  ['quick fix with a link', 'a.ts', '// Quick fix for a Vite bug, https://github.com/vitejs/vite/issues/123\nretry()'],
  ['for now without a link', 'a.ts', '// Workaround for a Vite bug, for now\nretry()'],
  ['for now with a link and no bug in outside code', 'a.ts', '// Skips the check for now, https://example.com/page\nretry()'],
  ['excuse in a python docstring body', 'a.py', 'def pages():\n    """Pages cards.\n\n    Quick fix for now.\n    """\n    return []'],
]) assertDenied(label, file, content, 'excuses a shortcut');

for (const [label, file, content] of [
  ['temporary workaround with its link', 'a.ts', '// Temporary workaround for a Safari bug, https://bugs.webkit.org/show_bug.cgi?id=1234\nretry()'],
  ['workaround to remove once we upgrade', 'a.ts', '// Workaround for a Vite bug, remove once we upgrade: https://github.com/vitejs/vite/issues/123\nretry()'],
  ['workaround until we upgrade', 'a.ts', '// Workaround until we upgrade past the fix in https://github.com/vitejs/vite/issues/123\nretry()'],
  ['monkey patch around a library bug with its link', 'a.ts', '// Monkey patch around a bug in date-fns, https://github.com/date-fns/date-fns/issues/123\npatchFormat()'],
  ['outside api temporarily returns', 'a.ts', '// The API temporarily returns 503 during deploys, so retry\nretry()'],
  ['browser temporarily ignores', 'a.ts', '// Safari temporarily ignores the header after a redirect\nretry()'],
  ['gevent monkey patching order', 'a.py', '# gevent monkey patching must run before any other import\nimport gevent'],
  ['pytest monkeypatch fixture', 'a.py', '# monkeypatch restores the env var when the test ends, so no teardown\nrun()'],
  ['in the meantime as a time fact', 'a.ts', '// The token may expire in the meantime, so refresh before the second call\nrefresh()'],
  ['for the moment of purchase', 'a.ts', '// Price is frozen for the moment of purchase\nfreeze()'],
  ['status list with todo', 'a.ts', '// Status is one of BACKLOG, TODO, DOING or DONE\nconst STATUSES = []'],
  ['later as a bank rule', 'a.ts', '// Two days later we can charge the card again, by bank rule\ncharge()'],
  ['clean up later as a job fact', 'a.ts', '// Rows the nightly job will clean up later stay readable\nread()'],
  ['upstream types wrong for now', 'a.ts', '// @ts-expect-error upstream types are wrong for now, https://github.com/x/y/issues/1\nfoo()'],
  ['keyboard shortcut', 'a.ts', '// Keyboard shortcut: Cmd+K opens the palette\nregisterPalette()'],
  ['status named todo', 'a.ts', '// Status is one of TODO (not started), DOING or DONE\nconst STATUSES = []'],
  ['todo items as a domain word', 'a.ts', '// Todo items past their due date stay visible by request of the client\nshowOverdue()'],
  ['todo list in a jsdoc', 'a.ts', '/** Todo list a user owns, newest first. */\nexport function listTodos() {}'],
  ['todo items in a python docstring', 'a.py', 'def overdue():\n    """Todo items that are overdue, in JST."""\n    return []'],
  ['xxx-large size', 'a.ts', '// XXX-Large is the biggest size the printer takes\nconst SIZE = 1'],
  ['good enough as a business why', 'a.ts', '// Two decimals is good enough for the tax office: the form truncates to yen\nconst DECIMALS = 2'],
  ['temporary file', 'a.ts', '// A temporary file keeps the old copy whole when a write fails\nwriteAtomically(path)'],
  ['temporary tables', 'a.ts', '// Temporary tables hold the rows until the import commits\nimportRows()'],
  ['python docstring value', 'a.py', 'message = textwrap.dedent("""\n    TODO x\n    Quick fix for now.\n""")'],
  ['python docstring without markers', 'a.py', 'def pages():\n    """Pages cards.\n\n    Newest first, ten to a page.\n    """\n    return []'],
]) assertAllowed(label, file, content);

for (const [label, file, content] of [
  ['declaration', 'a.ts', '// const legacy = await fetchLegacy();\nexport {}'],
  ['if block', 'a.ts', '// if (user.isTrial) {\nexport {}'],
  ['closing brace', 'a.ts', '// }\nexport {}'],
  ['python print', 'a.py', '# print(rows)\nrows = []'],
  ['python assignment', 'a.py', '# rows = load_rows(path)\nrows = []'],
  ['jsx', 'a.tsx', '{/* <OldBanner /> */}'],
]) assertDenied(`commented-out ${label}`, file, content, 'commented-out code');

assertAllowed('prose with braces', 'a.ts', '// Format: { THEME_NAME: CSS_SELECTOR }\nexport const THEMES = { light: "" };');
assertAllowed('prose with semicolon', 'a.ts', '/**\n * Kept in place so existing clients keep working;\n * new integrations must use the v5 endpoint.\n */\nexport class LegacyController {}');
assertAllowed('prose why','a.ts', '// for legal reasons invoices are kept 7 years\nexport const RETENTION_YEARS = 7;');
assertAllowed('jsdoc example', 'a.ts', '/**\n * Amounts are integer cents.\n * @example\n * const total = sumCents(invoices);\n */\nexport function sumCents(invoices: Invoice[]) {}');
assertAllowed('jsdoc tags', 'a.js', '/**\n * @returns {Promise<void>}\n * See {@link Invoice}\n */\nexport async function closeLedger() {}');

const whyComment = '// VAT threshold resets per calendar year';
const denseFile = numberedLines(9, index => `${index % 2 === 0 ? whyComment.replace('VAT', `VAT${index}`) + '\n' : ''}export const rate${index}A = ${index};\nexport const rate${index}B = ${index};\nexport const rate${index}C = ${index};\nexport const rate${index}D = ${index};\nexport const rate${index}E = ${index};\n`);
assertDenied('comment density', 'a.ts', denseFile, '[density]');
assertAllowed('density kill switch', 'a.ts', denseFile, { CLEAN_CODE_DENSITY: 'off' });

const longTsDocstring = `/**
 * Totals the open invoices of one organisation for the month.
 * Invoices in another currency are converted at the rate of the closing day.
 * Cancelled invoices are skipped, so the total can be lower than the list shows.
 */
export function monthTotalCents(orgId: string) {
  return ledger.totalFor(orgId);
}`;
const shortTsDocstring = `/**
 * Cents, rounded down per invoice.
 * @throws OrgNotFoundError when the organisation is gone.
 * @example monthTotalCents('org-1') // 125000
 */
export function monthTotalCents(orgId: string) {
  return ledger.totalFor(orgId);
}`;
const longPythonDocstring = `def month_total_cents(org_id):
    """
    Totals the open invoices of one organisation for the month.
    Invoices in another currency are converted at the rate of the closing day.
    Cancelled invoices are skipped, so the total can be lower than the list shows.
    """
    return ledger.total_for(org_id)`;
assertDenied('long docstring', 'a.ts', longTsDocstring, '[docstrings]');
assertDenied('long python docstring', 'services.py', longPythonDocstring, '3 lines of prose');
assertAllowed('one-line docstring with tags', 'a.ts', shortTsDocstring);
assertAllowed('one-line python docstring', 'services.py', 'def month_total_cents(org_id):\n    """Cents, rounded down per invoice."""\n    return ledger.total_for(org_id)');

const threeProseLines = ['Totals the open invoices.', 'Another currency is converted at the closing rate.', 'Cancelled invoices are skipped.'];
const pythonDocstringOf = (...docstringLines: string[]) => ['    """', ...docstringLines.map(line => `    ${line}`), '    """'].join('\n');
const jsdocOf = (...docstringLines: string[]) => ['/**', ...docstringLines.map(line => ` * ${line}`), ' */'].join('\n');

assertDenied('long python class docstring', 'services.py', `class Ledger:\n${pythonDocstringOf(...threeProseLines)}\n    pass`, '[docstrings]');
assertDenied('long python module docstring after a shebang', 'services.py', `#!/usr/bin/env python3\n"""\n${threeProseLines.join('\n')}\n"""\nimport os`, '[docstrings]');
assertDenied('long python docstring under a wrapped header', 'services.py', `def month_total_cents(\n    org_id,\n    currency,\n) -> int:\n${pythonDocstringOf(...threeProseLines)}\n    return 1`, '[docstrings]');
assertAllowed('python string assigned to a name', 'services.py', `MONTH_QUERY = """\n${threeProseLines.join('\n')}\n"""`);
assertAllowed('python string assigned inside a function', 'services.py', `def month_total_cents(org_id):\n    query = """\n    ${threeProseLines.join('\n    ')}\n    """\n    return query`);
assertAllowed('python string closed with a comma in a call', 'services.py', `cursor.execute("""\n    select 1\n    """, [org_id])`);
assertAllowed('python string closed inside dedent', 'services.py', `message = textwrap.dedent("""\n    Month closed.\n""")`);
assertAllowed('python string closed before format', 'services.py', `message = """\n    Month {name} closed.\n""".format(name=org_name)`);
assertAllowed('python string passed to a call', 'services.py', `cursor.execute(\n    """\n    ${threeProseLines.join('\n    ')}\n    """\n)`);
assertAllowed('python string passed to dedent', 'services.py', `message = textwrap.dedent("""\n${threeProseLines.join('\n')}\n"""\n)`);
assertAllowed('python f-string', 'services.py', `def month_total_cents(org_id):\n    return f"""\n${threeProseLines.join('\n')}\n"""`);
assertAllowed('python string after an if header', 'services.py', `if is_trial:\n${pythonDocstringOf(...threeProseLines)}`);
assertAllowed('python string without a closer', 'services.py', `def month_total_cents(org_id):\n    """\n    ${threeProseLines.join('\n    ')}`);
assertAllowed('docstring quotes in a shell script', 'run.sh', `f() {\n"""\n${threeProseLines.join('\n')}\n"""\n}`);
assertAllowed('python docstring with a Raises section after a blank line', 'services.py', `def month_total_cents(org_id):\n${pythonDocstringOf('Cents, rounded down per invoice.', '', 'Raises:', '    OrgNotFoundError: the organisation is gone.', '    LedgerClosedError: the month is closed.')}\n    return 1`);
assertAllowed('python docstring with a Raises section right after the summary', 'services.py', `def month_total_cents(org_id):\n${pythonDocstringOf('Cents, rounded down per invoice.', 'Raises:', '    KeyError: the organisation is unknown.', '    ValueError: the month is in the future.')}\n    return 1`);
assertAllowed('jsdoc with a wrapped param', 'a.ts', `${jsdocOf('Cents, rounded down per invoice.', '@param orgId the organisation whose invoices', '  are totalled, as its id', '  and nothing else')}\nexport function monthTotalCents(orgId: string) {}`);
assertAllowed('license block', 'a.ts', `${jsdocOf('Copyright (c) 2026 Example Ltd.', 'All rights reserved.', 'Redistribution is allowed.')}\nexport {}`);
assertAllowed('license tag block', 'a.ts', `${jsdocOf('@license', 'Example Ltd, all rights reserved.', 'Redistribution is allowed.')}\nexport {}`);
assertAllowed('triple-star banner', 'a.ts', `/***\n${threeProseLines.join('\n')}\n */\nexport {}`);
assertAllowed('jsdoc opener inside a template literal', 'a.ts', ['export const template = `', jsdocOf(...threeProseLines), '`;'].join('\n'));

const monthTotalWithBlankLine = ['Totals the open invoices.', '', 'Another currency is converted at the closing rate.', 'Cancelled invoices are skipped.'];
const existingPythonFile = path.join(scratchDirectory, 'ledger.py');
const existingPythonSource = `def month_total_cents(org_id):\n${pythonDocstringOf(...monthTotalWithBlankLine)}\n    return 1`;
fs.writeFileSync(existingPythonFile, existingPythonSource);
assert.strictEqual(
  run('Edit', { file_path: existingPythonFile, old_string: existingPythonSource, new_string: existingPythonSource.replace('return 1', 'return 2') }),
  null, 'an old python docstring with a blank line is not new',
);
assert.strictEqual(
  run('Edit', { file_path: existingPythonFile, old_string: '    return 1', new_string: '    cancelled = 3\n    """\n    return 1' }),
  null, 'an edit that starts midway through a docstring has no docstring of its own',
);
assert.strictEqual(
  run('Edit', { file_path: existingPythonFile, old_string: 'Cancelled invoices are skipped.', new_string: 'Cancelled invoices are skipped.\n    Refunds are not.\n    Credit notes are.\n    """' }),
  null, 'an edit that ends a docstring by its closer is not a docstring opener',
);

const existingTsFile = path.join(scratchDirectory, 'ledger.ts');
const existingTsSource = `${jsdocOf(...monthTotalWithBlankLine)}\nexport function monthTotalCents(orgId: string) {\n  return 1;\n}`;
fs.writeFileSync(existingTsFile, existingTsSource);
assert.strictEqual(
  run('Edit', { file_path: existingTsFile, old_string: existingTsSource, new_string: existingTsSource.replace('return 1', 'return 2') }),
  null, 'an old jsdoc with a blank line is not new',
);

const pythonFunctionWith = (docstring: string) => `def month_total_cents(org_id):\n${docstring}\n    return 1`;
const fieldListDocstring = pythonDocstringOf('Cents, rounded down per invoice.', ':param org_id: the organisation to total.', ':returns: the total in cents.', ':raises OrgNotFoundError: the organisation is gone.');
assertAllowed('python docstring with reST fields', 'services.py', pythonFunctionWith(fieldListDocstring));
assertAllowed('python docstring with a NumPy section', 'services.py', pythonFunctionWith(pythonDocstringOf('Cents, rounded down per invoice.', 'Raises', '------', 'KeyError', '    The organisation is unknown.')));
assertAllowed('python docstring with a Notes section', 'services.py', pythonFunctionWith(pythonDocstringOf('Cents, rounded down per invoice.', 'Notes:', '    Cancelled invoices are skipped.', '    Refunds are not.')));
assertAllowed('python docstring with an Attributes section', 'services.py', `class Ledger:\n${pythonDocstringOf('A month of invoices.', 'Attributes:', '    org_id: the organisation.', '    month: the month.')}\n    pass`);

assertDenied('narration after a string closer', 'services.py', 'message = textwrap.dedent("""\n    Month closed.\n""")  # increment the counter', '(narration)');
assertDenied('shortcut excuse after a string closer', 'services.py', 'message = textwrap.dedent("""\n    Month closed.\n""")  # TODO fix this later', '(excuses a shortcut)');
assertDenied('one-line docstring that starts with a dot', 'services.py', 'def f():\n    """.Fetch user profile."""\n    fetch_user_profile()', '(restates the code below it)');

assertDenied('long docstring under a header with a bracket in a default', 'services.py', `def month_total_cents(\n    org_id,\n    opener="(",\n) -> int:\n${pythonDocstringOf(...threeProseLines)}\n    return 1`, '[docstrings]');
assertDenied('long docstring that only mentions a license', 'services.py', pythonFunctionWith(pythonDocstringOf('Returns the license key.', ...threeProseLines.slice(1))), '[docstrings]');
assertAllowed('license sentence in the block at the top of a file', 'a.ts', `${jsdocOf('Licensed under the MIT License.', 'See the file LICENSE.', 'Redistribution is allowed.')}\nexport {}`);

const oneLineDocstringFile = path.join(scratchDirectory, 'one-line.py');
fs.writeFileSync(oneLineDocstringFile, pythonFunctionWith('    """Cents, rounded down."""'));
assert.ok(
  run('Edit', { file_path: oneLineDocstringFile, old_string: '    """Cents, rounded down."""', new_string: pythonDocstringOf(...threeProseLines) })?.includes('[docstrings]'),
  'an edit that starts at the opening quotes is judged by the def line above it',
);
assert.strictEqual(run('Write', { file_path: 'a.ts', content: tsWall }, { CLEAN_CODE_GUARD: 'comments' }), null, 'comments-only mode skips walls');

assertDenied('comment past one line', 'a.ts', '// Totals are in cents\n// and rounded down\nrun();', '[comment length]\n  L1: 2 lines');
assertDenied('link to a docs file', 'a.ts', '// See docs/decisions.md\nrun();', '[doc links]\n  L1: // See docs/decisions.md');
assertDenied('docstring args section', 'a.py', 'def total(org_id):\n    """Cents, rounded down.\n\n    Args:\n        org_id: the organisation.\n    """\n    return 1', '[docstring sections]\n  L2: Args:');
assertDenied('jsdoc brace type', 'a.ts', '/**\n * Cents, rounded down.\n * @param {string} orgId\n */\nexport function total(orgId: string) {}', '[docstring sections]\n  L1: @param {string}');

const linkedRepoFolder = path.join(scratchDirectory, 'linked-repo');
fs.mkdirSync(path.join(linkedRepoFolder, '.git'), { recursive: true });
fs.writeFileSync(path.join(linkedRepoFolder, '.git', 'config'), '[remote "origin"]\n\turl = git@github.com:acme/shop.git\n');
assertDenied('issue in the repo of the file', path.join(linkedRepoFolder, 'a.ts'), '// https://github.com/acme/shop/issues/12\nrun();', '[doc links]');
assertAllowed('issue in another repo', path.join(linkedRepoFolder, 'a.ts'), '// Node drops the header, https://github.com/nodejs/node/issues/12\nrun();');

const growingCommentFile = path.join(scratchDirectory, 'growing-comment.ts');
fs.writeFileSync(growingCommentFile, '// Totals are in cents\nrun();\n');
assert.strictEqual(run('Edit', { file_path: growingCommentFile, old_string: 'run();', new_string: 'stop();' }), null, 'an old comment passes');
assert.ok(
  run('Edit', { file_path: growingCommentFile, old_string: '// Totals are in cents', new_string: '// Totals are in cents\n// and rounded down' })?.includes('[comment length]'),
  'a comment that grows past one line is denied',
);

const goDocFile = path.join(scratchDirectory, 'serve.go');
fs.writeFileSync(goDocFile, '// Serve listens.\nfunc Serve() {}\n');
assert.strictEqual(
  run('Edit', { file_path: goDocFile, old_string: '// Serve listens.', new_string: '// Serve listens on the address,\n// and blocks until it stops.' }),
  null,
  'an edit of a go doc comment reads the func line from the file',
);

const djangoFile = path.join(scratchDirectory, 'orders.py');
fs.writeFileSync(djangoFile, 'from django.db import models\n\nTOTAL = 1\n');
assert.ok(
  run('Edit', { file_path: djangoFile, old_string: 'TOTAL = 1', new_string: 'for order in orders:\n    order.save()' })?.includes('[queries]'),
  'a save in a loop is denied when the file on disk imports django',
);

const numberedTestFile = path.join(scratchDirectory, 'test_refunds.py');
fs.writeFileSync(numberedTestFile, 'def test_refund():\n    assert refund()\n');
assert.ok(
  run('Edit', { file_path: numberedTestFile, old_string: '    assert refund()', new_string: '    assert refund()\n\ndef test_refund_2():\n    assert refund()' })?.includes('[tests]'),
  'a test numbered as a copy of one on disk is denied',
);

const scanTarget = path.join(scratchDirectory, 'scan-target.ts');
fs.writeFileSync(scanTarget, 'const tmp = 1;\n');
const scanRun = spawnSync('node', [guard, '--scan', scanTarget], { encoding: 'utf8' });
assert.strictEqual(scanRun.status, 1, 'scan exits 1 on hits');
assert.ok(scanRun.stdout.includes('[names] L1 tmp'), `scan output: ${scanRun.stdout}`);
const openWorkScanTarget = path.join(scratchDirectory, 'open-work-scan-target.ts');
fs.writeFileSync(openWorkScanTarget, 'retry(); //TODO x\n// Workaround for a Safari bug, remove once we upgrade:\n// https://bugs.webkit.org/show_bug.cgi?id=1234\nretry();\n');
const openWorkScanRun = spawnSync('node', [guard, '--scan', openWorkScanTarget], { encoding: 'utf8' });
assert.ok(openWorkScanRun.stdout.includes('[comments] L1 (todo in code)'), `scan output: ${openWorkScanRun.stdout}`);
assert.ok(!openWorkScanRun.stdout.includes('(excuses a shortcut)'), `scan output: ${openWorkScanRun.stdout}`);

const wrappedWorkaroundFile = path.join(scratchDirectory, 'wrapped-workaround.ts');
fs.writeFileSync(wrappedWorkaroundFile, '// Workaround for a Safari bug:\n// https://bugs.webkit.org/show_bug.cgi?id=1234\nretry();\nretry();\n');
const workaroundEdit = { old_string: '// Workaround for a Safari bug:', new_string: '// Workaround for a Safari bug, remove once we upgrade:' };
const openWorkEdit = { old_string: 'retry();\nretry();', new_string: 'retry(); //TODO x\nretry();' };
assert.strictEqual(run('Edit', { file_path: wrappedWorkaroundFile, ...workaroundEdit }), null, 'an edit reads the link on the line after it');
assert.ok(run('Edit', { file_path: wrappedWorkaroundFile, ...openWorkEdit })?.includes('L3 (todo in code)'), 'an edit that adds a todo is denied');
const openWorkMultiEditReason = run('MultiEdit', { file_path: wrappedWorkaroundFile, edits: [workaroundEdit, openWorkEdit] });
assert.ok(openWorkMultiEditReason?.includes('L3 (todo in code)'), 'a multiedit that adds a todo is denied');
assert.ok(!openWorkMultiEditReason?.includes('(excuses a shortcut)'), 'a multiedit reads the link on the line after an edit');

const laterEditReason = run('MultiEdit', { file_path: wrappedWorkaroundFile, edits: [{ old_string: 'retry();\nretry();', new_string: 'retry();\nsend();' }, { old_string: 'send();', new_string: 'send(); //TODO x' }] });
assert.ok(laterEditReason?.includes('L4 (todo in code)'), `an edit is located in the text the edit before it left: ${laterEditReason}`);
const repeatedCallFile = path.join(scratchDirectory, 'repeated-call.ts');
fs.writeFileSync(repeatedCallFile, 'start();\nretry();\nretry();\n');
const replaceAllReason = run('MultiEdit', { file_path: repeatedCallFile, edits: [{ old_string: 'retry();', new_string: 'send();', replace_all: true }, { old_string: 'send();\nsend();', new_string: 'send();\nsend(); //TODO x' }] });
assert.ok(replaceAllReason?.includes('L3 (todo in code)'), `replace_all changes every match before the next edit is located: ${replaceAllReason}`);

const oversizedFile = path.join(scratchDirectory, 'oversized.ts');
fs.writeFileSync(oversizedFile, 'run();\n'.repeat(200_000));
const oversizedRun = spawnSync('node', [guard], {
  input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: oversizedFile, old_string: 'run();', new_string: 'run(); //TODO x' } }),
  encoding: 'utf8',
  env: { ...process.env, CLEAN_CODE_GUARD: '' },
});
assert.ok(JSON.parse(oversizedRun.stdout).systemMessage.includes('did not check this write'), 'a write to a file too large to check says so');

const specLinkReason = write('a.ts', '// fetch the user, see https://example.com/spec\nconst user = await fetchUser(id)');
assert.ok(specLinkReason?.includes('L1 (narration)'), `a link does not excuse a comment that narrates the code: ${specLinkReason}`);

assertDenied('narration above a bug report link', 'a.ts', '// fetch the user\n// https://github.com/nodejs/node/issues/12\nconst user = await fetchUser(id)', 'L1 (narration)');

const commentScanTarget = path.join(scratchDirectory, 'comment-scan-target.ts');
fs.writeFileSync(commentScanTarget, '// Totals are in cents\n// and rounded down\nrun();\n');
const commentScanRun = spawnSync('node', [guard, '--scan', commentScanTarget], { encoding: 'utf8' });
assert.ok(commentScanRun.stdout.includes('[comment length] L1: 2 lines'), `scan output: ${commentScanRun.stdout}`);

fs.rmSync(scratchDirectory, { recursive: true, force: true });

console.log('ok: v2 and v3 cases pass');
