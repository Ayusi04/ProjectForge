import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { RotateCcw, TerminalSquare, Trash2, X } from 'lucide-react';
import type { CloudWorkspaceStatus } from '../../types';

export interface TerminalLogEntry {
  id: string;
  stream: 'stdout' | 'stderr' | 'system' | 'input';
  text: string;
}

interface TerminalPanelProps {
  logs: TerminalLogEntry[];
  workspaceStatus: CloudWorkspaceStatus;
  isExecuting: boolean;
  heightPx?: number;
  onRunCommand: (command: string) => void;
  onClearLogs: () => void;
  onRestartWorkspace: () => void;
  onClose: () => void;
}

const QUICK_COMMANDS = [
  'npm install',
  'npm run dev',
  'npm run build',
  'npx tsc --noEmit',
];

export function TerminalPanel({
  logs,
  workspaceStatus,
  isExecuting,
  heightPx = 240,
  onRunCommand,
  onClearLogs,
  onRestartWorkspace,
  onClose,
}: TerminalPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const writtenCountRef = useRef(0);
  const inputBufferRef = useRef('');
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef(-1);
  const onRunCommandRef = useRef(onRunCommand);
  const onClearLogsRef = useRef(onClearLogs);
  const [commandInput, setCommandInput] = useState('');
  const [activeTab, setActiveTab] = useState<'shell' | 'output'>('shell');

  useEffect(() => {
    onRunCommandRef.current = onRunCommand;
  }, [onRunCommand]);

  useEffect(() => {
    onClearLogsRef.current = onClearLogs;
  }, [onClearLogs]);

  useEffect(() => {
    if (!containerRef.current) return;

    const term = new XTerm({
      cursorBlink: true,
      fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 12,
      lineHeight: 1.45,
      convertEol: true,
      theme: {
        background: '#040714',
        foreground: '#E6ECFF',
        cursor: '#42B9FF',
        cursorAccent: '#040714',
        selectionBackground: 'rgba(66, 185, 255, 0.30)',
        black: '#0D1430',
        red: '#C4B5FD',
        green: '#42B9FF',
        yellow: '#DDD6FE',
        blue: '#42B9FF',
        magenta: '#8257FF',
        cyan: '#42B9FF',
        white: '#FFFFFF',
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    term.writeln('\x1b[38;5;141mProjectForge Cloud Terminal (xterm.js)\x1b[0m');
    term.writeln('\x1b[90mPermitted commands: npm install, npm run dev|build|lint, npx tsc --noEmit, ls, pwd\x1b[0m');
    term.write('\x1b[38;5;75m$\x1b[0m ');

    const disposeData = term.onData((data) => {
      if (data === '\r') {
        const cmd = inputBufferRef.current.trim();
        term.write('\r\n');
        inputBufferRef.current = '';
        if (cmd === 'clear') {
          term.clear();
          onClearLogsRef.current();
          term.write('\x1b[38;5;75m$\x1b[0m ');
          return;
        }
        if (cmd) {
          historyRef.current.unshift(cmd);
          historyIndexRef.current = -1;
          onRunCommandRef.current(cmd);
        } else {
          term.write('\x1b[38;5;75m$\x1b[0m ');
        }
      } else if (data === '\u007F') {
        if (inputBufferRef.current.length > 0) {
          inputBufferRef.current = inputBufferRef.current.slice(0, -1);
          term.write('\b \b');
        }
      } else if (data === '\u001b[A') {
        if (historyRef.current.length > 0) {
          const nextIdx = Math.min(historyIndexRef.current + 1, historyRef.current.length - 1);
          historyIndexRef.current = nextIdx;
          const nextCmd = historyRef.current[nextIdx];
          term.write(`\r\x1b[K\x1b[38;5;75m$\x1b[0m ${nextCmd}`);
          inputBufferRef.current = nextCmd;
        }
      } else if (data >= ' ' && data !== '\u007F') {
        inputBufferRef.current += data;
        term.write(data);
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      try {
        fitAddon.fit();
      } catch {
        // Ignore resize errors when collapsed
      }
    });
    resizeObserver.observe(containerRef.current);

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    return () => {
      disposeData.dispose();
      resizeObserver.disconnect();
      term.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
      writtenCountRef.current = 0;
    };
  }, []);

  useEffect(() => {
    const term = xtermRef.current;
    if (!term) return;

    if (logs.length === 0) {
      writtenCountRef.current = 0;
      return;
    }

    const pending = logs.slice(writtenCountRef.current);
    if (pending.length === 0) return;

    for (const entry of pending) {
      const lines = entry.text.replace(/\r?\n$/, '').split(/\r?\n/);
      for (const line of lines) {
        if (entry.stream === 'stderr') {
          term.writeln(`\x1b[38;5;183m${line}\x1b[0m`);
        } else if (entry.stream === 'system') {
          term.writeln(`\x1b[38;5;141m${line}\x1b[0m`);
        } else if (entry.stream === 'input') {
          term.writeln(`\x1b[38;5;75m$\x1b[0m ${line}`);
        } else {
          term.writeln(line);
        }
      }
    }
    term.write('\x1b[38;5;75m$\x1b[0m ');
    writtenCountRef.current = logs.length;
  }, [logs]);

  useEffect(() => {
    if (activeTab === 'shell') {
      try {
        fitAddonRef.current?.fit();
      } catch {
        // ignore
      }
    }
  }, [activeTab, heightPx]);

  const handleClearClick = () => {
    xtermRef.current?.clear();
    onClearLogs();
    xtermRef.current?.write('\x1b[38;5;75m$\x1b[0m ');
  };

  const outputLogs = logs.filter((l) => l.stream === 'system' || l.stream === 'stderr' || l.stream === 'stdout');

  return (
    <section
      aria-label="Cloud execution terminal"
      style={{ height: `${heightPx}px` }}
      className="border-t border-[#6EA8FF]/16 bg-[#040714] flex flex-col shrink-0"
    >
      {/* Terminal Header */}
      <div className="px-3.5 py-2 bg-[#070C20]/96 border-b border-[#6EA8FF]/14 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#080817] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setActiveTab('shell')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                activeTab === 'shell'
                  ? 'bg-[#8257FF]/25 border border-[#8257FF]/45 text-white'
                  : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              <TerminalSquare className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span>Cloud Shell</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('output')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                activeTab === 'output'
                  ? 'bg-[#8257FF]/25 border border-[#8257FF]/45 text-white'
                  : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              <span>Output ({outputLogs.length})</span>
            </button>
          </div>

          <div className="hidden md:flex items-center gap-1.5">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={isExecuting}
                onClick={() => onRunCommand(cmd)}
                className="px-2 py-0.5 text-[11px] font-mono text-[#DDD6FE] bg-[#080817] border border-white/[0.08] hover:border-[#42B9FF]/45 hover:text-[#42B9FF] rounded-md transition-colors disabled:opacity-40"
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!commandInput.trim() || isExecuting) return;
              onRunCommand(commandInput.trim());
              setCommandInput('');
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder="Run permitted command..."
              aria-label="Terminal command input"
              className="w-40 sm:w-52 px-2.5 py-1 text-[11px] font-mono rounded-lg bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#8257FF]"
            />
            <button
              type="submit"
              disabled={!commandInput.trim() || isExecuting}
              className="btn-purple-gradient px-2.5 py-1 text-[11px] font-medium text-white rounded-lg disabled:opacity-40"
            >
              Run
            </button>
          </form>

          <button
            type="button"
            onClick={onRestartWorkspace}
            disabled={workspaceStatus === 'starting' || workspaceStatus === 'installing'}
            title="Restart cloud workspace"
            aria-label="Restart cloud workspace"
            className="p-1.5 text-[#B6A8D9] hover:text-[#42B9FF] rounded-lg hover:bg-white/[0.05] disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClearClick}
            title="Clear terminal"
            aria-label="Clear terminal"
            className="p-1.5 text-[#B6A8D9] hover:text-white rounded-lg hover:bg-white/[0.05] transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close terminal"
            aria-label="Close terminal"
            className="p-1.5 text-[#B6A8D9] hover:text-[#C4B5FD] rounded-lg hover:bg-white/[0.05] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* xterm.js Canvas (kept mounted so session state is never lost) */}
      <div
        ref={containerRef}
        className={`flex-1 min-h-0 px-2 py-1.5 overflow-hidden ${
          activeTab === 'shell' ? 'block' : 'hidden'
        }`}
      />

      {/* Structured Output Tab */}
      {activeTab === 'output' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 font-mono text-[11px] space-y-1 bg-[#080817]">
          {outputLogs.length === 0 ? (
            <p className="text-[#B6A8D9]">No command output recorded yet.</p>
          ) : (
            outputLogs.map((entry) => (
              <div
                key={entry.id}
                className={
                  entry.stream === 'stderr'
                    ? 'text-[#C4B5FD]'
                    : entry.stream === 'system'
                      ? 'text-[#42B9FF]'
                      : 'text-[#DDD6FE]'
                }
              >
                {entry.text}
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
