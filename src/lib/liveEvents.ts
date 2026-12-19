import { useEffect, useState } from 'react';
import { Realtime } from 'appwrite';
import { client, settings } from './appwrite';

type Kind = 'properties' | 'likes' | 'requests' | 'resync';

type LiveEvent = {
  kind: Kind;
  propertyId?: string;
  tenantId?: string;
};

type Listener = (event: LiveEvent) => void;

const listeners = new Set<Listener>();
const realtime = new Realtime(client);

let lifecycle: Promise<void> = Promise.resolve();

function emit(event: LiveEvent) {
  for (const listener of listeners) {
    listener(event);
  }
}

export function useLiveBridge(
  enabled: boolean,
  accountId: string
) {
  useEffect(() => {
    if (!enabled || !settings.databaseId ||
        !settings.projectId || !settings.endpoint) {
      return;
    }

    let active = true;

    const targets: Array<[Kind, string]> = [
      ['properties', settings.propertiesCollectionId],
      ['likes', settings.likesCollectionId]
    ];

    if (accountId !== 'guest') {
      targets.push(['requests', settings.requestsCollectionId]);
    }

    lifecycle = lifecycle.then(async () => {
      if (!active) return;

      for (const [kind, collectionId] of targets) {
        if (!collectionId || !active) continue;

        const channel =
          `databases.${settings.databaseId}.collections.${collectionId}.documents`;

        try {
          await realtime.subscribe(channel, response => {
            if (!active) return;

            const payload = response.payload as unknown as
              Record<string, unknown>;

            const propertyId = kind === 'properties'
              ? String(payload.$id || '')
              : String(payload.propertyId || '');

            console.info('[NOOKLY LIVE] Event:', kind);

            emit({
              kind,
              propertyId: propertyId || undefined,
              tenantId: typeof payload.tenantId === 'string'
                ? payload.tenantId
                : undefined
            });
          });

          if (active) {
            console.info('[NOOKLY LIVE] Subscribed:', kind);
          }
        } catch (error) {
          console.warn('[NOOKLY LIVE] Subscription failed:', kind);
        }
      }

      if (active) emit({ kind: 'resync' });
    }).catch(() => {
      console.warn('[NOOKLY LIVE] Connection setup failed');
    });

    const recover = () => {
      if (active && navigator.onLine &&
          document.visibilityState === 'visible') {
        emit({ kind: 'resync' });
      }
    };

    window.addEventListener('online', recover);
    document.addEventListener('visibilitychange', recover);

    return () => {
      active = false;

      window.removeEventListener('online', recover);
      document.removeEventListener('visibilitychange', recover);

      lifecycle = lifecycle.then(async () => {
        await realtime.disconnect();
      }).catch(() => {
        console.warn('[NOOKLY LIVE] Disconnect failed');
      });
    };
  }, [enabled, accountId]);
}

export function useLiveRevision(
  kinds: string,
  propertyId?: string,
  tenantId?: string
) {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const selected = new Set(kinds.split(','));

    const listener: Listener = event => {
      if (event.kind !== 'resync') {
        if (!selected.has(event.kind)) return;

        if (propertyId && event.propertyId &&
            propertyId !== event.propertyId) return;

        if (tenantId && event.tenantId &&
            tenantId !== event.tenantId) return;
      }

      // Coalesce bursts into one update.
      if (timer !== undefined) return;

      timer = setTimeout(() => {
        timer = undefined;
        setRevision(value => value + 1);
      }, 400);
    };

    listeners.add(listener);

    return () => {
      listeners.delete(listener);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [kinds, propertyId, tenantId]);

  return revision;
}