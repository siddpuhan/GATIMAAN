import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { useNavigate } from 'react-router-dom';
import { AppointmentDTO, AppointmentSlotDTO } from '@gatimaan/shared';
import { setActiveTicketId } from '../../lib/ticketStorage.js';

const API = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export function AvailableAppointments({ serviceId, onBooked }: { serviceId: string; onBooked: () => void }) {
  const { getToken } = useAuth();
  const [slots, setSlots] = useState<AppointmentSlotDTO[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const response = await fetch(`${API}/api/appointment-slots?serviceId=${encodeURIComponent(serviceId)}`);
    if (!response.ok) throw new Error('Unable to load appointments');
    setSlots(await response.json());
  }, [serviceId]);
  useEffect(() => { void load().catch(() => setMessage('Unable to load appointments')); }, [load]);
  async function book(id: string) {
    setBusy(true); setMessage('');
    try {
      const token = await getToken();
      const response = await fetch(`${API}/api/appointments`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` }, body: JSON.stringify({ slotId: id }) });
      if (!response.ok) throw new Error((await response.json()).message || 'Unable to book');
      setMessage('Appointment booked. Check your email and My appointments below.');
      window.dispatchEvent(new Event('gatimaan:appointments-changed'));
      onBooked();
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Unable to book'); } finally { setBusy(false); }
  }
  return <section className="rounded-xl border p-4 space-y-2 text-sm"><h4 className="font-bold">Book an appointment</h4>
    <p>Confirmation is sent to your account email. Check in from 15 minutes before the slot until 15 minutes after it ends. Walk-ins and checked-in appointments join the same queue.</p>
    {slots.length === 0 && <p>No appointments available.</p>}
    {slots.map((s) => <div key={s.id} className="flex justify-between gap-2"><span>{new Date(s.startsAt).toLocaleString()} — {new Date(s.endsAt).toLocaleTimeString()} ({s.available} available)</span><button type="button" className="underline" disabled={busy || s.available === 0} onClick={() => void book(s.id)}>Book</button></div>)}
    {message && <p role="status">{message}</p>}</section>;
}

export function MyAppointments() {
  const { isSignedIn, getToken } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<AppointmentDTO[]>([]);
  const [message, setMessage] = useState('');
  const [rescheduling, setRescheduling] = useState<string | null>(null);
  const [choices, setChoices] = useState<AppointmentSlotDTO[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!isSignedIn) { setItems([]); return; }
    const token = await getToken();
    const response = await fetch(`${API}/api/appointments`, { headers: { Authorization: `Bearer ${token || ''}` } });
    if (!response.ok) throw new Error('Unable to load appointments');
    setItems(await response.json());
  }, [getToken, isSignedIn]);
  useEffect(() => {
    const reload = () => void load().catch(() => setMessage('Unable to load appointments'));
    reload(); window.addEventListener('gatimaan:appointments-changed', reload);
    return () => window.removeEventListener('gatimaan:appointments-changed', reload);
  }, [load]);
  async function act(id: string, action: 'cancel' | 'check-in') {
    try {
      const token = await getToken();
      const response = await fetch(`${API}/api/appointments/${id}/${action}`, { method: 'POST', headers: { Authorization: `Bearer ${token || ''}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to update appointment');
      if (action === 'check-in') { setActiveTicketId(data.id); navigate(`/ticket/${data.id}`); return; }
      await load();
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Unable to update appointment'); }
  }
  async function beginReschedule(appointment: AppointmentDTO) {
    try {
      setMessage(''); setRescheduling(appointment.id); setChoices([]);
      const response = await fetch(`${API}/api/appointment-slots?serviceId=${encodeURIComponent(appointment.serviceId)}`);
      if (!response.ok) throw new Error('Unable to load available slots');
      const data: AppointmentSlotDTO[] = await response.json();
      setChoices(data.filter((slot) => slot.id !== appointment.slotId && slot.available > 0));
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Unable to load slots'); }
  }
  async function reschedule(id: string, slotId: string) {
    setBusy(true);
    try {
      const token = await getToken();
      const response = await fetch(`${API}/api/appointments/${id}/reschedule`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` }, body: JSON.stringify({ slotId }) });
      if (!response.ok) throw new Error((await response.json()).message || 'Unable to reschedule');
      setRescheduling(null); setMessage('Appointment rescheduled. Check your email.'); await load();
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Unable to reschedule'); } finally { setBusy(false); }
  }
  if (!isSignedIn || (items.length === 0 && !message)) return null;
  return <section className="citizen-appointments rounded-xl border p-4 space-y-2 text-sm"><h2 className="font-bold">My appointments</h2>
    <p>Check in from 15 minutes before your slot until 15 minutes after it ends. After that, an unchecked appointment is marked no-show. Rescheduling is available before the slot starts.</p>
    {items.map((a) => <div key={a.id} className="border-t py-2"><p>{a.serviceName}: {new Date(a.startsAt).toLocaleString()} — {a.status}</p>
      {a.status === 'BOOKED' && <div className="flex gap-4"><button className="underline" onClick={() => void act(a.id, 'check-in')}>Check in</button><button className="underline" onClick={() => void beginReschedule(a)}>Reschedule</button><button className="underline" onClick={() => void act(a.id, 'cancel')}>Cancel</button></div>}
      {rescheduling === a.id && <div><p>Select a new time:</p>{choices.length ? choices.map((slot) => <button key={slot.id} disabled={busy} className="block underline" onClick={() => void reschedule(a.id, slot.id)}>{new Date(slot.startsAt).toLocaleString()} ({slot.available} available)</button>) : <p>No other slots available.</p>}<button onClick={() => setRescheduling(null)}>Close</button></div>}
      {a.ticketId && <button className="underline" onClick={() => navigate(`/ticket/${a.ticketId}`)}>View ticket</button>}</div>)}
    {message && <p role="alert">{message}</p>}</section>;
}
