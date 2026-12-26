import { expect, it } from 'vitest';
import { History } from './history';

it('walks back and forth and returns the very same objects', () => {
	const [a, b, c] = [{}, {}, {}];
	const history = new History<object>(a);
	history.push(b);
	history.push(c);
	history.undo();
	history.undo();
	history.undo();
	expect(history.present).toBe(a);
	expect(history.canUndo).toBe(false);
	history.redo();
	expect(history.present).toBe(b);
	expect(history.canRedo).toBe(true);
});

it('drops the redo branch after a new change', () => {
	const history = new History('a');
	history.push('b');
	history.undo();
	history.push('c');
	expect(history.canRedo).toBe(false);
	history.undo();
	expect(history.present).toBe('a');
});
