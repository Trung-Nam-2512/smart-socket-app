import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import apiService from './services/api';
import webSocketService from './services/websocket';

const CONTROL_TOPIC = 'home/s3/cmd';
const STATUS_TOPIC = 'home/s3/status';
const STALE_MS = 12000;

function formatNumber(value, digits) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return number.toLocaleString('vi-VN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function ageLabel(updatedAt) {
  if (!updatedAt) return 'Chưa có số đo';
  const seconds = Math.max(0, Math.round((Date.now() - updatedAt) / 1000));
  if (seconds < 5) return 'Vừa cập nhật';
  if (seconds < 60) return `Cập nhật ${seconds} giây trước`;
  return `Cập nhật ${Math.floor(seconds / 60)} phút trước`;
}

function outletIsOn(relay) {
  return Number(relay) === 0;
}

function applyReading(reading, setReading) {
  setReading({
    on: outletIsOn(reading.relay),
    volt: reading.volt,
    curr: reading.curr,
    pwr: reading.pwr,
    updatedAt: Date.now(),
  });
}

function SocketScreen() {
  const [controlId, setControlId] = useState(null);
  const [reading, setReading] = useState({
    on: false,
    volt: null,
    curr: null,
    pwr: null,
    updatedAt: 0,
  });
  const [link, setLink] = useState('connecting');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [, setClock] = useState(0);
  const readingRef = useRef(reading);
  readingRef.current = reading;

  useEffect(() => {
    let cancelled = false;

    async function resolveControl() {
      try {
        const found = await apiService.getDeviceByTopic(CONTROL_TOPIC);
        if (cancelled) return;
        if (found.found) {
          setControlId(found.deviceId);
          return;
        }
        const created = await apiService.createDevice({
          name: 'Smart Socket',
          topic: CONTROL_TOPIC,
        });
        if (!cancelled) setControlId(created.id);
      } catch {
        if (!cancelled) setError('Không kết nối được máy chủ.');
      }
    }

    resolveControl();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let unsubscribe = () => {};
    let stopped = false;

    function takeStatus(message) {
      if (!message || message.topic !== STATUS_TOPIC) return;
      let payload = message.payload;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }
      if (!payload || payload.relay === undefined) return;
      applyReading(
        {
          relay: payload.relay,
          volt: payload.volt,
          curr: payload.curr,
          pwr: payload.pwr,
        },
        setReading,
      );
      setLink('live');
    }

    webSocketService
      .connect()
      .then(() => {
        if (stopped) return;
        unsubscribe = webSocketService.subscribe('/topic/sensor', takeStatus);
      })
      .catch(() => {
        if (!stopped) setLink('offline');
      });

    return () => {
      stopped = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setClock((value) => value + 1);
      if (!readingRef.current.updatedAt) return;
      if (Date.now() - readingRef.current.updatedAt > STALE_MS) {
        setLink('offline');
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!error) return undefined;
    const timer = setTimeout(() => setError(''), 4000);
    return () => clearTimeout(timer);
  }, [error]);

  async function togglePower() {
    if (!controlId || pending) return;
    const nextOn = !reading.on;
    setPending(true);
    setError('');
    setReading((current) => ({ ...current, on: nextOn }));
    try {
      const result = await apiService.controlDevice(controlId, nextOn ? '0' : '1');
      if (String(result).includes('not found')) {
        throw new Error('missing');
      }
    } catch {
      setReading((current) => ({ ...current, on: !nextOn }));
      setError('Lệnh chưa tới thiết bị. Chạm lại.');
    } finally {
      setPending(false);
    }
  }

  const liveClass = link === 'live' ? 'is-live' : link === 'offline' ? 'is-offline' : '';
  const liveText = link === 'live' ? 'Đang nhận tín hiệu' : link === 'offline' ? 'Mất tín hiệu' : 'Đang nối';

  return (
    <main className="stage">
      <section className={reading.on ? 'phone is-on' : 'phone'}>
        <header className="top">
          <div className={`live ${liveClass}`}>
            <i className="dot" />
            {liveText}
          </div>
        </header>

        {error ? <p className="banner">{error}</p> : null}

        <div className="hero">
          <p className="state">{pending ? 'Đang gửi' : reading.on ? 'Đang cấp điện' : 'Đang cắt điện'}</p>
          <button
            className="power"
            type="button"
            aria-pressed={reading.on}
            aria-label={reading.on ? 'Tắt nguồn' : 'Bật nguồn'}
            disabled={!controlId || pending}
            onClick={togglePower}
          >
            <span className="power-core">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3.2v7.2" />
                <path d="M7.1 6.4a7 7 0 1 0 9.8 0" />
              </svg>
            </span>
          </button>
          <p className="hint">{reading.on ? 'Chạm để ngắt' : 'Chạm để cấp điện'}</p>
        </div>

        <section className="metrics" aria-label="Số đo điện">
          <div className="metric">
            <b>{formatNumber(reading.volt, 0)}<small>V</small></b>
            <span>Điện áp</span>
          </div>
          <div className="metric">
            <b>{formatNumber(reading.curr, 3)}<small>A</small></b>
            <span>Dòng điện</span>
          </div>
          <div className="metric">
            <b>{formatNumber(reading.pwr, 0)}<small>W</small></b>
            <span>Công suất</span>
          </div>
        </section>
        <p className="foot">{ageLabel(reading.updatedAt)}</p>
      </section>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="*" element={<SocketScreen />} />
      </Routes>
    </BrowserRouter>
  );
}
