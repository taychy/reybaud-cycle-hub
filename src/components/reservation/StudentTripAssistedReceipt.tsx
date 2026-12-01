import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import TripAssistedReceipt from '@/components/event/TripAssistedReceipt';
import TripCampPrep from './TripCampPrep';
import { assistedReceiptSchema, assistedRpc, type AssistedReceipt } from '@/lib/tripAssistedSale';

/** Uses the existing assisted receipt; the server returns only this owner's reservation. */
export default function StudentTripAssistedReceipt({ reservationId }: { reservationId: string }) {
  const [receipt, setReceipt] = useState<AssistedReceipt | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    let active = true;
    setReceipt(null);
    setError('');
    void assistedRpc('get_my_trip_assisted_reservation', { p_reservation_id: reservationId })
      .then(data => { if (active) setReceipt(assistedReceiptSchema.parse(data)); })
      .catch(() => { if (active) setError('No pudimos consultar tu reserva.'); });
    return () => { active = false; };
  }, [reservationId, revision]);
  if (error) return <div className="space-y-3"><p role="alert" className="text-destructive">{error}</p><Button variant="outline" onClick={refresh}>Reintentar</Button></div>;
  if (!receipt) return <p role="status">Consultando tu reserva…</p>;
  return <div className="space-y-5"><TripAssistedReceipt receipt={receipt} onRefresh={refresh} /><TripCampPrep reservationId={reservationId} /></div>;
}