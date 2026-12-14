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
        background: '#080808',
        foreground: '#E4E4E7',
        cursor: '#FF2020',
        cursorAccent: '#080808',
        selectionBackground: 'rgba(255, 32, 32, 0.3)',
        black: '#171313',
        red: '#FF4D4D',
        green: '#34D399',
        yellow: '#FBBF24',
        blue: '#FF3B30',
        magenta: '#DC143C',
        cyan: '#22D3EE',
        white: '#F4F4F5',
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    term.writeln('\x1b[38;5;196mProjectForge Cloud Terminal (xterm.js)\x1b[0m');
    term.writeln('\x1b[90mPermitted commands: npm install, npm run dev|build|lint, npx tsc --noEmit, ls, pwd\x1b[0m');
    term.write('\x1b[38;5;196m$\x1b[0m ');

    const disposeData = term.onData((data) => {
      if (data === '\r') {
        const cmd = inputBufferRef.current.trim();
        term.write('\r\n');
        inputBufferRef.current = '';
        if (cmd === 'clear') {
          term.clear();
          onClearLogsRef.current();
          term.write('\x1b[38;5;196m$\x1b[0m ');
          return;
        }
        if (cmd) {
          historyRef.current.unshift(cmd);
          historyIndexRef.current = -1;
          onRunCommandRef.current(cmd);
        } else {
          term.write('\x1b[38;5;196m$\x1b[0m ');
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
          term.write(`\r\x1b[K\x1b[38;5;196m$\x1b[0m ${nextCmd}`);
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
          term.writeln(`\x1b[38;5;196m${line}\x1b[0m`);
        } else if (entry.stream === 'system') {
          term.writeln(`\x1b[38;5;203m${line}\x1b[0m`);
        } else if (entry.stream === 'input') {
          term.writeln(`\x1b[38;5;196m$\x1b[0m ${line}`);
        } else {
          term.writeln(line);
        }
      }
    }
    term.write('\x1b[38;5;196m$\x1b[0m ');
    writtenCountRef.current = logs.length;
  }, [logs]);

  const handleClearClick = () => {
    xtermRef.current?.clear();
    onClearLogs();
    xtermRef.current?.write('\x1b[38;5;196m$\x1b[0m ');
  };

  return (
    <section
      aria-label="Cloud execution terminal"
      className="h-60 border-t border-[rgba(255,50,50,0.18)] bg-[#080808] flex flex-col shrink-0"
    >
      {/* Terminal Header */}
      <div className="px-3.5 py-2 bg-[#101010] border-b border-[rgba(255,50,50,0.15)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
            <TerminalSquare className="w-3.5 h-3.5 text-[#FF2020]" aria-hidden="true" />
            <span>Terminal</span>
          </span>

          <div className="hidden md:flex items-center gap-1.5">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={isExecuting}
                onClick={() => onRunCommand(cmd)}
                className="px-2 py-0.5 text-[11px] font-mono text-zinc-300 bg-[#171313] border border-[rgba(255,50,50,0.15)] hover:border-red-500/40 hover:text-red-300 rounded transition-colors disabled:opacity-40"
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
              className="w-44 sm:w-56 px-2.5 py-1 text-[11px] font-mono rounded bg-[#080808] border border-[rgba(255,50,50,0.2)] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-red-500"
            />
            <button
              type="submit"
              disabled={!commandInput.trim() || isExecuting}
              className="btn-red-gradient px-2.5 py-1 text-[11px] font-medium text-white rounded disabled:opacity-40 shadow-sm"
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
            className="p-1.5 text-zinc-400 hover:text-red-300 rounded hover:bg-[#171313] disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClearClick}
            title="Clear terminal"
            aria-label="Clear terminal"
            className="p-1.5 text-zinc-400 hover:text-red-300 rounded hover:bg-[#171313] transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close terminal"
            aria-label="Close terminal"
            className="p-1.5 text-zinc-400 hover:text-red-300 rounded hover:bg-[#171313] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* xterm.js Canvas */}
      <div ref={containerRef} className="flex-1 min-h-0 px-2 py-1.5 overflow-hidden" />
    </section>
  );
}
