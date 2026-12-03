import { Html5Qrcode } from 'html5-qrcode';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { formatTime } from '../format.js';

const RESULT_MS = 2500; // overlays close themselves after this long
const EVENT_KEY = 'scannerEventId';

const INVALID_REASONS = {
  bad_signature: 'This QR code wasn’t issued by us. It may be forged or damaged.',
  bad_code: 'That doesn’t look like a ticket code. Codes look like K7QP-3MXA.',
  unknown_ticket: 'No ticket has this code.',
  wrong_event: 'This ticket is for a different session',
};

export default function Scanner() {
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState(() => Number(sessionStorage.getItem(EVENT_KEY)) || null);
  const [stats, setStats] = useState(null);
  const [camera, setCamera] = useState('starting'); // starting | running | error
  const [torch, setTorch] = useState({ supported: false, on: false });
  const [manualOpen, setManualOpen] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [result, setResult] = useState(null);

  const scannerRef = useRef(null);
  const busyRef = useRef(false); // ignore scans while a result is on screen
  const eventIdRef = useRef(eventId);
  eventIdRef.current = eventId;

  // Load events and pick the next upcoming one by default.
  useEffect(() => {
    api('/admin/events', { admin: true }).then((list) => {
      setEvents(list);
      const upcoming = [...list]
        .filter((e) => new Date(e.startsAt) > Date.now() - 24 * 3600 * 1000)
        .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
      setEventId((current) => (list.some((e) => e.id === current) ? current : (upcoming[0] || list[0])?.id ?? null));
    });
  }, []);

  useEffect(() => {
    if (!eventId) return;
    sessionStorage.setItem(EVENT_KEY, String(eventId));
    const event = events.find((e) => e.id === eventId);
    if (event) setStats({ checkedIn: event.checkedIn, capacity: event.capacity });
  }, [eventId, events]);

  const check = useCallback(async (body) => {
    busyRef.current = true;
    try {
      const res = await api('/checkin', { method: 'POST', admin: true, body: { ...body, eventId: eventIdRef.current } });
      setResult(res);
      if (res.stats && res.event?.id === eventIdRef.current) setStats(res.stats);
      navigator.vibrate?.(res.result === 'valid' ? 80 : [60, 60, 60]);
    } catch {
      setResult({ result: 'invalid', reason: 'network' });
    }
  }, []);

  // Start the camera once.
  useEffect(() => {
    const scanner = new Html5Qrcode('qr-reader', { verbose: false });
    scannerRef.current = scanner;
    let cancelled = false;

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, aspectRatio: window.innerHeight / window.innerWidth },
        (text) => {
          if (!busyRef.current) check({ payload: text });
        },
        () => {}, // "no QR in this frame" fires constantly; ignore it
      )
      .then(() => {
        if (cancelled) return scanner.stop();
        setCamera('running');
        try {
          const caps = scanner.getRunningTrackCapabilities();
          setTorch((t) => ({ ...t, supported: Boolean(caps.torch) }));
        } catch {
          /* torch not supported */
        }
      })
      .catch(() => !cancelled && setCamera('error'));

    return () => {
      cancelled = true;
      if (scanner.isScanning) scanner.stop().catch(() => {});
    };
  }, [check]);

  // Auto-dismiss the result overlay.
  useEffect(() => {
    if (!result) return undefined;
    const t = setTimeout(dismiss, RESULT_MS);
    return () => clearTimeout(t);
  }, [result]);

  function dismiss() {
    setResult(null);
    // Short pause so the same QR still in front of the camera isn't re-read instantly.
    setTimeout(() => (busyRef.current = false), 600);
  }

  async function toggleTorch() {
    const on = !torch.on;
    try {
      await scannerRef.current.applyVideoConstraints({ advanced: [{ torch: on }] });
      setTorch({ ...torch, on });
    } catch {
      setTorch({ supported: false, on: false });
    }
  }

  function submitManual(e) {
    e.preventDefault();
    setManualOpen(false);
    check({ code: manualCode });
    setManualCode('');
  }

  const pct = stats ? Math.round((stats.checkedIn / stats.capacity) * 100) : 0;

  return (
    <div className="scanner">
      <div id="qr-reader" className="scanner-video" />
      <div className="scanner-dim" aria-hidden="true" />

      <header className="scanner-top">
        <div className="scanner-toolbar">
          <Link to="/admin" className="scanner-btn" aria-label="Exit scanner">
            <Icon name="close" size={22} strokeWidth={2.2} />
          </Link>
          <label className="scanner-select">
            <span className="sr-only">Event</span>
            <select value={eventId ?? ''} onChange={(e) => setEventId(Number(e.target.value))}>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </select>
            <Icon name="chevronDown" size={16} strokeWidth={2.2} />
          </label>
        </div>
        {stats && (
          <div className="scanner-count">
            <div className="scanner-count-row">
              <span>
                <strong>{stats.checkedIn}</strong> / {stats.capacity} checked in
              </span>
              <span className="small">{pct}%</span>
            </div>
            <div className="scanner-progress"><div style={{ width: `${pct}%` }} /></div>
          </div>
        )}
      </header>

      <div className="scan-frame" aria-hidden="true">
        <span /><span /><span /><span />
        <i className="scan-line" />
      </div>
      <p className="scanner-hint">
        {camera === 'error'
          ? 'Camera unavailable. Allow camera access (HTTPS is required on phones) or enter the code below.'
          : 'Point at the QR code on the ticket'}
      </p>

      <div className="scanner-bottom">
        <button
          type="button"
          className="scanner-round"
          onClick={toggleTorch}
          disabled={!torch.supported}
          aria-pressed={torch.on}
          aria-label={torch.on ? 'Turn flashlight off' : 'Turn flashlight on'}
        >
          <Icon name="flashlight" size={26} />
        </button>
        <button type="button" className="btn btn-light btn-lg grow" onClick={() => setManualOpen(true)}>
          <Icon name="keyboard" /> Enter code manually
        </button>
      </div>

      {manualOpen && (
        <div className="sheet-backdrop" onClick={() => setManualOpen(false)}>
          <form className="sheet" role="dialog" aria-label="Enter ticket code" onSubmit={submitManual} onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-head">
              <h2>Enter ticket code</h2>
              <button type="button" className="link-btn light" onClick={() => setManualOpen(false)}>
                Cancel
              </button>
            </div>
            <label htmlFor="code" className="small sheet-label">
              Printed under the QR code, e.g. K7QP-3MXA
            </label>
            <input
              id="code"
              className="code-input"
              autoCapitalize="characters"
              autoComplete="off"
              autoFocus
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
            />
            <button type="submit" className="btn btn-primary btn-lg" disabled={!manualCode.trim()}>
              Check in
            </button>
          </form>
        </div>
      )}

      {result && <ResultOverlay result={result} onDismiss={dismiss} />}
    </div>
  );
}

