import { expect, it } from 'vitest';
import { noteLinkIn } from './note-link';

it.each([
	['[[Seismik]]', 'Seismik'],
	['lihat [[kuliah/Gelombang P#Rumus|rumusnya]] ya', 'kuliah/Gelombang P#Rumus'],
	['[[a]] dan [[b]]', 'a'],
	['[[ a ]]', 'a'],
	['[[]] [[ ]]', null],
	['[a](b)', null],
	['[[a\nb]]', null],
	['x[[1]', null],
])('%j links to %j', (text, expected) => expect(noteLinkIn(text)).toBe(expected));
