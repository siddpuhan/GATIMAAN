import React, { useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { ServiceDTO } from '@gatimaan/shared';

const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export function AppointmentSlots({ services }: { services: ServiceDTO[] }) {
  const { getToken } = useAuth();
  const [serviceId, setServiceId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [capacity, setCapacity] = useState(1);
  const [message, setMessage] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setMessage('');
    try {
      const token = await getToken();
      const response = await fetch(`${API}/api/appointment-slots`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({ serviceId, startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), capacity }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to create slot');
      setMessage('Appointment slot created.');
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Unable to create slot'); }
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
    {message && <p role="status">{message}</p>}
  </form>;
}
