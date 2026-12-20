import test from 'node:test';
import assert from 'node:assert';
import { checksEffects, findEffectMisuse } from './react-effects.ts';
import { denialFor } from '../hooks/guard-denial.ts';

const hitLinesOf = (content: string) => findEffectMisuse(content).map(hit => hit.line);

const effectsOutsideHooks = [
  ['function component', 'function Profile() {\n  useEffect(() => {\n    document.title = name;\n  }, [name]);\n  return null;\n}'],
  ['arrow component', 'const Profile = ({ name }: Props) => {\n  useLayoutEffect(() => {\n    measure();\n  });\n  return null;\n};'],
  ['default export', 'export default function Profile() {\n  React.useEffect(() => {\n    track();\n  }, []);\n  return null;\n}'],
  ['memo arrow', 'const Profile = memo(({ name }) => {\n  useEffect(() => subscribe(name), [name]);\n  return null;\n});'],
  ['forwardRef arrow', 'const Field = forwardRef<HTMLInputElement, Props>((props, ref) => {\n  useEffect(() => focus(ref), []);\n  return null;\n});'],
  ['function expression', 'const Profile = function () {\n  useEffect(() => track(), []);\n  return null;\n};'],
];

for (const [shape, content] of effectsOutsideHooks) {
  test(`flags an effect outside a hook: ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(content), [2]);
  });
}

const requestsInEffects = [
  ['fetch', "fetch('/api/profile').then(setProfile);"],
  ['axios', "axios.get('/api/profile').then(setProfile);"],
  ['nuxt fetch', "$fetch('/api/profile').then(setProfile);"],
  ['ky', "ky.get('/api/profile').json().then(setProfile);"],
  ['xhr', 'const request = new XMLHttpRequest();'],
  ['request method on a client', "client.request({ url: '/api/profile' });"],
  ['octokit request', "octokit.request('GET /user');"],
  ['api client', "api.get('/profile').then(setProfile);"],
  ['http client', "httpClient.post('/visits', { id });"],
];

for (const [shape, request] of requestsInEffects) {
  test(`flags a request inside an effect, even in a hook: ${shape}`, () => {
    const content = `function useProfile(id) {\n  useEffect(() => {\n    ${request}\n  }, [id]);\n}`;
    assert.deepStrictEqual(hitLinesOf(content), [3]);
  });
}

const allowedEffects = [
  ['hook syncing a window event', 'function useWindowEvent(name, handler) {\n  useEffect(() => {\n    window.addEventListener(name, handler);\n    return () => window.removeEventListener(name, handler);\n  }, [name, handler]);\n}'],
  ['arrow hook', 'const useInterval = (callback, delayMs) => {\n  useEffect(() => {\n    const timer = setInterval(callback, delayMs);\n    return () => clearInterval(timer);\n  }, [callback, delayMs]);\n};'],
  ['no enclosing named function', 'useEffect(() => {\n  window.scrollTo(0, 0);\n}, []);'],
  ['refetch from the query library', 'function useLiveProfile(query) {\n  useEffect(() => {\n    const timer = setInterval(() => query.refetch(), 5000);\n    return () => clearInterval(timer);\n  }, [query]);\n}'],
  ['web lock request', "function useExclusiveSync(name) {\n  useEffect(() => {\n    navigator.locks.request(name, () => sync());\n  }, [name]);\n}"],
  ['screen wake lock', "function useWakeLock() {\n  useEffect(() => {\n    navigator.wakeLock.request('screen');\n  }, []);\n}"],
  ['effect event hook in a component', 'function Chat() {\n  const onConnected = useEffectEvent(() => notify());\n  return null;\n}'],
  ['effect named in jsx text', 'function Help() {\n  return <p>Never call useEffect(fetch) in a component</p>;\n}'],
  ['effect named in a string', "function Help() {\n  const tip = 'useEffect(() => fetch(url))';\n  return tip;\n}"],
  ['request in a click handler', "function SaveButton() {\n  const save = () => fetch('/api/save');\n  return save;\n}"],
];

for (const [shape, content] of allowedEffects) {
  test(`allows ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(content), []);
  });
}

test('skips an effect line that was already in the file', () => {
  const content = 'function Profile() {\n  useEffect(() => track(), []);\n  return null;\n}';
  const existingLines = new Set(['useEffect(() => track(), []);']);
  assert.deepStrictEqual(findEffectMisuse(content, { existingLines }), []);
});

test('allows an effect in a harness component of a test file', () => {
  const content = 'function Harness() {\n  useEffect(() => track(), []);\n  return null;\n}';
  assert.deepStrictEqual(findEffectMisuse(content, { isTest: true }), []);
});

test('flags a request in an effect of a test file', () => {
  const content = "function Harness() {\n  useEffect(() => {\n    fetch('/api/profile');\n  }, []);\n  return null;\n}";
  assert.deepStrictEqual(findEffectMisuse(content, { isTest: true }).map(hit => hit.line), [3]);
});

test('checks script files only', () => {
  assert.ok(checksEffects('src/Profile.tsx'));
  assert.ok(!checksEffects('app/views.py'));
});

test('the guard denies an effect in a component under [effects]', () => {
  const reason = denialFor('src/Profile.tsx', 'function Profile() {\n  useEffect(() => track(), []);\n  return null;\n}');
  assert.match(reason ?? '', /\[effects\][\s\S]*useMutation/);
});
