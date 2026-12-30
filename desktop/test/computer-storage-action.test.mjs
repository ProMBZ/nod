import assert from 'node:assert/strict';
import test from 'node:test';
import { changeComputerDirectoryAction } from '../main/computer-storage.mjs';

function harness({ current = '/Volumes/Old Computer', choose, confirm = 0 } = {}) {
  const calls = {
    open: 0,
    confirm: 0,
    validated: [],
    removed: [],
    saved: [],
    relaunched: 0,
    exited: 0,
  };
  const settings = {
    async computerDirectory() {
      return current;
    },
    async save(value) {
      calls.saved.push(value);
    },
  };
  const dialog = {
    async showOpenDialog(_parent, options) {
      calls.open += 1;
      calls.openOptions = options;
      return choose ?? { canceled: false, filePaths: ['/Volumes/New Computer'] };
    },
    async showMessageBox(_parent, options) {
      calls.confirm += 1;
      calls.confirmOptions = options;
      return { response: confirm };
    },
  };
  const dependencies = {
    parent: {},
    options: {},
    isBusy: () => false,
    isQuitting: () => false,
    settings,
    dialog,
    profileRoot: '/profiles/default',
    engineRoot: '/app/engine',
    async validateComputerDirectory(value, options) {
      calls.validated.push({ value, options });
      return value;
    },
    async removeComputer(options) {
      calls.removed.push(options);
    },
    async quit(callback, message) {
      calls.quitMessage = message;
      await callback();
    },
    app: {
      relaunch() {
        calls.relaunched += 1;
      },
      exit() {
        calls.exited += 1;
      },
    },
  };
  return { dependencies, calls };
}

test('changing the private-computer folder validates and confirms before deleting the old computer', async () => {
  const { dependencies, calls } = harness();
  const result = await changeComputerDirectoryAction(dependencies);

  assert.equal(result, '/Volumes/New Computer');
  assert.deepEqual(calls.validated, [{
    value: '/Volumes/New Computer',
    options: { dataRoot: '/profiles/default', currentDirectory: '/Volumes/Old Computer' },
  }]);
  assert.deepEqual(calls.removed, [{
    dataRoot: '/profiles/default',
    resourcesPath: '/app/engine',
    computerDirectory: '/Volumes/Old Computer',
  }]);
  assert.deepEqual(calls.saved, [{ computerDirectory: '/Volumes/New Computer' }]);
  assert.equal(calls.relaunched, 1);
  assert.equal(calls.exited, 1);
});

test('cancelling the folder picker preserves the current storage setting', async () => {
  const { dependencies, calls } = harness({
    choose: { canceled: true, filePaths: [] },
  });
  const result = await changeComputerDirectoryAction(dependencies);

  assert.equal(result, '/Volumes/Old Computer');
  assert.equal(calls.confirm, 0);
  assert.equal(calls.validated.length, 0);
  assert.equal(calls.removed.length, 0);
  assert.equal(calls.saved.length, 0);
  assert.equal(calls.relaunched, 0);
  assert.equal(calls.exited, 0);
});

test('cancelling the recreation confirmation preserves the current storage setting', async () => {
  const { dependencies, calls } = harness({ confirm: 1 });
  const result = await changeComputerDirectoryAction(dependencies);

  assert.equal(result, '/Volumes/Old Computer');
  assert.equal(calls.confirm, 1);
  assert.equal(calls.removed.length, 0);
  assert.equal(calls.saved.length, 0);
  assert.equal(calls.relaunched, 0);
  assert.equal(calls.exited, 0);
});

test('resetting to the default skips the folder picker and clears the custom setting after confirmation', async () => {
  const { dependencies, calls } = harness();
  dependencies.options = { reset: true };
  const result = await changeComputerDirectoryAction(dependencies);

  assert.equal(result, null);
  assert.equal(calls.open, 0);
  assert.equal(calls.confirm, 1);
  assert.deepEqual(calls.removed, [{
    dataRoot: '/profiles/default',
    resourcesPath: '/app/engine',
    computerDirectory: '/Volumes/Old Computer',
  }]);
  assert.deepEqual(calls.saved, [{ computerDirectory: null }]);
  assert.equal(calls.relaunched, 1);
  assert.equal(calls.exited, 1);
});

test('the action is blocked while the private computer is busy', async () => {
  const { dependencies, calls } = harness();
  dependencies.isBusy = () => true;

  await assert.rejects(
    changeComputerDirectoryAction(dependencies),
    /finish its current task/,
  );
  assert.equal(calls.open, 0);
  assert.equal(calls.confirm, 0);
  assert.equal(calls.removed.length, 0);
});
