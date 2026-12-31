/**
 * The datalog viewer with a log of its own: the last pull's, or the engine stand's. It also
 * opens a log file from a real car in its place, and keeps a log to compare the next with.
 */

import React from 'react';

import { guessColumns, IMPORT_CHANNELS, importedDatalog, layoutById, parseLogCsv } from '../../../sim/index.js';
import { Button } from '../../primitives/Button.jsx';
import { useTune } from '../../state/StoreProvider.jsx';
import { ImportedHistogram } from '../loghist/ImportedHistogram.jsx';

import styles from './Datalog.module.css';
import { DatalogViewer } from './DatalogViewer.jsx';
import { keepReference, useReference } from './referenceLog.js';

/** The largest file read, bytes: past this a phone's browser may run out of memory. */
const MAX_BYTES = 40e6;

/**
 * @param {object} props
 * @param {import('../../../sim/datalog.js').Datalog} props.log
 * @param {boolean} [props.follow]
 * @param {number|null} [props.cursor]
 * @param {(x: number) => void} [props.onCursor]
 * @param {React.ReactNode} [props.tools]
 * @param {string} [props.empty] what to say before anything is logged
 * @returns {React.ReactElement}
 */
export function DatalogPanel({ log, follow = false, cursor, onCursor, tools, empty }) {
  const [file, setFile] = React.useState(/** @type {{name: string, table: import('../../../sim/logCsv.js').CsvTable, map: Record<number, string>}|null} */ (null));
  const [error, setError] = React.useState('');
  const [mapping, setMapping] = React.useState(false);
  const pick = React.useRef(/** @type {HTMLInputElement|null} */ (null));
  const [tune] = useTune();

  const opened = React.useMemo(() => (file ? importedDatalog(file.table, file.map, file.name) : null), [file]);
  const imported = opened && 'log' in opened ? opened.log : null;
  const shown = imported ?? log;
  const reference = useReference(shown.x);

  const open = async (/** @type {File|undefined} */ f) => {
    if (!f) return;
    setError('');
    if (f.size > MAX_BYTES) { setError('That file is over 40 MB. Export a shorter part of the log.'); return; }
    let text = '';
    try { text = await f.text(); } catch { setError('That file could not be opened.'); return; }
    const read = parseLogCsv(text);
    if ('error' in read) { setError(read.error); return; }
    const map = guessColumns(read.table);
    setFile({ name: f.name, table: read.table, map });
    // Straight to the traces when the axis was found; the columns are one button away.
    setMapping(!Object.values(map).some((id) => id === 't' || id === 'rpm'));
  };

  const buttons = (
    <>
      {!file && tools}
      {shown.rows.length > 1 && (reference
        ? <Button size="sm" variant="ghost" onClick={() => keepReference(null)}>Stop comparing</Button>
        : <Button size="sm" variant="ghost" onClick={() => keepReference({ ...shown, name: `the kept log (${shown.name})` })}>Keep to compare</Button>)}
      <Button size="sm" variant="ghost" onClick={() => pick.current?.click()}>Open a log file</Button>
      {file && <Button size="sm" variant="ghost" aria-pressed={mapping} onClick={() => setMapping((m) => !m)}>Columns</Button>}
      {file && <Button size="sm" variant="ghost" onClick={() => { setFile(null); setError(''); }}>Close file</Button>}
      <input ref={pick} type="file" accept=".csv,.txt,.log,text/csv,text/plain" hidden aria-label="Log file" onChange={(e) => { open(e.target.files?.[0]); e.target.value = ''; }} />
    </>
  );

  return (
    <>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {file && (
        <p className={styles.note}>
          {file.name}: {file.table.rows.length.toLocaleString('en-US')} rows{file.table.thinned > 1 ? `, one in ${file.table.thinned} kept, so a spike one row long may be missing` : ''}. This log is not from the engine on the bench.
        </p>
      )}
      {file && opened && 'error' in opened && <p className={styles.error} role="alert">{opened.error}</p>}
      {file && mapping && (
        <div className={styles.mapping}>
          <h4>Which column is which</h4>
          <p className={styles.note}>Guessed from the names. Correct any that are wrong; the rest are shown under their own names.</p>
          <div className={styles.columns}>
            {file.table.header.map((name, c) => {
              const taken = opened && 'notes' in opened ? opened.notes.find((n) => n.column === name) : null;
              return (
                <label key={c} className={styles.column}>
                  <span title={name}>{name}<small>{taken?.as ? `read as ${taken.as}` : file.table.units[c] || 'no unit given'}</small></span>
                  <select aria-label={`${name} is`} value={file.map[c] ?? ''} onChange={(e) => {
                    const id = e.target.value;
                    // One column to a channel: giving it to another takes it from the first.
                    const map = Object.fromEntries(Object.entries(file.map).filter(([k, v]) => Number(k) !== c && v !== id));
                    setFile({ ...file, map: id ? { ...map, [c]: id } : map });
                  }}>
                    <option value="">Its own name</option>
                    {IMPORT_CHANNELS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                  </select>
                </label>
              );
            })}
          </div>
        </div>
      )}
      <DatalogViewer key={file ? 'file' : 'own'} log={shown} reference={reference} follow={follow && !file}
        cursor={file ? undefined : cursor} onCursor={file ? undefined : onCursor} tools={buttons} empty={empty} />
      {imported && <ImportedHistogram log={imported} axes={layoutById(tune.layout).ve} />}
    </>
  );
}
