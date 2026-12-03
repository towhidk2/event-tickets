import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { AdminLayout, Breadcrumbs, Field, Spinner } from '../components/ui.jsx';
import { toLocalInputValue } from '../format.js';

const EMPTY = { title: '', description: '', venue: '', startsAt: '', capacity: '' };

export default function AdminEventForm() {
  const { id } = useParams(); // undefined when creating
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [current, setCurrent] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    api(`/admin/events/${id}`, { admin: true }).then((e) => {
      setCurrent(e);
      setForm({
        title: e.title,
        description: e.description,
        venue: e.venue,
        startsAt: toLocalInputValue(e.startsAt),
        capacity: String(e.capacity),
      });
    });
  }, [id]);

  const update = (field) => (e) => {
    setForm({ ...form, [field]: e.target.value });
    setErrors({ ...errors, [field]: undefined });
  };

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    const body = {
      ...form,
      // datetime-local has no timezone; interpret it in the admin's browser timezone.
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : '',
      capacity: Number(form.capacity),
    };
    try {
      const saved = await api(id ? `/admin/events/${id}` : '/admin/events', {
        method: id ? 'PUT' : 'POST',
        admin: true,
        body,
      });
      navigate(`/admin/events/${saved.id}`);
    } catch (err) {
      setErrors(err.data.fields || { title: 'Could not save, try again' });
      setSaving(false);
    }
  }

  const input = (field, props = {}) => (
    <input
      id={field}
      className={`input ${errors[field] ? 'is-error' : ''}`}
      value={form[field]}
      onChange={update(field)}
      aria-invalid={Boolean(errors[field])}
      aria-describedby={errors[field] ? `${field}-error` : undefined}
      {...props}
    />
  );

  return (
    <AdminLayout>
      <div className="stack-6">
        <Breadcrumbs
          items={
            id
              ? [{ label: 'Events', to: '/admin' }, { label: current?.title ?? 'Event', to: `/admin/events/${id}` }, { label: 'Edit' }]
              : [{ label: 'Events', to: '/admin' }, { label: 'New event' }]
          }
        />
        <h1>{id ? 'Edit event' : 'Create event'}</h1>
      </div>

      <div className="split">
        <form className="card form-card stack-22" onSubmit={submit} noValidate>
          <Field id="title" label="Title" error={errors.title}>
            {input('title', { required: true })}
          </Field>
          <Field id="description" label="Description" error={errors.description} hint="Shown on the event page and in the ticket email.">
            <textarea
              id="description"
              rows={5}
              className={`input textarea ${errors.description ? 'is-error' : ''}`}
              value={form.description}
              onChange={update('description')}
            />
          </Field>
          <Field id="venue" label="Venue" error={errors.venue}>
            {input('venue', { required: true })}
          </Field>
          <div className="form-grid">
            <Field id="startsAt" label="Date and start time" error={errors.startsAt}>
              {input('startsAt', { type: 'datetime-local', required: true })}
            </Field>
            <Field id="capacity" label="Capacity" error={errors.capacity}>
              {input('capacity', { type: 'number', min: 1, inputMode: 'numeric', required: true })}
            </Field>
          </div>
          <div className="form-actions">
            <Link to={id ? `/admin/events/${id}` : '/admin'} className="btn btn-secondary">Cancel</Link>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving && <Spinner />} {id ? 'Save changes' : 'Create event'}
            </button>
          </div>
        </form>

        {current && (
          <aside className="card side-card stack-12">
            <span className="eyebrow muted">REGISTRATION</span>
            <div className="kv"><span>Registered</span><strong>{current.registered}</strong></div>
            <div className="kv"><span>Checked in</span><strong>{current.checkedIn}</strong></div>
            <div className="kv"><span>Seats left</span><strong>{current.seatsLeft}</strong></div>
          </aside>
        )}
      </div>
    </AdminLayout>
  );
}
