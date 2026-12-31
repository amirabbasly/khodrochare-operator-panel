'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, EmptyState, Loader } from '@/components/ui';

export default function WebhooksPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/webhooks', { limit: 100 });
      setItems(Array.isArray(response.items) ? response.items : []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load webhook events.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Webhook inbox</h1>
          <p className="page-description">Received events from connected KhodroChare systems.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={load} disabled={loading}>Refresh</button>
      </div>
      {error ? <div className="banner error" role="alert">{error}</div> : null}
      {loading ? <Loader text="Loading events…" /> : items.length ? (
        <div className="grid" style={{ gap: 12 }}>
          {items.map((item) => (
            <Card key={item.id} title={`${item.source} · ${item.eventType}`} hint={`Received: ${new Date(item.receivedAt).toLocaleString()}`}>
              <div className="info-list">
                <div className="info-row"><span className="info-label">Event ID</span><span className="info-value mono">{item.eventId}</span></div>
                {item.occurredAt ? <div className="info-row"><span className="info-label">Occurred at</span><span className="info-value">{new Date(item.occurredAt).toLocaleString()}</span></div> : null}
              </div>
              <pre style={{ margin: '14px 0 0', padding: 14, maxHeight: 340, overflow: 'auto', borderRadius: 12, background: 'var(--surface-2, #f3f5f8)', direction: 'ltr', textAlign: 'left', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {JSON.stringify(item.payload, null, 2)}
              </pre>
            </Card>
          ))}
        </div>
      ) : <Card><EmptyState title="No webhook events yet" description="Configure a source key and send the first event to the panel endpoint." /></Card>}
    </>
  );
}
