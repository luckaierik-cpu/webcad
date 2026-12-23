import type { ProgramProblem } from '../cam/checks';
import { sk } from '../i18n/sk';
import { useController } from './context';
import { useStore } from './useStore';

/** One problem as a sentence that says what to do. */
function problemText(p: ProgramProblem): string {
  if (!('index' in p)) return sk.cam.problems[p.code];
  const text = () => {
    switch (p.code) {
      case 'missing':
        return sk.cam.problemMissing(`${p.q} ${sk.cam.params[p.q]}`);
      case 'invalid':
        return sk.cam.problemInvalid(p.q, sk.cam.rules[p.problem]);
      case 'changed':
        return sk.cam.problemChanged(p.count);
      default:
        return sk.cam.operationProblems[p.code];
    }
  };
  return sk.cam.operationProblem(p.index, sk.cam.cycles[p.cycle], p.cycle, text());
}

/** Why the program was not saved; warnings can be confirmed once nothing blocks it. */
export function CamExport() {
  const c = useController();
  const check = useStore(c.store, (s) => s.programCheck);
  if (!check) return null;
  const list = (kind: 'errors' | 'warnings', title: string) =>
    check[kind].length > 0 && (
      <>
        <p className="cam-label">{title}</p>
        <ul className={`cam-problems ${kind}`} data-testid={`export-${kind}`}>
          {check[kind].map((p, i) => (
            <li key={i}>{problemText(p)}</li>
          ))}
        </ul>
      </>
    );
  return (
    <>
      {list('errors', sk.cam.exportBlocked)}
      {list('warnings', sk.cam.exportWarnings)}
      {!check.errors.length && (
        <button className="chip" onClick={() => void c.exportKlartext(true)} data-action="export-anyway">
          {sk.cam.exportAnyway}
        </button>
      )}
    </>
  );
}
