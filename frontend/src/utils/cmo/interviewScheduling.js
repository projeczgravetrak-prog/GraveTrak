import { manilaDay } from '../shared/analytics/mayorAnalytics.js';

export function interviewDateWindow(now = new Date()) {
  const today = manilaDay(now);
  const offset = days => { const date = new Date(`${today}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
  return { today, tomorrow: offset(1), maximum: offset(7) };
}

export function initialInterviewDraft(application, now = new Date()) {
  const appointment = application.interview_info || {};
  const active = appointment.id && appointment.status !== 'cancelled';
  return {
    date: active ? application.interview_date || appointment.scheduled_date || interviewDateWindow(now).tomorrow : interviewDateWindow(now).tomorrow,
    time: active ? (application.interview_time || appointment.scheduled_time || '').slice(0, 5) : '',
    duration_minutes: 5,
    location: application.interview_location || appointment.location || "Mayor's Office",
    notes: appointment.notes ?? 'Please bring original copies of all uploaded documents.',
  };
}

export function interviewTimeLabel(time) {
  if (!/^\d{2}:\d{2}(?::\d{2})?$/.test(time || '')) return 'Choose a time';
  const [hours, minutes] = time.split(':').map(Number);
  if (hours > 23 || minutes > 59) return 'Choose a time';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;
}

export function interviewDateLabel(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return 'Choose a date';
  const date = new Date(`${day}T00:00:00+08:00`);
  return Number.isNaN(date.getTime()) ? 'Choose a date' : date.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function interviewDraftError(draft, now = new Date()) {
  const { today, maximum } = interviewDateWindow(now);
  const day = draft.date;
  const parsed = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return 'Choose an interview date.';
  if (day < today || day > maximum) return 'Choose a date from today through the next seven days.';
  if (!/^\d{2}:\d{2}$/.test(draft.time || '')) return 'Choose an interview time.';
  const [hours, minutes] = draft.time.split(':').map(Number);
  if (hours < 8 || hours > 16 || minutes > 59 || minutes % 5 !== 0) return 'Choose a five-minute slot between 8:00 AM and 4:55 PM.';
  if (hours === 12) return 'Choose a time outside the 12:00 PM–1:00 PM lunch break.';
  if (new Date(`${day}T${draft.time}:00+08:00`) <= now) return 'Choose a future interview date and time.';
  if (!draft.location?.trim()) return 'Enter the interview location.';
  return '';
}
