import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Typography, Select, Button, Space, Tag } from '../custom-ui';
import { CodeOutlined, ReloadOutlined, ClearOutlined } from '@ant-design/icons';
import { serversApi } from '../api/endpoints';
import { useLanguage } from '../context/LanguageContext';

const { Text } = Typography;

interface TerminalLine {
  text: string;
  color: string;
}

type ConnStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

const stripAnsi = (str: string) => str.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');

const buildWsUrl = (serverId: string) => {
  const apiUrl = (import.meta as any).env?.VITE_API_URL as string | undefined;
  const encoded = encodeURIComponent(serverId);
  if (apiUrl && /^https?:\/\//.test(apiUrl)) {
    const wsBase = apiUrl.replace(/^http/, 'ws').replace(/\/$/, '');
    return `${wsBase}/ws/terminal/${encoded}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/v1/ws/terminal/${encoded}`;
};

const Terminal: React.FC = () => {
  const { t } = useLanguage();
  const [servers, setServers] = useState<Array<{ id: string; name: string; ip: string }>>([]);
  const [selectedServer, setSelectedServer] = useState<string>('');
  const [inputVal, setInputVal] = useState('');
  const [history, setHistory] = useState<TerminalLine[]>([]);
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [cmdIndex, setCmdIndex] = useState<number>(-1);
  const [status, setStatus] = useState<ConnStatus>('disconnected');
  const [reconnectTick, setReconnectTick] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const fetchServers = async () => {
      try {
        const res = await serversApi.getAll();
        const list = Array.isArray(res.data) ? res.data : [];
        setServers(list);
        if (list.length > 0) {
          setSelectedServer(prev => prev || list[0].name);
        }
      } catch (err) {
        console.error(err);
      }
    };
    fetchServers();
  }, []);

  const appendOutput = useCallback((raw: string) => {
    const hasClear = raw.includes('\x1b[2J');
    const clean = stripAnsi(raw.replace(/\x1b\[2J\x1b\[H/g, '')).replace(/\r\n/g, '\n').replace(/\r/g, '');
    const parts = clean.split('\n');
    const lines: TerminalLine[] = [];
    for (let i = 0; i < parts.length; i++) {
      const text = parts[i];
      if (i === 0 && text === '' && parts.length > 1) continue;
      let color = '#d4d4d4';
      if (text.startsWith('===')) color = '#4CAF50';
      else if (text.includes('root@') && text.endsWith('$ ')) color = '#009688';
      else if (text.startsWith('bash:') || text.startsWith('sh:') || text.includes('No such file') || text.includes('not found')) color = '#F44336';
      lines.push({ text, color });
    }
    setHistory(prev => (hasClear ? lines : [...prev, ...lines]));
  }, []);

  useEffect(() => {
    if (!selectedServer) return;
    if (wsRef.current) {
      wsRef.current.close(1000);
      wsRef.current = null;
    }

    setStatus('connecting');
    setHistory([{ text: `Connecting to ${selectedServer} via WebSocket...`, color: '#FF9800' }]);

    const ws = new WebSocket(buildWsUrl(selectedServer));
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      setStatus('connected');
    };

    ws.onmessage = (ev) => {
      if (wsRef.current !== ws) return;
      appendOutput(String(ev.data || ''));
    };

    ws.onerror = () => {
      if (wsRef.current !== ws) return;
      setStatus('error');
      setHistory(prev => [...prev, { text: 'WebSocket connection error.', color: '#F44336' }]);
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      setStatus(prev => (prev === 'error' ? 'error' : 'disconnected'));
    };

    return () => {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000);
      }
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
    };
  }, [selectedServer, reconnectTick, appendOutput]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history]);

  const handleCommand = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      const nextIdx = cmdIndex < 0 ? cmdHistory.length - 1 : Math.max(0, cmdIndex - 1);
      setCmdIndex(nextIdx);
      setInputVal(cmdHistory[nextIdx]);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cmdIndex < 0) return;
      if (cmdIndex >= cmdHistory.length - 1) {
        setCmdIndex(-1);
        setInputVal('');
      } else {
        const nextIdx = cmdIndex + 1;
        setCmdIndex(nextIdx);
        setInputVal(cmdHistory[nextIdx]);
      }
      return;
    }
    if (e.key === 'Enter') {
      const command = inputVal.trim();
      setInputVal('');
      setCmdIndex(-1);

      if (!command) return;
      setCmdHistory(prev => [...prev, command]);

      // Echo typed command onto current prompt line
      setHistory(prev => {
        const next = [...prev];
        if (next.length > 0 && next[next.length - 1].text.endsWith('$ ')) {
          next[next.length - 1] = {
            ...next[next.length - 1],
            text: next[next.length - 1].text + command,
          };
        } else {
          next.push({ text: `$ ${command}`, color: '#009688' });
        }
        return next;
      });

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(command);
      } else {
        setHistory(prev => [...prev, { text: 'Not connected. Click Reconnect to establish a WebSocket session.', color: '#F44336' }]);
      }
    }
  };

  const serverOptions = servers.map(s => ({ label: s.name, value: s.name }));
  const statusTagColor = status === 'connected' ? 'green' : status === 'connecting' ? 'orange' : 'red';
  const statusLabel = status === 'connected' ? 'Connected' : status === 'connecting' ? 'Connecting...' : status === 'error' ? 'Error' : 'Disconnected';

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Space>
          <Select
            value={selectedServer || undefined}
            onChange={setSelectedServer}
            options={serverOptions}
            style={{ width: 200 }}
            placeholder={t('terminal.selectPlaceholder')}
            notFoundContent={t('terminal.notFoundContent')}
          />
          <Tag color={statusTagColor}>{statusLabel}</Tag>
        </Space>
        <Space>
          <Button size="small" icon={<ClearOutlined />} onClick={() => setHistory([])}>
            Clear
          </Button>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => setReconnectTick(n => n + 1)} disabled={!selectedServer}>
            Reconnect
          </Button>
        </Space>
      </div>

      <div
        style={{ borderRadius: 8, overflow: 'hidden', border: '1px solid #E0E0E0' }}
        onClick={() => inputRef.current?.focus()}
      >
        <div style={{ background: '#1A1A1A', padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#F44336', display: 'inline-block' }} />
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#FF9800', display: 'inline-block' }} />
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#4CAF50', display: 'inline-block' }} />
          <Text style={{ color: '#888', marginLeft: 8, fontSize: 12 }}>
            {selectedServer ? `${selectedServer} – bash (ws)` : t('terminal.noActiveConnection')}
          </Text>
        </div>

        <div
          className="terminal-output"
          style={{
            background: '#111',
            padding: 20,
            minHeight: 440,
            maxHeight: 500,
            fontFamily: '"Fira Code","Cascadia Code","Courier New",monospace',
            fontSize: 13,
            lineHeight: 1.7,
            overflowY: 'auto',
          }}
        >
          {history.map((l, i) => (
            <div key={i} style={{ color: l.color, whiteSpace: 'pre-wrap', fontFamily: 'monospace', minHeight: '1.2em' }}>
              {l.text}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        <div style={{
          background: '#1A1A1A',
          padding: '10px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          borderTop: '1px solid #333',
        }}>
          <CodeOutlined style={{ color: '#009688' }} />
          <input
            ref={inputRef}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#E0E0E0',
              fontFamily: 'monospace',
              fontSize: 13,
            }}
            placeholder={selectedServer ? t('terminal.inputPlaceholderActive') : t('terminal.inputPlaceholderInactive')}
            value={inputVal}
            onChange={e => setInputVal(e.target.value)}
            onKeyDown={handleCommand}
            disabled={!selectedServer || status !== 'connected'}
          />
        </div>
      </div>
    </div>
  );
};

export default Terminal;
