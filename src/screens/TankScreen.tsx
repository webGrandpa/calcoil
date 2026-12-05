import { useState } from 'react';
import { useApp, useJob } from '../app/context';
import { enterToNext, fx, stageName } from '../app/format';
import { fmt } from '../i18n';
import { goBack, navigate } from '../app/router';
import type { Route } from '../app/router';
import { bad, emptyReading, num } from '../app/store';
import type { ReadingDraft, StageId } from '../app/store';
import { withTankRh } from '../app/vessels';
import { tankCode, tempDepths } from '../core/ship';
import type { ShipNote, ShipNoteCode } from '../core/ship';
import { AppBar } from '../ui/AppBar';
import { Field } from '../ui/Field';
import { NextIcon, PlusIcon, PrevIcon } from '../ui/Icons';
import { Num } from '../ui/Num';
import { Readout } from '../ui/Readout';
import { Segmented } from '../ui/Segmented';
import { noteText } from '../ship/strings';
import type { SKey, ST } from '../ship/strings';
import { MissingScreen } from './JobScreen';
import { UnlockSheet } from './UnlockSheet';

const sideKey = (s: string): SKey => (s === 'P' ? 'sideP' : s === 'S' ? 'sideS' : 'sideC');

function tempLabels(k: number, st: ST): string[] {
  if (k === 1) return [st('tMiddle')];
  if (k === 2) return [st('tUpper'), st('tLower')];
  if (k === 3) return [st('tUpper'), st('tMiddle'), st('tLower')];
  return Array.from({ length: k }, (_, i) => st('tLevel', { n: i + 1 }));
}

const ULL: ShipNoteCode[] = ['ullOne', 'ullTwoDiffer', 'ullSpread', 'ullFour'];
const TEMP: ShipNoteCode[] = ['tempsSpread'];
const TABLES: ShipNoteCode[] = ['ullOverRh', 'tovExtrapolated', 'fwOverTov'];
const TODO: ShipNoteCode[] = ['noUllage', 'noTov', 'noTemp'];

/** A note inside a sentence: only its first letter drops to lower case, abbreviations keep theirs. */
const inline = (s: string) => s.charAt(0).toLocaleLowerCase() + s.slice(1).replace(/\.$/, '');

function Notes({ notes, codes, st }: { notes: ShipNote[]; codes: ShipNoteCode[]; st: ST }) {
  const list = notes.filter((n) => codes.includes(n.code));
  if (list.length === 0) return null;
  return (
    <ul className="notes">
      {list.map((n) => (
        <li key={n.code}>{noteText(st, n)}</li>
      ))}
    </ul>
  );
}

