import '@affine/core/bootstrap/browser';

import { broadcastChannelStorages } from '@affine/nbstore/broadcast-channel';
import {
  cloudStorages,
  configureSocketAuthMethod,
} from '@affine/nbstore/cloud';
import { idbStorages } from '@affine/nbstore/idb';
import { idbV1Storages } from '@affine/nbstore/idb/v1';
import {
  StoreManagerConsumer,
  type WorkerManagerOps,
} from '@affine/nbstore/worker/consumer';
import { type MessageCommunicapable, OpConsumer } from '@toeverything/infra/op';
import { openDB } from 'idb';

/**
 * Read token from IndexedDB for the given endpoint.
 * This is used for WebSocket authentication in the worker context.
 */
async function readEndpointToken(endpoint: string): Promise<string | null> {
  try {
    const db = await openDB('affine-token', 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('tokens')) {
          database.createObjectStore('tokens', { keyPath: 'endpoint' });
        }
      },
    });
    const record = await db.get('tokens', endpoint);
    return record ? record.token : null;
  } catch (e) {
    console.warn('Failed to read token from IndexedDB:', e);
    return null;
  }
}

// Configure socket authentication for WebSocket connections
configureSocketAuthMethod((endpoint, cb) => {
  readEndpointToken(endpoint)
    .then(token => {
      if (token) {
        cb({ token });
      } else {
        cb({});
      }
    })
    .catch(e => {
      console.error('Failed to get token for socket auth:', e);
      cb({});
    });
});

const consumer = new StoreManagerConsumer([
  ...idbStorages,
  ...idbV1Storages,
  ...broadcastChannelStorages,
  ...cloudStorages,
]);

if ('onconnect' in globalThis) {
  // if in shared worker

  (globalThis as any).onconnect = (event: MessageEvent) => {
    const port = event.ports[0];
    consumer.bindConsumer(new OpConsumer<WorkerManagerOps>(port));
  };
} else {
  // if in worker
  consumer.bindConsumer(
    new OpConsumer<WorkerManagerOps>(globalThis as MessageCommunicapable)
  );
}
