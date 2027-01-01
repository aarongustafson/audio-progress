import { decodeWaveform } from './waveform.js';

const retention = 30 * 24 * 60 * 60 * 1000;
const memoryLimit = 16 * 1024 * 1024;
const memory = new Map();
const pending = new Map();
let queue = Promise.resolve();
let generation = 0;

function openDatabase() {
	return new Promise((resolve, reject) => {
		if (!globalThis.indexedDB) {
			reject(new Error('IndexedDB is unavailable.'));
			return;
		}
		const request = indexedDB.open('audio-progress-waveforms', 1);
		let blocked = false;
		request.onupgradeneeded = () => {
			const store = request.result.createObjectStore('waveforms', {
				keyPath: 'id',
			});
			store.createIndex('used', 'used');
		};
		request.onerror = () => reject(request.error);
		request.onblocked = () => {
			blocked = true;
			reject(new Error('Waveform cache upgrade is blocked.'));
		};
		request.onsuccess = () => {
			if (blocked) {
				request.result.close();
				return;
			}
			request.result.onversionchange = () => request.result.close();
			resolve(request.result);
		};
	});
}

async function transaction(mode, action) {
	const database = await openDatabase();
	try {
		return await new Promise((resolve, reject) => {
			const tx = database.transaction('waveforms', mode);
			const request = action(tx.objectStore('waveforms'));
			tx.oncomplete = () => resolve(request?.result);
			tx.onerror = () => reject(tx.error);
			tx.onabort = () =>
				reject(
					tx.error ||
						new Error('Waveform cache transaction aborted.'),
				);
		});
	} finally {
		database.close();
	}
}

function validRecord(record) {
	return (
		record &&
		record.version === 3 &&
		Number.isFinite(record.duration) &&
		record.duration > 0 &&
		record.levels instanceof Float32Array &&
		record.levels.length > 0 &&
		record.levels.length <= Math.ceil(record.duration * 200) &&
		record.levels.every(
			(level) => Number.isFinite(level) && level >= 0 && level <= 1,
		) &&
		Number.isFinite(record.used) &&
		Date.now() - record.used < retention
	);
}

async function prune() {
	await transaction('readwrite', (store) => {
		const request = store
			.index('used')
			.openKeyCursor(IDBKeyRange.upperBound(Date.now() - retention));
		request.onsuccess = () => {
			const cursor = request.result;
			if (!cursor) return;
			store.delete(cursor.primaryKey);
			cursor.continue();
		};
	});
}

function remember(id, result) {
	memory.delete(id);
	memory.set(id, result);
	let bytes = [...memory.values()].reduce(
		(sum, item) => sum + item.waveform.levels.byteLength,
		0,
	);
	for (const [key, value] of memory) {
		if (bytes <= memoryLimit) break;
		memory.delete(key);
		bytes -= value.waveform.levels.byteLength;
	}
}

async function revalidate(source, credentials, cached, warnings) {
	// HEAD avoids downloading the entire recording solely to validate a cache hit.
	try {
		const response = await fetch(source, {
			method: 'HEAD',
			credentials,
			cache: 'no-cache',
		});
		if (!response.ok)
			throw new Error(
				`Waveform cache revalidation failed (${response.status}).`,
			);
		const etag = response.headers.get('etag');
		const modified = response.headers.get('last-modified');
		if (/no-store/i.test(response.headers.get('cache-control') || ''))
			return false;
		if (!etag && !modified) return false;
		const unchanged = cached.etag
			? etag && etag === cached.etag
			: cached.modified && modified === cached.modified;
		return Boolean(unchanged);
	} catch (error) {
		warnings.push(error);
		return false;
	}
}

async function analyze(source, credentials) {
	const response = await fetch(source, { credentials, cache: 'no-cache' });
	if (!response.ok)
		throw new Error(`Audio fetch failed (${response.status}).`);
	return {
		waveform: await decodeWaveform(await response.arrayBuffer()),
		etag: response.headers.get('etag'),
		modified: response.headers.get('last-modified'),
		persist: !/no-store/i.test(response.headers.get('cache-control') || ''),
	};
}

export function loadWaveform(
	source,
	{ cacheKey = null, credentials = 'same-origin' } = {},
) {
	const identity = cacheKey ? `key:${cacheKey}` : `url:${source}`;
	const id = `${credentials}:${identity}`;
	const remote = /^https?:/.test(source);
	const persistent = Boolean(cacheKey) || remote;
	const shared = memory.get(id);
	if (shared && !remote) {
		remember(id, shared);
		return Promise.resolve({ waveform: shared.waveform, warnings: [] });
	}
	if (!remote && pending.has(id)) return pending.get(id);
	const version = generation;
	const operation = queue.then(async () => {
		const warnings = [];
		let cached = memory.get(id);
		if (persistent && !cached) {
			try {
				await prune();
				const record = await transaction('readonly', (store) =>
					store.get(id),
				);
				if (validRecord(record))
					cached = {
						waveform: record,
						etag: record.etag,
						modified: record.modified,
						persist: true,
					};
				else if (record)
					await transaction('readwrite', (store) => store.delete(id));
			} catch (error) {
				warnings.push(error);
			}
		}
		let result;
		if (
			cached &&
			(!remote ||
				(await revalidate(source, credentials, cached, warnings)))
		) {
			result = cached;
		} else {
			if (cached && version === generation) {
				memory.delete(id);
				if (persistent)
					try {
						await transaction('readwrite', (store) =>
							store.delete(id),
						);
					} catch (error) {
						warnings.push(error);
					}
			}
			result = await analyze(source, credentials);
		}
		const { waveform } = result;
		if (version === generation) {
			if (result.persist) remember(id, result);
			if (persistent && result.persist) {
				try {
					await transaction('readwrite', (store) =>
						version === generation
							? store.put({
									...waveform,
									id,
									identity,
									version: 3,
									used: Date.now(),
									etag: result.etag ?? null,
									modified: result.modified ?? null,
								})
							: undefined,
					);
				} catch (error) {
					warnings.push(error);
				}
			} else if (persistent && cached) {
				try {
					await transaction('readwrite', (store) => store.delete(id));
				} catch (error) {
					warnings.push(error);
				}
			}
		}
		return { waveform, warnings };
	});
	if (!remote) pending.set(id, operation);
	queue = operation.then(
		() => undefined,
		() => undefined,
	);
	operation.then(
		() => {
			if (pending.get(id) === operation) pending.delete(id);
		},
		() => {
			if (pending.get(id) === operation) pending.delete(id);
		},
	);
	return operation;
}

/**
 * Remove this component's cached waveforms. Omit key to clear all entries.
 * @param {string} [key] An authored cache-key or an absolute remote URL.
 * @returns {Promise<void>} Rejects if persistent storage cannot be cleared.
 */
export async function clearWaveformCache(key) {
	generation++;
	for (const id of memory.keys()) {
		const identity = id.slice(id.indexOf(':') + 1);
		if (
			key === undefined ||
			identity === `key:${key}` ||
			identity === `url:${key}`
		)
			memory.delete(id);
	}
	pending.clear();
	if (!globalThis.indexedDB) return;
	await transaction('readwrite', (store) => {
		if (key === undefined) return store.clear();
		const request = store.openCursor();
		request.onsuccess = () => {
			const cursor = request.result;
			if (!cursor) return;
			if (
				cursor.value.identity === `key:${key}` ||
				cursor.value.identity === `url:${key}`
			)
				cursor.delete();
			cursor.continue();
		};
		return request;
	});
}