export function TankScreen({ route, id, stage, tank }: { route: Route; id: string; stage: StageId; tank: string }) {
  const { at, st, lang, vesselsOpen } = useApp();
  const [asking, setAsking] = useState(false);
  const ctx = useJob(id);
  // The table height is shown as a figure once the vessel has it; this opens it for typing.
  const [rhOpen, setRhOpen] = useState(false);
  const def = ctx?.view.defs.find((d) => d.id === tank);
  if (!ctx || !def) return <MissingScreen route={route} />;
  const { job, vessel, view, setJob, setVessel } = ctx;
  const inLayout = vessel.tanks.some((d) => d.id === tank);
  const draft = [...vessel.tanks, ...(vessel.removed ?? [])].find((d) => d.id === tank);
  const r: ReadingDraft = job.ship[stage].readings[tank] ?? emptyReading();
  const ev = view[stage].tanks[tank];
  const res = view[stage].results?.[job.standard].tanks.find((x) => x.id === tank) ?? null;
  const massKey = job.mass === 'vac' ? 'mtVac' : 'mtAir';

  const write = (next: ReadingDraft | null) =>
    setJob((j) => {
      const cur = j.ship[stage];
      const readings = { ...cur.readings };
      if (next) readings[tank] = next;
      else delete readings[tank];
      return { ...j, ship: { ...j.ship, [stage]: { ...cur, readings } } };
    });
  const set = (p: Partial<ReadingDraft>) => write({ ...r, ...p });

  const idx = view.defs.findIndex((d) => d.id === tank);
  const prev = idx > 0 ? view.defs[idx - 1] : null;
  const next = idx < view.defs.length - 1 ? view.defs[idx + 1] : null;
  const go = (tid: string) => navigate({ name: 'tank', id, stage, tank: tid }, { replace: true });

  const rh = num(draft?.rh);
  const rhTyping = rhOpen || !Number.isFinite(rh);
  const setRh = (v: string) => {
    // Stays a box while it is being typed, though the first digit already makes it a number.
    setRhOpen(true);
    setVessel((x) => withTankRh(x, tank, v));
  };
  // One box, the middle of the liquid, unless more levels were asked for: three levels are advice, not a rule.
  const nTemps = Math.max(r.temps.length, 1);
  const tempsTaken = r.temps.filter((x) => Number.isFinite(num(x))).length;
  const tLabels = tempLabels(nTemps, st);
  const setTemp = (i: number, v: string) => {
    const temps = Array.from({ length: nTemps }, (_, j) => r.temps[j] ?? '');
    temps[i] = v;
    set({ temps });
  };
  const setUll = (i: number, v: string) => set({ ull: r.ull.map((x, j) => (j === i ? v : x)) });
  const ull = ev?.ullage;
  const nUll = r.ull.filter((x) => Number.isFinite(num(x))).length;
  // The thermometer goes down the same hatch as the tape: depths are from the gauging point, by the ullage as read.
  const height = Number.isFinite(rh) ? rh : num(r.orh);
  const depths = tempDepths(height, ull?.value ?? null, nTemps);
  const middle = tempDepths(height, ull?.value ?? null, 1);
  const notes = ev?.notes ?? [];
  const todo = notes.filter((n) => TODO.includes(n.code));

  // The ship's trim and list, entered on the stage page, say which column of the correction table to read.
  const sd = job.ship[stage];
  const trim = view[stage].trim;
  const listDeg = num(sd.listDeg);
  const trimText =
    trim === null
      ? '—'
      : Math.abs(trim) < 0.0005
        ? st('evenKeel')
        : st(trim > 0 ? 'trimStern' : 'trimHead', { v: fx(lang, Math.abs(trim), 2) });
  const listText =
    !Number.isFinite(listDeg) || listDeg === 0
      ? st('listNil')
      : `${fmt(lang, listDeg, Math.min(2, (String(listDeg).split('.')[1] ?? '').length))}° ${st(sd.listSide === 'P' ? 'colP' : 'colS')}`;
  const shipKnown = trim !== null || Number.isFinite(listDeg);
  // The two lines of a 1 cm table the corrected ullage falls between, named so they are easy to find.
  const cu = ev?.corrUllage ?? null;
  const lineA = cu === null || cu < 0 ? null : Math.floor(cu * 100 + 1e-6) / 100;
  const gost = job.standard === 'gost85';
  const side = def.slop ? `${st('slop')}, ${st(sideKey(def.side)).toLowerCase()}` : st(sideKey(def.side));

  return (
    <>
      <AppBar
        title={tankCode(def)}
        sub={`${side}, ${stageName(at, job.op, stage)}`}
        onBack={() => goBack(route)}
        backLabel={at('back')}
        actions={<span className={`side-flag side-flag--${def.side}`} aria-hidden="true" />}
      />
      <main className="screen-body has-bottombar" onKeyDown={enterToNext}>
        <Segmented<'l' | 'e'>
          label={st('contentAria')}
          hideLabel
          value={r.empty ? 'e' : 'l'}
          onChange={(x) => set({ empty: x === 'e' })}
          options={[
            { value: 'l', label: st('hasLiquid') },
            { value: 'e', label: at('emptyTank') },
          ]}
        />

        {r.empty ? (
          <p className="msg">{at('emptyText')}</p>
        ) : (
          <>
            <section className="card card--deck" aria-labelledby="h-deck">
              <h2 id="h-deck" className="card-title">
                {at('onDeck')}
              </h2>
              <p className="field-hint">{st('deckHint')}</p>

              <h3 className="sub-title">{st('rhTitle')}</h3>
              <div className="two-col two-col--end">
                {rhTyping ? (
                  <Field label={st('rh')} value={draft?.rh ?? ''} onChange={setRh} unit={st('m')} invalid={bad(draft?.rh)} placeholder="0.000" />
                ) : (
                  <div className="kv">
                    <span className="kv-k">{st('rh')}</span>
                    <span className="kv-v">
                      {fx(lang, rh, 3)} {st('m')}
                      {/* A height already saved for the vessel is changed like the rest of her card: behind the password, when one is set. */}
                      <button type="button" className="link kv-edit" onClick={() => (vesselsOpen ? setRhOpen(true) : setAsking(true))}>
                        {at('rhChange')}
                      </button>
                    </span>
                  </div>
                )}
                <Field label={st('orh')} value={r.orh} onChange={(orh) => set({ orh })} unit={st('m')} invalid={bad(r.orh)} placeholder="0.000" />
              </div>
              {Number.isFinite(rh) && r.orh.trim() === '' && (
                <button type="button" className="chip-btn" onClick={() => set({ orh: draft?.rh ?? '' })}>
                  {at('orhSame')}
                </button>
              )}
              <p className="field-hint">{st('rhHint')}</p>
              <Notes notes={notes} codes={['orhDiff']} st={st} />

              <h3 className="sub-title">{st('ullTitle')}</h3>
              <div className="ull-grid">
                {r.ull.map((u, i) => (
                  <Field key={i} label={st('ullN', { n: i + 1 })} value={u} onChange={(v) => setUll(i, v)} invalid={bad(u)} placeholder="0.000" />
                ))}
                {r.ull.length < 5 && (
                  <button type="button" className="btn-add btn-add--tile" onClick={() => set({ ull: [...r.ull, ''] })}>
                    <PlusIcon />
                    <span>{st('addReading')}</span>
                  </button>
                )}
              </div>
              <p className="field-hint">{st('ullHint')}</p>
              {ull && ull.value !== null && (
                <p className={`reading-line ${ull.rule === 'ok' ? 'is-ok' : ''}`}>
                  <span>{st('ullResult')}</span>
                  <strong>
                    {fx(lang, ull.value, 3)} {st('m')}
                  </strong>
                  <small>{st('ullReadings', { n: nUll, mm: fx(lang, ull.spreadMm, 0) })}</small>
                </p>
              )}
              <Notes notes={notes} codes={ULL} st={st} />

              <h3 className="sub-title">{st('tempTitle')}</h3>
              <div className="temp-grid">
                {tLabels.map((lab, i) => (
                  <Field
                    key={i}
                    signed
                    label={lab}
                    value={r.temps[i] ?? ''}
                    onChange={(v) => setTemp(i, v)}
                    invalid={bad(r.temps[i])}
                    hint={depths ? st('tempAt', { d: fx(lang, depths[i], 2) }) : undefined}
                  />
                ))}
                {nTemps < 5 && (
                  <button
                    type="button"
                    className="btn-add btn-add--tile"
                    // From one box to three, the figure already typed stays where it was taken: the middle.
                    onClick={() => set({ temps: nTemps === 1 ? ['', r.temps[0] ?? '', ''] : [...Array.from({ length: nTemps }, (_, j) => r.temps[j] ?? ''), ''] })}
                  >
                    <PlusIcon />
                    <span>{st(nTemps === 1 ? 'addLevels3' : 'addLevel')}</span>
                  </button>
                )}
              </div>
              <p className="field-hint">
                {middle && ull && ull.value !== null
                  ? st('tempDepth', { rh: fx(lang, height, 3), u: fx(lang, ull.value, 3), d: fx(lang, middle[0], 2) })
                  : st('tempDepth0')}
              </p>
              {ev?.tempsAdvised === 3 && tempsTaken < 3 && <p className="field-hint">{st('tempAdvice', { d: fx(lang, ev.innage, 2) })}</p>}
              {ev?.temp !== null && ev?.temp !== undefined && r.temps.filter((x) => x.trim() !== '').length > 1 && (
                <p className="reading-line">
                  <span>{st('tempAvg')}</span>
                  <strong>{fx(lang, ev.temp, 2)} °C</strong>
                </p>
              )}
              <Notes notes={notes} codes={TEMP} st={st} />

              <Field
                label={st('waterInnage')}
                value={r.water}
                onChange={(water) => set({ water })}
                unit={st('m')}
                invalid={bad(r.water)}
                hint={st('waterHint')}
              />
              <Notes notes={notes} codes={['waterOverLiquid']} st={st} />
            </section>

            <section className="card card--tables" aria-labelledby="h-tables">
              <h2 id="h-tables" className="card-title">
                {at('fromTables')}
              </h2>
              <p className="field-hint">{st('tablesHint')}</p>

              <h3 className="sub-title">{st('corrTitle')}</h3>
              {shipKnown ? (
                <dl className="ship-now">
                  <dt>{st('shipNow')}</dt>
                  <dd>
                    {st('trim')}: <strong>{trimText}</strong>
                  </dd>
                  <dd>
                    {st('shipList')}: <strong>{listText}</strong>
                  </dd>
                </dl>
              ) : (
                <p className="field-hint">{st('shipNow0')}</p>
              )}
              <div className="two-col two-col--end">
                <Field signed label={st('trimCorr')} value={r.trim} onChange={(trim) => set({ trim })} unit={st('mm')} invalid={bad(r.trim)} placeholder="0" />
                <Field signed label={st('listCorr')} value={r.list} onChange={(list) => set({ list })} unit={st('mm')} invalid={bad(r.list)} placeholder="0" />
              </div>
              <p className="field-hint">{st('corrHint')}</p>
              <dl className="kv-list">
                <div>
                  <dt>{st('corrUll')}</dt>
                  <dd>
                    {fx(lang, ev?.corrUllage, 3)} {st('m')}
                  </dd>
                </div>
                <div>
                  <dt>{st('innage')}</dt>
                  <dd>
                    {fx(lang, ev?.innage, 3)} {st('m')}
                  </dd>
                </div>
              </dl>
              {!Number.isFinite(rh) && <p className="field-hint">{st('innageNoRh')}</p>}

              <h3 className="sub-title">{st('tovTitle')}</h3>
              <Segmented<'table' | 'direct'>
                label={st('tovAria')}
                hideLabel
                size="sm"
                value={r.tovMode}
                onChange={(tovMode) => set({ tovMode })}
                options={[
                  { value: 'table', label: st('tovTable') },
                  { value: 'direct', label: st('tovDirect') },
                ]}
              />
              {r.tovMode === 'direct' ? (
                <Field label={st('tovField')} value={r.tov} onChange={(tov) => set({ tov })} invalid={bad(r.tov)} hint={st('tovDirectHint')} />
              ) : (
                <>
                  <p className="field-hint">
                    {lineA === null
                      ? st('tabHint')
                      : st('tabHintAt', { u: fx(lang, cu, 3), a: fx(lang, lineA, 2), b: fx(lang, lineA + 0.01, 2) })}
                  </p>
                  <div className="tab-lines">
                    <Field label={st('tabU1')} value={r.u1} onChange={(u1) => set({ u1 })} invalid={bad(r.u1)} />
                    <Field label={st('tabV1')} value={r.v1} onChange={(v1) => set({ v1 })} invalid={bad(r.v1)} />
                    <Field label={st('tabU2')} value={r.u2} onChange={(u2) => set({ u2 })} invalid={bad(r.u2)} />
                    <Field label={st('tabV2')} value={r.v2} onChange={(v2) => set({ v2 })} invalid={bad(r.v2)} />
                  </div>
                  {ev?.tov !== null && ev?.tov !== undefined && (
                    <p className="reading-line is-ok">
                      <span>{st('tovResult')}</span>
                      <strong>
                        {fx(lang, ev.tov, 3)} {st('m3')}
                      </strong>
                      <small>{st('tovFrom')}</small>
                    </p>
                  )}
                </>
              )}
              <Field label={st('fwVol')} value={r.fw} onChange={(fw) => set({ fw })} invalid={bad(r.fw)} hint={st('fwHint')} />
              <Notes notes={notes} codes={TABLES} st={st} />
            </section>
          </>
        )}

        <section className="card card--result" aria-labelledby="h-tres">
          <h2 id="h-tres" className="card-title">
            {at('tankResult')}
          </h2>
          <dl className="kv-list kv-list--result">
            <div>
              <dt>{st('resTov')}</dt>
              <dd>
                <Num value={ev?.tov ?? null} digits={3} unit={st('m3')} />
              </dd>
            </div>
            <div>
              <dt>{st('resGov')}</dt>
              <dd>
                <Num value={ev?.gov ?? null} digits={3} unit={st('m3')} />
              </dd>
            </div>
            {/* ГОСТ 3900-85 has no VCF: the weight comes from the density at the tank temperature, the volume is given at 20 °C. */}
            <div>
              <dt>{st(gost ? 'resRhoT' : 'resVcf')}</dt>
              <dd>
                {gost ? (
                  <Num value={res?.rhoT === null || res?.rhoT === undefined ? null : res.rhoT / 1000} digits={4} />
                ) : (
                  <Num value={res?.vcfUsed ?? null} digits={5} />
                )}
              </dd>
            </div>
            <div>
              <dt>{st(gost ? 'resV20' : 'resGsv')}</dt>
              <dd>
                <Num value={res?.gsv ?? null} digits={3} unit={st('m3')} />
              </dd>
            </div>
            <div className="is-main">
              <dt>{st(job.mass === 'vac' ? 'resMtVac' : 'resMtAir')}</dt>
              <dd>
                <Num value={res ? res[massKey] : null} digits={3} />
              </dd>
            </div>
          </dl>
          {todo.length > 0 && !r.empty && (
            <p className="todo-line">
              {at('stillToEnter')} {todo.map((n) => inline(noteText(st, n))).join('; ')}
            </p>
          )}
          {!view.cargo.dens && (
            <p className="todo-line">
              {at('noDensityShort')}{' '}
              <button type="button" className="link" onClick={() => navigate({ name: 'cargo', id })}>
                {at('densityGo')}
              </button>
            </p>
          )}
          {(ev?.touched || r.empty) && (
            <button
              type="button"
              className="btn-ghost btn-ghost--inline is-danger"
              onClick={() => {
                write(null);
                // A tank no longer in the vessel's layout is only listed while this job has gaugings for it.
                if (!inLayout) goBack(route);
              }}
            >
              {st('clear')}
            </button>
          )}
        </section>
      </main>

      <UnlockSheet open={asking} onClose={() => setAsking(false)} onOpened={() => setRhOpen(true)} />

      <nav className="bottombar bottombar--nav" aria-label={at('tankNav')}>
        <button type="button" className="bb-step" disabled={!prev} onClick={() => prev && go(prev.id)}>
          <PrevIcon />
          <span>{prev ? tankCode(prev) : ''}</span>
        </button>
        <div className="bb-live" role="status" aria-live="polite">
          <span className="bb-live-k">{at(job.mass === 'vac' ? 'mtVacShort' : 'mtAirShort')}</span>
          <Readout value={res ? res[massKey] : null} digits={3} />
        </div>
        {next ? (
          <button type="button" className="bb-step bb-step--next" onClick={() => go(next.id)}>
            <span>{tankCode(next)}</span>
            <NextIcon />
          </button>
        ) : (
          <button type="button" className="bb-step bb-step--next bb-step--done" onClick={() => goBack(route)}>
            <span>{st('done')}</span>
          </button>
        )}
      </nav>
    </>
  );
}
