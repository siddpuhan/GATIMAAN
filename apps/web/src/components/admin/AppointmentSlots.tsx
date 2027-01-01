import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { AppointmentSlotDTO, ServiceDTO } from '@gatimaan/shared';

const API = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export function AppointmentSlots({ services }: { services: ServiceDTO[] }) {
  const { getToken } = useAuth();
  const [serviceId, setServiceId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [capacity, setCapacity] = useState(1);
  const [message, setMessage] = useState('');
  const [slots, setSlots] = useState<AppointmentSlotDTO[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [appointments, setAppointments] = useState<Array<{ id: string; status: string }>>([]);
  const [showingSlot, setShowingSlot] = useState('');
  const load = useCallback(async () => {
    if (!serviceId) { setSlots([]); return; }
    const token = await getToken();
    const response = await fetch(`${API}/api/admin/appointment-slots?serviceId=${encodeURIComponent(serviceId)}`, { headers: { Authorization: `Bearer ${token || ''}` } });
    if (!response.ok) throw new Error('Unable to load slots');
    setSlots(await response.json());
  }, [getToken, serviceId]);
  useEffect(() => { void load().catch(() => setMessage('Unable to load slots')); }, [load]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setMessage('');
    try {
      const token = await getToken();
      const response = await fetch(`${API}/api/appointment-slots`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({ serviceId, startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), capacity }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to create slot');
      setMessage('Appointment slot created.');
      await load();
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Unable to create slot'); }
  }
  async function update(id: string, data: { capacity?: number; isActive?: boolean }) {
    try {
      const token = await getToken();
      const response = await fetch(`${API}/api/appointment-slots/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` }, body: JSON.stringify(data) });
      if (!response.ok) throw new Error((await response.json()).message || 'Unable to update slot');
      setMessage('Slot updated. Existing bookings remain valid.'); await load();
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Unable to update slot'); }
  }
  async function view(id: string) {
    try {
      const token = await getToken();
      const response = await fetch(`${API}/api/admin/appointment-slots/${id}/appointments`, { headers: { Authorization: `Bearer ${token || ''}` } });
      if (!response.ok) throw new Error('Unable to load appointment statuses');
      setAppointments(await response.json()); setShowingSlot(id);
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Unable to load appointments'); }
  }
  return <form onSubmit={(e) => void submit(e)} className="rounded-xl border bg-white p-4 space-y-3 text-sm">
    <h3 className="font-bold">Create appointment slot</h3>
    <div className="flex flex-wrap gap-3">
      <label>Service <select required value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="border rounded p-2"><option value="">Select</option>{services.filter((s) => s.isActive).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Start <input required type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className="border rounded p-2" /></label>
      <label>End <input required type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} className="border rounded p-2" /></label>
      <label>Capacity <input required type="number" min={1} max={1000} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} className="border rounded p-2 w-20" /></label>
      <button type="submit" className="bg-slate-900 text-white rounded px-4">Create</button>
    </div>
    {slots.map((slot) => <div key={slot.id} className="border-t pt-2 space-y-2">
      <p>{new Date(slot.startsAt).toLocaleString()} – {new Date(slot.endsAt).toLocaleTimeString()} · {slot.available}/{slot.capacity} available · {slot.isActive ? 'Open' : 'Closed'}</p>
      {new Date(slot.startsAt).getTime() > Date.now() && <div className="flex flex-wrap gap-2">
        <label>Capacity <input type="number" min={1} max={1000} value={counts[slot.id] ?? slot.capacity} onChange={(e) => setCounts({ ...counts, [slot.id]: Number(e.target.value) })} className="border rounded p-1 w-20" /></label>
        <button type="button" className="underline" onClick={() => void update(slot.id, { capacity: counts[slot.id] ?? slot.capacity })}>Save capacity</button>
        <button type="button" className="underline" onClick={() => void update(slot.id, { isActive: !slot.isActive })}>{slot.isActive ? 'Close slot' : 'Reopen slot'}</button>
      </div>}
      <button type="button" className="underline" onClick={() => void view(slot.id)}>View appointment statuses</button>
      {showingSlot === slot.id && <ul>{appointments.length ? appointments.map((a) => <li key={a.id}>{a.id.slice(0, 8)}: {a.status}</li>) : <li>No appointments.</li>}</ul>}
    </div>)}
    {message && <p role="status">{message}</p>}
  </form>;
}
