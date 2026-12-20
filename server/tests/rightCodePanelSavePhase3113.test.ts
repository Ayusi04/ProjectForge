import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { registerSaveCommand } from '../../src/components/workspace/RightCodePanel.tsx';

const ROOT = process.cwd();

function createMockMonaco() {
  const handlers: Array<{ keybinding: number; handler: () => void }> = [];
  const editor = {
    addCommand(keybinding: number, handler: () => void): string | null {
      handlers.push({ keybinding, handler });
      return `cmd_${handlers.length}`;
    },
  };
  const monaco = {
    KeyMod: { CtrlCmd: 2048 },
    KeyCode: { KeyS: 49 },
  };
  const triggerCtrlS = () => {
    const target = handlers.find(
      (entry) => entry.keybinding === (monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS)
    );
    assert.ok(target, 'Ctrl+S command must be registered');
    target.handler();
  };
  return { editor, monaco, handlers, triggerCtrlS };
}

test('Phase 3.1.13: Ctrl+S saves initially active file and updates after switching tabs without duplicate commands', () => {
  const { editor, monaco, handlers, triggerCtrlS } = createMockMonaco();
  const savedPaths: string[] = [];

  const activeFilePathRef: { current: string | null } = { current: 'src/App.tsx' };
  const onSaveFileRef = {
    current: (filePath: string) => {
      savedPaths.push(filePath);
    },
  };

  const commandId = registerSaveCommand(editor, monaco, activeFilePathRef, onSaveFileRef);
  assert.equal(commandId, 'cmd_1');
  assert.equal(handlers.length, 1, 'Exactly one Ctrl+S command must be registered');

  // Initial file save
  triggerCtrlS();
  assert.deepEqual(savedPaths, ['src/App.tsx']);

  // Switch tab to CSS file (no re-registration / no remount)
  activeFilePathRef.current = 'src/styles.css';
  triggerCtrlS();
  assert.deepEqual(savedPaths, ['src/App.tsx', 'src/styles.css']);
  assert.equal(handlers.length, 1, 'Switching active file must not register duplicate commands');

  // Switch across multiple tabs and back to the initial file
  for (const nextPath of ['db/schema.sql', 'config.json', 'page.html', 'src/App.tsx']) {
    activeFilePathRef.current = nextPath;
    triggerCtrlS();
  }
  assert.deepEqual(savedPaths, [
    'src/App.tsx',
    'src/styles.css',
    'db/schema.sql',
    'config.json',
    'page.html',
    'src/App.tsx',
  ]);
  assert.equal(handlers.length, 1, 'Multiple tab switches must keep a single registered command');
});

test('Phase 3.1.13: Ctrl+S always invokes the latest onSaveFile callback and safely ignores null active file', () => {
  const { editor, monaco, triggerCtrlS } = createMockMonaco();
  const firstCallbackCalls: string[] = [];
  const secondCallbackCalls: string[] = [];

  const activeFilePathRef: { current: string | null } = { current: 'src/App.tsx' };
  const onSaveFileRef = {
    current: (filePath: string) => {
      firstCallbackCalls.push(filePath);
    },
  };

  registerSaveCommand(editor, monaco, activeFilePathRef, onSaveFileRef);

  triggerCtrlS();
  assert.deepEqual(firstCallbackCalls, ['src/App.tsx']);
  assert.equal(secondCallbackCalls.length, 0);

  // Parent supplies an updated onSaveFile callback (e.g., after project switch or state update)
  onSaveFileRef.current = (filePath: string) => {
    secondCallbackCalls.push(filePath);
  };
  activeFilePathRef.current = 'src/utils.ts';
  triggerCtrlS();

  assert.deepEqual(firstCallbackCalls, ['src/App.tsx']);
  assert.deepEqual(secondCallbackCalls, ['src/utils.ts']);

  // No active file (e.g., all files deleted)
  activeFilePathRef.current = null;
  triggerCtrlS();

  assert.deepEqual(firstCallbackCalls, ['src/App.tsx']);
  assert.deepEqual(secondCallbackCalls, ['src/utils.ts']);
});

test('Phase 3.1.13: RightCodePanel wires refs safely, preserves Save button, and avoids remounting Editor on tab switch', () => {
  const source = fs.readFileSync(
    path.join(ROOT, 'src/components/workspace/RightCodePanel.tsx'),
    'utf8'
  );

  // Refs initialized and synced via useEffect
  assert.ok(
    source.includes('const activeFilePathRef = useRef<string | null>(activeFile?.path ?? null);'),
    'RightCodePanel must track activeFile path in a ref'
  );
  assert.ok(
    source.includes('const onSaveFileRef = useRef(onSaveFile);'),
    'RightCodePanel must track latest onSaveFile callback in a ref'
  );
  assert.match(
    source,
    /useEffect\(\(\) => \{\s*activeFilePathRef\.current = activeFile\?\.path \?\? null;\s*\}, \[activeFile\?\.path\]\);/,
    'activeFilePathRef must stay synced with activeFile?.path'
  );
  assert.match(
    source,
    /useEffect\(\(\) => \{\s*onSaveFileRef\.current = onSaveFile;\s*\}, \[onSaveFile\]\);/,
    'onSaveFileRef must stay synced with onSaveFile'
  );

  // Uses registerSaveCommand inside handleEditorMount without stale direct closure
  assert.ok(
    source.includes('registerSaveCommand(editor, monaco, activeFilePathRef, onSaveFileRef);'),
    'handleEditorMount must register Ctrl+S using activeFilePathRef and onSaveFileRef'
  );
  assert.equal(
    /addCommand\([^)]*activeFile\.path/.test(source),
    false,
    'RightCodePanel must not capture activeFile.path directly inside addCommand'
  );

  // Preserves existing Save button behavior
  assert.ok(
    source.includes('onClick={() => onSaveFile(activeFile.path)}'),
    'Toolbar Save button must continue saving the active file'
  );

  // Editor must not key-remount when switching tabs
  const editorMatch = source.match(/<Editor[\s\S]*?\/>/);
  assert.ok(editorMatch, 'RightCodePanel must render Monaco <Editor />');
  assert.equal(
    /\bkey\s*=/.test(editorMatch[0]),
    false,
    'Monaco <Editor /> must not force remounts via a key prop on tab switch'
  );
});
