'use client';

import { useEffect, useState } from 'react';
import WorkingHours from './WorkingHours';
import { api } from '@/lib/api';
import { WORK_TYPES } from '@/lib/constants';
import { normalizePhoneInput } from '@/lib/format';
import { Field, Modal } from '@/components/ui';
import { useToast } from '@/components/ToastProvider';

const emptyForm = {
  workingHours: null,
  firstName: '',
  lastName: '',
  phone: '',
  vehicle: '',
  plate: '',
  zoneName: '',
  cityName: '',
  activityLatitude: null,
  activityLongitude: null,
  workType: 'both',
  isActive: true,
  notes: '',
};

export default function RescuerFormModal({ open, onClose, onSaved, initial = null }) {
  const toast = useToast();
  const [form, setForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);

  const isEdit = Boolean(initial?.id);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError('');
    if (initial) {
      setForm({
        workingHours: initial.workingHours || null,
        firstName: initial.firstName || '',
        lastName: initial.lastName || '',
        phone: initial.phone || '',
        vehicle: initial.vehicle || '',
        plate: initial.plate || '',
        zoneName: initial.zoneName || '',
        cityName: initial.cityName || '',
        activityLatitude: initial.activityLatitude ?? null,
        activityLongitude: initial.activityLongitude ?? null,
        workType: initial.workType || 'both',
        isActive: initial.isActive !== false,
        notes: initial.notes || '',
      });
    } else {
      setForm(emptyForm);
    }
  }, [open, initial]);

  async function detectActivityLocation() {
    setFormError('');
    if (!navigator.geolocation) { setFormError('موقعیت‌یابی این دستگاه در دسترس نیست.'); return; }
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(async position => {
      try {
        const place = await api.post('/rescuers/resolve-location', { latitude: position.coords.latitude, longitude: position.coords.longitude });
        if (!place.city) throw new Error('شهر از موقعیت انتخاب‌شده تشخیص داده نشد؛ کمی جابه‌جا شوید و دوباره تلاش کنید.');
        const area = place.district || place.street || place.label || '';
        setForm(current => ({ ...current, cityName: place.city, zoneName: area, activityLatitude: place.latitude, activityLongitude: place.longitude }));
        setFieldErrors(current => ({ ...current, cityName: undefined, zoneName: undefined }));
      } catch (error) { setFormError(error.message || 'تشخیص محدوده انجام نشد؛ دوباره تلاش کنید.'); }
      finally { setLocationBusy(false); }
    }, error => {
      setLocationBusy(false);
      setFormError(error.code === 1 ? 'برای تشخیص خودکار محدوده، اجازهٔ دسترسی به موقعیت مکانی را فعال کنید.' : error.code === 3 ? 'دریافت موقعیت بیش از حد طول کشید؛ دوباره تلاش کنید.' : 'موقعیت مکانی دریافت نشد؛ GPS دستگاه را بررسی کنید.');
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
  }

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setFieldErrors({});

    const errors = {};
    if (!form.firstName.trim()) errors.firstName = 'نام امدادگر الزامی است.';
    if (!form.lastName.trim()) errors.lastName = 'نام خانوادگی الزامی است.';
    if (!form.vehicle.trim()) errors.vehicle = 'خودروی امدادگر الزامی است.';
    if (!form.plate.trim()) errors.plate = 'پلاک خودرو الزامی است.';
    if (!isEdit && (!form.cityName.trim() || form.activityLatitude == null || form.activityLongitude == null)) errors.zoneName = 'ابتدا محدوده فعالیت را با دکمهٔ ثبت موقعیت مشخص کنید.';
    if (form.phone && !/^0\d{10}$/.test(normalizePhoneInput(form.phone))) {
      errors.phone = 'شماره تماس معتبر نیست.';
    }
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }

    setSaving(true);
    const payload = {
      workingHours: form.workingHours,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      phone: form.phone ? normalizePhoneInput(form.phone) : null,
      vehicle: form.vehicle.trim(),
      plate: form.plate.trim(),
      zoneName: form.zoneName.trim() || null,
      cityName: form.cityName.trim() || null,
      activityLatitude: form.activityLatitude,
      activityLongitude: form.activityLongitude,
      workType: form.workType,
      isActive: form.isActive,
      notes: form.notes.trim() || null,
    };

    try {
      const response = isEdit
        ? await api.patch(`/rescuers/${initial.id}`, payload)
        : await api.post('/rescuers', payload);
      toast.success(response.message || 'امدادگر ذخیره شد.');
      onSaved?.(response.item);
      onClose?.();
    } catch (error) {
      const details = Array.isArray(error.details) ? error.details : [];
      const mapped = {};
      details.forEach((detail) => {
        if (detail.field) mapped[detail.field] = detail.message;
      });
      setFieldErrors(mapped);
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={isEdit ? `ویرایش امدادگر #${initial?.id}` : 'ثبت امدادگر جدید'}
      subtitle="اطلاعات خودرو، محدوده‌ی فعالیت و نوع خدمت امدادگر"
      onClose={onClose}
      footer={
        <>
          {formError ? (
            <span className="modal-note" style={{ color: 'var(--danger)' }}>
              {formError}
            </span>
          ) : null}
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
            انصراف
          </button>
          <button type="submit" form="rescuer-form" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="spinner light" /> : null}
            {isEdit ? 'ذخیره تغییرات' : 'ثبت امدادگر'}
          </button>
        </>
      }
    >
      <form id="rescuer-form" onSubmit={handleSubmit} className="form-grid">
        <Field label="نام" required error={fieldErrors.firstName}>
          <input
            type="text"
            value={form.firstName}
            onChange={(event) => update('firstName', event.target.value)}
            placeholder="مثلاً امیر"
            required
          />
        </Field>

        <Field label="نام خانوادگی" required error={fieldErrors.lastName}>
          <input
            type="text"
            value={form.lastName}
            onChange={(event) => update('lastName', event.target.value)}
            placeholder="مثلاً کریمی"
            required
          />
        </Field>

        <Field label="شماره تماس امدادگر" error={fieldErrors.phone}>
          <input
            type="tel"
            dir="ltr"
            value={form.phone}
            onChange={(event) => update('phone', normalizePhoneInput(event.target.value))}
            placeholder="09111234567"
          />
        </Field>

        <Field label="خودروی امدادگر" required error={fieldErrors.vehicle}>
          <input
            type="text"
            value={form.vehicle}
            onChange={(event) => update('vehicle', event.target.value)}
            placeholder="مثلاً نیسان زامیاد"
            required
          />
        </Field>

        <Field label="پلاک خودرو" required error={fieldErrors.plate}>
          <input
            type="text"
            value={form.plate}
            onChange={(event) => update('plate', event.target.value)}
            placeholder="مثلاً ۱۲ب۳۴۵-۷۳"
            required
          />
        </Field>

        <Field label="نوع کار امدادگر" required error={fieldErrors.workType}>
          <select value={form.workType} onChange={(event) => update('workType', event.target.value)}>
            {WORK_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.icon} {type.label}
                {type.value === 'garage' ? ' (امتیاز ویژه)' : ''}
              </option>
            ))}
          </select>
        </Field>

        <section className="rescuer-auto-location field full" aria-label="ثبت خودکار محدوده فعالیت">
          <div><strong>محدوده فعالیت</strong><p>دستگاه را در محدودهٔ فعالیت امدادگر قرار دهید؛ شهر، محدوده و مختصات جغرافیایی به‌صورت خودکار شناسایی و ذخیره می‌شود.</p></div>
          <button type="button" className="btn btn-outline" onClick={detectActivityLocation} disabled={locationBusy || saving}>{locationBusy ? 'در حال تشخیص موقعیت…' : 'ثبت محدوده با موقعیت فعلی'}</button>
          {form.cityName ? <div className="rescuer-location-result"><strong>{form.cityName}{form.zoneName ? ` · ${form.zoneName}` : ''}</strong><small>{form.activityLatitude != null && form.activityLongitude != null ? `موقعیت دقیق: ${Number(form.activityLatitude).toFixed(6)}، ${Number(form.activityLongitude).toFixed(6)}` : 'نشانی قبلی ذخیره شده؛ برای ثبت موقعیت دقیق، دکمهٔ بالا را بزنید.'}</small></div> : <small>برای امدادگر قدیمی هم با بازکردن و ویرایش حساب، موقعیت را ثبت کنید.</small>}
          {(fieldErrors.cityName || fieldErrors.zoneName) && <span className="field-error">{fieldErrors.cityName || fieldErrors.zoneName}</span>}
        </section>

        <WorkingHours value={form.workingHours} onChange={value=>update('workingHours',value)} disabled={saving}/>
        <Field label="توضیحات" error={fieldErrors.notes} className="full">
          <textarea
            value={form.notes}
            onChange={(event) => update('notes', event.target.value)}
            placeholder="توضیحات اختیاری درباره‌ی امدادگر…"
          />
        </Field>

        <div className="field full">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => update('isActive', event.target.checked)}
            />
            امدادگر فعال است و می‌تواند بار بگیرد
          </label>
        </div>
      </form>
    </Modal>
  );
}