function ResultOverlay({ result, onDismiss }) {
  const variants = {
    valid: { cls: 'result-valid', icon: 'check', title: 'Checked in' },
    already_checked_in: { cls: 'result-already', icon: 'clock', title: 'Already checked in' },
    invalid: { cls: 'result-invalid', icon: 'close', title: 'Invalid ticket' },
  };
  const v = variants[result.result] || variants.invalid;
  let detail = null;
  if (result.result === 'invalid') {
    detail =
      result.reason === 'network'
        ? 'Couldn’t reach the server. Check the connection and scan again.'
        : result.reason === 'wrong_event'
          ? `${INVALID_REASONS.wrong_event}: ${result.event?.title}.`
          : INVALID_REASONS[result.reason];
  }

  return (
    <button type="button" className={`result ${v.cls}`} onClick={onDismiss} role="alert">
      <span className="result-icon"><Icon name={v.icon} size={64} strokeWidth={2.8} /></span>
      <span className="result-title">{v.title}</span>
      {result.result === 'already_checked_in' && <span className="result-sub">at {formatTime(result.checkedInAt)}</span>}
      {result.attendee && <span className="result-name">{result.attendee.name}</span>}
      {result.event && result.result !== 'invalid' && (
        <span className="result-meta">
          {result.event.title} · {result.attendee.ticketCode}
        </span>
      )}
      {detail && <span className="result-meta">{detail}</span>}
      {result.result === 'already_checked_in' && (
        <span className="result-meta">Check their ID before letting them in again.</span>
      )}
      <span className="result-foot">
        Tap anywhere to scan next
        <span className="result-timer"><i style={{ animationDuration: `${RESULT_MS}ms` }} /></span>
      </span>
    </button>
  );
}
