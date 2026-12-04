import { LoopMascot } from './LoopMascot';

export function Loader() {
  return (
    <main className="loader s2-loading" role="status" aria-label="LOOP загружается">
      <div>
        <LoopMascot className="s2-arrival" mood="wait" />
        <strong>LOOP</strong>
        <i aria-hidden="true" />
      </div>
    </main>
  );
}
